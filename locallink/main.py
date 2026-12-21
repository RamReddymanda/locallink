import logging
import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from anyio import create_task_group, sleep, to_thread
from fastapi import FastAPI, HTTPException, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException as StarletteHTTPException

from locallink.api import router
from locallink.booking_api import router as booking_router
from locallink.bookings import expire_bookings
from locallink.config import Settings
from locallink.db import make_engine
from locallink.portfolio import R2Portfolio

logger = logging.getLogger(__name__)
package_dir = Path(__file__).resolve().parent


class SiteFiles(StaticFiles):
    """Serve React routes without turning missing assets into successful HTML."""

    async def get_response(self, path, scope):
        try:
            response = await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            parts = Path(path)
            if (
                exc.status_code != 404
                or parts.suffix
                or "assets" in parts.parts
                or ".." in parts.parts
                or "text/html" not in Request(scope).headers.get("accept", "")
            ):
                raise
            response = await super().get_response("index.html", scope)
        if response.media_type == "text/html" or path == "sw.js":
            response.headers["Cache-Control"] = "no-cache"
        return response


async def run_expiry(engine):
    def expire():
        with Session(engine) as db:
            expire_bookings(db)

    while True:
        try:
            await to_thread.run_sync(expire)
        except SQLAlchemyError:
            logger.warning("Booking expiry failed. Retrying in one minute.")
        await sleep(60)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        engine = make_engine(settings.database_url)
        application.state.engine = engine
        try:
            if settings.run_booking_expiry:
                async with create_task_group() as tasks:
                    tasks.start_soon(run_expiry, engine)
                    try:
                        yield
                    finally:
                        tasks.cancel_scope.cancel()
            else:
                yield
        finally:
            engine.dispose()

    application = FastAPI(title="Local Link", lifespan=lifespan)
    application.state.settings = settings
    application.state.portfolio_store = (
        R2Portfolio(settings) if settings.r2_account_id else None
    )
    application.state.offer_signing_key = (
        settings.offer_signing_key or secrets.token_hex(32)
    )
    for prefix in ("/api", "/api/customer", "/api/workspace"):
        application.include_router(
            router, prefix=prefix, include_in_schema=prefix != "/api"
        )
        application.include_router(
            booking_router, prefix=prefix, include_in_schema=prefix != "/api"
        )

    @application.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        if "/auth/" in request.url.path or "/bookings" in request.url.path:
            return JSONResponse(
                {
                    "detail": [
                        {"loc": error["loc"], "msg": error["msg"]}
                        for error in exc.errors()
                    ]
                },
                status_code=422,
                headers={"Cache-Control": "no-store"},
            )
        return await request_validation_exception_handler(request, exc)

    @application.middleware("http")
    async def protect_auth_origin(request, call_next):
        if (
            request.url.path.endswith(("/auth/login", "/auth/register"))
            and request.method == "POST"
        ):
            if request.headers.get("X-Requested-With") != "LocalLink":
                return JSONResponse(
                    {"detail": "Use the Local Link sign-in form"}, status_code=403
                )
        response = await call_next(request)
        if "/auth/" in request.url.path or "/bookings" in request.url.path:
            response.headers["Cache-Control"] = "no-store"
        return response

    application.mount(
        "/static", StaticFiles(directory=package_dir / "static"), name="static"
    )

    @application.get("/", include_in_schema=False)
    def home():
        return RedirectResponse("/customer/")

    @application.get("/health/live")
    def liveness() -> dict[str, str]:
        return {"status": "ok"}

    @application.get(
        "/health/ready", responses={503: {"description": "Database unavailable"}}
    )
    def readiness(request: Request) -> dict[str, str]:
        try:
            with request.app.state.engine.connect() as connection:
                connection.execute(text("SELECT 1"))
        except SQLAlchemyError:
            logger.warning("Database readiness check failed")
            raise HTTPException(
                status_code=503, detail="Database unavailable"
            ) from None
        return {"status": "ready"}

    for site in ("customer", "workspace"):
        site_dir = package_dir / "static" / site
        if site_dir.exists():
            application.mount(
                "/" + site, SiteFiles(directory=site_dir, html=True), name=site
            )
    return application


app = create_app()
