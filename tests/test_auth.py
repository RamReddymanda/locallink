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

    duplicate = client.post(
        "/api/auth/register",
        json={**REGISTRATION, "email": "MEMBER@example.test", "role": "professional"},
        headers=FORM_HEADERS,
    )

    assert duplicate.status_code == 409
    assert client.get("/api/auth/me").status_code == 401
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
    assert client.cookies.get("session") is None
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
