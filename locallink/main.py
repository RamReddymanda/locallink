import logging
import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from locallink.api import router
from locallink.booking_api import router as booking_router
from locallink.config import Settings
from locallink.db import make_engine

logger = logging.getLogger(__name__)
package_dir = Path(__file__).resolve().parent


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        engine = make_engine(settings.database_url)
        application.state.engine = engine
        try:
            yield
        finally:
            engine.dispose()

    application = FastAPI(title="Local Link", lifespan=lifespan)
    application.state.settings = settings
    application.state.offer_signing_key = (
        settings.offer_signing_key or secrets.token_hex(32)
    )
    application.include_router(router)
    application.include_router(booking_router)

    @application.middleware("http")
    async def protect_auth_origin(request, call_next):
        from fastapi.responses import JSONResponse

        if (
            request.url.path in {"/api/auth/login", "/api/auth/register"}
            and request.method == "POST"
        ):
            if request.headers.get("X-Requested-With") != "LocalLink":
                return JSONResponse(
                    {"detail": "Use the Local Link sign-in form"}, status_code=403
                )
        return await call_next(request)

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
                "/" + site, StaticFiles(directory=site_dir, html=True), name=site
            )
    return application


app = create_app()
