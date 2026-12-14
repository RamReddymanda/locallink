import pytest
from sqlalchemy import update
from sqlalchemy.orm import Session

from locallink.models import LoginSession

FORM_HEADERS = {"X-Requested-With": "LocalLink"}
CREDENTIALS = {
    "email": "member@example.test",
    "password": "fictional-test-password",
}
REGISTRATION = {**CREDENTIALS, "name": "Fictional Member", "role": "customer"}


@pytest.mark.parametrize("role", ["customer", "professional"])
def test_register_signs_in_with_requested_role(app, role):
    _, client = app
    client.site = "customer" if role == "customer" else "workspace"
    response = client.post(
        "/api/auth/register",
        json={**REGISTRATION, "email": " Member@Example.Test ", "role": role},
        headers=FORM_HEADERS,
    )

    assert response.status_code == 201, response.text
    session = response.json()
    user = session["user"]
    assert user["id"] > 0
    assert user["email"] == CREDENTIALS["email"]
    assert user["name"] == REGISTRATION["name"]
    assert user["roles"] == [role]
    assert session["csrf"]
    assert client.get("/api/auth/me").json() == session


@pytest.mark.parametrize(
    ("field", "value"),
    [("email", "invalid"), ("password", "too-short"), ("name", " ")],
)
def test_register_rejects_invalid_input(app, field, value):
    _, client = app
    response = client.post(
        "/api/auth/register",
        json={**REGISTRATION, field: value},
        headers=FORM_HEADERS,
    )

    assert response.status_code == 422
    assert any(error["loc"] == ["body", field] for error in response.json()["detail"])
    assert client.get("/api/auth/me").status_code == 401


def test_duplicate_email_preserves_original_account(app):
    _, client = app
    original = client.post(
        "/api/auth/register", json=REGISTRATION, headers=FORM_HEADERS
    )
    assert original.status_code == 201
    client.cookies.clear()

    client.site = "workspace"
    duplicate = client.post(
        "/api/auth/register",
        json={**REGISTRATION, "email": "MEMBER@example.test", "role": "professional"},
        headers=FORM_HEADERS,
    )

    assert duplicate.status_code == 409
    assert client.get("/api/auth/me").status_code == 401
    client.site = "customer"
    login = client.post("/api/auth/login", json=CREDENTIALS, headers=FORM_HEADERS)
    assert login.status_code == 200
    assert login.json()["user"] == original.json()["user"]


@pytest.mark.parametrize(
    ("field", "value"),
    [("email", "unknown@example.test"), ("password", "wrong-fictional-password")],
)
def test_login_rejects_wrong_credentials(app, field, value):
    _, client = app
    registered = client.post(
        "/api/auth/register", json=REGISTRATION, headers=FORM_HEADERS
    )
    assert registered.status_code == 201
    client.cookies.clear()

    response = client.post(
        "/api/auth/login",
        json={**CREDENTIALS, field: value},
        headers=FORM_HEADERS,
    )

    assert response.status_code == 401
    assert response.json() == {"detail": "Email or password is incorrect"}
    assert client.get("/api/auth/me").status_code == 401


def test_login_and_logout_for_existing_account(app):
    _, client = app
    registered = client.post(
        "/api/auth/register", json=REGISTRATION, headers=FORM_HEADERS
    )
    assert registered.status_code == 201
    client.cookies.clear()

    response = client.post(
        "/api/auth/login",
        json={**CREDENTIALS, "email": " Member@Example.Test "},
        headers=FORM_HEADERS,
    )
    assert response.status_code == 200, response.text
    session = response.json()
    assert session["user"] == registered.json()["user"]
    assert client.get("/api/auth/me").json() == session

    logout = client.post("/api/auth/logout", headers={"X-CSRF-Token": session["csrf"]})
    assert logout.status_code == 200
    assert client.cookies.get("customer_session") is None
    assert client.get("/api/auth/me").status_code == 401


def test_expired_session_requires_sign_in_again(app):
    application, client = app
    registered = client.post(
        "/api/auth/register", json=REGISTRATION, headers=FORM_HEADERS
    )
    assert registered.status_code == 201
    with Session(application.state.engine) as db:
        db.execute(update(LoginSession).values(expires=0))
        db.commit()

    assert client.get("/api/auth/me").status_code == 401
    login = client.post("/api/auth/login", json=CREDENTIALS, headers=FORM_HEADERS)
    assert login.status_code == 200
    assert client.get("/api/auth/me").json() == login.json()


def test_one_browser_can_keep_two_portals_signed_in(app):
    _, client = app
    customer = client.post(
        "/api/customer/auth/register", json=REGISTRATION, headers=FORM_HEADERS
    )
    assert customer.status_code == 201
    assert "Path=/api/customer" in customer.headers["set-cookie"]
    assert client.get("/api/workspace/auth/me").status_code == 401
    provider = client.post(
        "/api/workspace/auth/register",
        json={**REGISTRATION, "email": "provider@example.test", "role": "professional"},
        headers=FORM_HEADERS,
    )
    assert provider.status_code == 201
    assert "Path=/api/workspace" in provider.headers["set-cookie"]
    assert customer.json()["user"]["id"] != provider.json()["user"]["id"]
    assert client.get("/api/customer/auth/me").json() == customer.json()
    assert client.get("/api/workspace/auth/me").json() == provider.json()
    assert (
        client.post(
            "/api/workspace/auth/logout",
            headers={"X-CSRF-Token": customer.json()["csrf"]},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/customer/auth/logout",
            headers={"X-CSRF-Token": customer.json()["csrf"]},
        ).status_code
        == 200
    )
    assert client.get("/api/customer/auth/me").status_code == 401
    assert client.get("/api/workspace/auth/me").json() == provider.json()


def test_admin_remains_workspace_only(app):
    _, client = app
    credentials = {
        "email": "admin@example.test",
        "password": "fictional-test-password",
    }
    customer = client.post(
        "/api/customer/auth/login", json=credentials, headers=FORM_HEADERS
    )
    assert customer.status_code == 200
    assert customer.json()["user"]["roles"] == []
    assert client.get("/api/customer/admin/listings").status_code == 403
    assert client.get("/api/workspace/admin/listings").status_code == 401
    workspace = client.post(
        "/api/workspace/auth/login", json=credentials, headers=FORM_HEADERS
    )
    assert workspace.status_code == 200
    assert workspace.json()["user"]["roles"] == ["admin"]
    assert client.get("/api/workspace/admin/listings").status_code == 200
