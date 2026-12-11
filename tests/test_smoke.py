from unittest.mock import Mock

import pytest
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from locallink.main import create_app


@pytest.fixture
def client():
    with TestClient(create_app()) as test_client:
        yield test_client


def test_home_renders_responsive_page_and_serves_styles(client):
    response = client.get("/")
    assert response.status_code == 200
    assert 'name="viewport"' in response.text
    assert 'id="root"' in response.text
    assert client.get("/workspace/").status_code == 200
    assert client.get("/docs").status_code == 200

    styles = client.get("/static/site.css")
    assert styles.status_code == 200
    assert styles.headers["content-type"].startswith("text/css")


def test_health_endpoints_when_database_is_down(client, monkeypatch):
    connect = Mock(side_effect=OperationalError("SELECT 1", None, Exception("offline")))
    monkeypatch.setattr(client.app.state.engine, "connect", connect)

    assert client.get("/health/live").json() == {"status": "ok"}
    connect.assert_not_called()
    response = client.get("/health/ready")
    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}


@pytest.mark.integration
def test_ready_against_migrated_postgresql(client):
    response = client.get("/health/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}

    with client.app.state.engine.connect() as connection:
        assert connection.execute(
            text(
                "SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'btree_gist')"
            )
        ).scalar_one()
        scripts = ScriptDirectory.from_config(Config("alembic.ini"))
        assert MigrationContext.configure(connection).get_current_heads() == tuple(
            scripts.get_heads()
        )
