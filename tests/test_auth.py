import pytest
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from locallink.models import EmailChallenge, LoginSession, User
from locallink.security import hash_password
from locallink.verification import send_code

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
    response = client.verified_registration(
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
    response = client.verified_registration(
        "/api/auth/register",
        json={**REGISTRATION, field: value},
        headers=FORM_HEADERS,
    )

    assert response.status_code == 422
    assert any(error["loc"] == ["body", field] for error in response.json()["detail"])
    assert client.get("/api/auth/me").status_code == 401


def test_duplicate_email_preserves_original_account(app):
    _, client = app
    original = client.verified_registration(
        "/api/auth/register", json=REGISTRATION, headers=FORM_HEADERS
    )
    assert original.status_code == 201
    client.cookies.clear()

    client.site = "workspace"
    duplicate = client.verified_registration(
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
    registered = client.verified_registration(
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
    registered = client.verified_registration(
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
    registered = client.verified_registration(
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
    customer = client.verified_registration(
        "/api/customer/auth/register", json=REGISTRATION, headers=FORM_HEADERS
    )
    assert customer.status_code == 201
    assert "Path=/api/customer" in customer.headers["set-cookie"]
    assert client.get("/api/workspace/auth/me").status_code == 401
    provider = client.verified_registration(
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


def test_signup_requires_latest_code_for_same_site_and_email(app):
    application, client = app

    def submit(**extra):
        return client.post(
            "/api/auth/register", headers=FORM_HEADERS, json={**REGISTRATION, **extra}
        )

    assert client.post("/api/auth/register", json=REGISTRATION).status_code == 403
    first = submit()
    assert first.status_code == 202
    assert first.headers["cache-control"] == "no-store"
    assert "set-cookie" not in first.headers
    email, code = client.mail[-1]
    assert email == CREDENTIALS["email"]
    assert set(first.json()) == {"challenge"}
    assert client.get("/api/auth/me").status_code == 401
    with Session(application.state.engine) as db:
        assert db.scalar(select(User).where(User.email == email)) is None
    latest = submit()
    assert submit(**first.json(), code=code).status_code == 400
    proof = dict(**latest.json(), code=client.mail[-1][1])
    assert submit(**proof, email="other@example.test").status_code == 400
    client.site = "workspace"
    assert submit(**proof, role="professional").status_code == 400
    client.site = "customer"
    assert submit(**proof).status_code == 201
    assert client.get("/api/auth/me").json()["user"]["email_status"] == "verified"
    client.cookies.clear()
    assert submit(**proof).status_code == 400


def test_expired_code_and_limits(app):
    application, client = app

    def submit(**extra):
        return client.post(
            "/api/auth/register", headers=FORM_HEADERS, json={**REGISTRATION, **extra}
        )

    first = submit()
    with Session(application.state.engine) as db:
        db.execute(update(EmailChallenge).values(expires=0))
        db.commit()
    for _ in range(6):
        assert submit(**first.json(), code=client.mail[-1][1]).status_code == 400
    assert submit(**first.json(), code=client.mail[-1][1]).status_code == 429
    assert submit().status_code == submit().status_code == 202
    assert submit().status_code == 429
    assert len(client.mail) == 3


def test_login_limit_spans_sites_and_invalid_input_is_redacted(app):
    _, client = app

    def login(password):
        return client.post(
            "/api/auth/login",
            headers=FORM_HEADERS,
            json={**CREDENTIALS, "password": password},
        )

    bad = login("short-se")
    assert bad.status_code == 422 and "short-se" not in bad.text
    for _ in range(12):
        assert login("fictional-incorrect").status_code == 401
    client.site = "workspace"
    assert login("fictional-incorrect").status_code == 429


def test_legacy_login_requires_mail_once(app):
    application, client = app
    with Session(application.state.engine) as db:
        db.add(
            User(
                name="Legacy",
                email=CREDENTIALS["email"],
                roles=["customer"],
                password_hash=hash_password(CREDENTIALS["password"]),
            )
        )
        db.commit()

    def login(**extra):
        return client.post(
            "/api/auth/login", headers=FORM_HEADERS, json={**CREDENTIALS, **extra}
        )

    assert login(password="incorrect-password").status_code == 401
    assert not client.mail
    start = login()
    assert start.status_code == 202
    assert client.get("/api/auth/me").status_code == 401
    assert login(**start.json(), code=client.mail[-1][1]).status_code == 200
    client.cookies.clear()
    assert login().status_code == 200
    assert len(client.mail) == 1


@pytest.mark.parametrize("failure", [401, 429, TimeoutError()])
def test_delivery_fails_closed_and_uses_brevo(app, monkeypatch, caplog, failure):
    import json
    from unittest.mock import Mock

    from pydantic import SecretStr

    application, client = app
    monkeypatch.setattr("locallink.verification.send_code", send_code)
    transport = Mock()
    monkeypatch.setattr("locallink.verification.HTTPSConnection", transport)
    settings = application.state.settings
    settings.brevo_sender_email = "team@example.test"
    settings.brevo_api_key = None

    def start():
        return client.post(
            "/api/auth/register", headers=FORM_HEADERS, json=REGISTRATION
        )

    assert start().status_code == 503
    transport.assert_not_called()
    settings.brevo_api_key = SecretStr("fictional-api-key")
    connection = transport.return_value
    if isinstance(failure, Exception):
        connection.request.side_effect = failure
    else:
        connection.getresponse.return_value.status = failure
        connection.getresponse.return_value.read.return_value = (
            b'{"code":"permission_denied","message":"private provider details"}'
        )
    failed = start()
    assert failed.status_code == 503 and "fictional-api-key" not in failed.text
    if isinstance(failure, int):
        assert f"HTTP {failure} (permission_denied)" in caplog.text
    assert "private provider details" not in caplog.text
    assert client.get("/api/auth/me").status_code == 401
    connection.request.side_effect = None
    connection.getresponse.return_value.status = 201
    sent = start()
    assert sent.status_code == 202
    transport.assert_called_with("api.brevo.com", timeout=8)
    method, path, body, headers = connection.request.call_args.args
    assert (method, path) == ("POST", "/v3/smtp/email")
    assert headers["api-key"] == "fictional-api-key"
    message = json.loads(body)
    assert message["sender"] == {
        "name": "Local Link",
        "email": settings.brevo_sender_email,
    }
    assert message["to"] == [{"email": CREDENTIALS["email"]}]
    assert sent.json()["challenge"] not in message["textContent"]
    assert connection.close.call_count == 2
    assert client.get("/api/auth/me").status_code == 401


@pytest.mark.parametrize(
    ("body", "reason"),
    [
        (
            b'{"code":"unauthorized","message":"Unrecognised IP address 192.0.2.10"}',
            "outbound_ip_not_authorized",
        ),
        (
            b'{"code":"permission_denied","message":"Your sending platform is disabled"}',
            "transactional_sending_unavailable",
        ),
        (
            b'{"message":"Access denied for resource transactional email"}',
            "api_key_permission_denied",
        ),
        (b'{"code":"account_under_validation"}', "account_under_validation"),
        (b'{"code":"untrusted content"}', "unknown"),
        (b'{"code":[]}', "unknown"),
        (b"<html>Forbidden</html>", "unrecognized_response"),
    ],
)
def test_brevo_diagnostics_only_use_known_reasons(body, reason):
    from unittest.mock import Mock

    from locallink.verification import brevo_rejection_reason

    response = Mock()
    response.read.return_value = body
    assert brevo_rejection_reason(response) == reason
    response.read.assert_called_once_with(4096)


def test_password_spaces_are_significant(app):
    _, client = app
    password = " " + CREDENTIALS["password"] + " "
    created = client.verified_registration(
        "/api/auth/register",
        headers=FORM_HEADERS,
        json={**REGISTRATION, "password": password},
    )
    assert created.status_code == 201
    client.cookies.clear()
    assert (
        client.post(
            "/api/auth/login", headers=FORM_HEADERS, json=CREDENTIALS
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/auth/login",
            headers=FORM_HEADERS,
            json={**CREDENTIALS, "password": password},
        ).status_code
        == 200
    )
