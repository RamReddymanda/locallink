import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from locallink.config import Settings
from locallink.db import Base
from locallink.main import create_app
from locallink.manage import seed
from locallink.models import User
from locallink.security import hash_password


class PortalClient(TestClient):
    """Send API calls through the customer or workspace URL used by the UI."""

    site = "customer"

    def request(self, method, url, **kwargs):
        if url.startswith("/api/") and not url.startswith(
            ("/api/customer/", "/api/workspace/")
        ):
            url = f"/api/{self.site}/{url.removeprefix('/api/')}"
        return super().request(method, url, **kwargs)


@pytest.fixture
def app(tmp_path):
    url = "sqlite:///" + str(tmp_path / "test.db")
    engine = create_engine(url)
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        seed(db)
        seed(db)
        db.add(
            User(
                email="admin@example.test",
                name="Admin",
                password_hash=hash_password("fictional-test-password"),
                roles=["admin"],
            )
        )
        db.commit()
    app = create_app(
        Settings(
            _env_file=None,
            database_url=url,
            secure_cookies=False,
            r2_account_id=None,
            r2_bucket=None,
            r2_access_key_id=None,
            r2_secret_access_key=None,
        )
    )
    # Supply SQLite only in isolated tests. Production uses the PostgreSQL engine.
    with PortalClient(app) as client:
        app.state.engine.dispose()
        app.state.engine = engine
        yield app, client
