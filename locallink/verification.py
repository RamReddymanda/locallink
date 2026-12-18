"""Database-backed limits and mailbox proof shared by both portals."""

import json
import logging
import secrets
import time
from http.client import HTTPException as TransportError
from http.client import HTTPSConnection

from fastapi import HTTPException
from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from locallink.models import AuthLimit, EmailChallenge
from locallink.security import token_hash

logger = logging.getLogger(__name__)

BREVO_ERROR_CODES = {
    "account_under_validation",
    "invalid_parameter",
    "missing_parameter",
    "not_enough_credits",
    "permission_denied",
    "unauthorized",
}


def brevo_rejection_reason(response):
    # Keep provider messages, which can include addresses or request details, out of logs.
    try:
        error = json.loads(response.read(4096))
    except (ValueError, OSError, TransportError):
        return "unrecognized_response"
    if not isinstance(error, dict):
        return "unrecognized_response"
    code = error.get("code")
    message = error.get("message")
    if isinstance(message, str):
        message = message.lower()
        if "access denied for resource" in message:
            return "api_key_permission_denied"
        if "unrecognised ip address" in message or "unrecognized ip address" in message:
            return "outbound_ip_not_authorized"
        if "sending platform" in message and (
            "disabled" in message or "not activated" in message
        ):
            return "transactional_sending_unavailable"
    return code if isinstance(code, str) and code in BREVO_ERROR_CODES else "unknown"


def insert(db, model):
    return (sqlite_insert if db.get_bind().dialect.name == "sqlite" else pg_insert)(
        model
    )


def throttle(db, request, email, action, limit, seconds):
    now = int(time.time())
    db.execute(delete(AuthLimit).where(AuthLimit.expires <= now))
    peer = request.client.host if request.client else "unknown"
    for subject, maximum in [(f"ip:{peer}", limit * 10), (f"email:{email}", limit)]:
        key = token_hash(f"{action}:{subject}")
        statement = insert(db, AuthLimit).values(
            key=key, attempts=1, expires=now + seconds
        )
        count = db.scalar(
            statement.on_conflict_do_update(
                index_elements=["key"], set_={"attempts": AuthLimit.attempts + 1}
            ).returning(AuthLimit.attempts)
        )
        if count > maximum:
            db.commit()
            raise HTTPException(
                429, f"Too many attempts. Try again in {seconds // 60} minutes."
            )
    db.commit()


def send_code(settings, email, code):
    sender = (settings.brevo_sender_email or "").strip()
    key = settings.brevo_api_key
    if not sender or not key or not key.get_secret_value().strip():
        logger.warning("Brevo delivery unavailable: sender or API key missing")
        raise HTTPException(
            503, "Email verification is unavailable. Please contact support."
        )
    message = {
        "sender": {"name": "Local Link", "email": sender},
        "to": [{"email": email}],
        "subject": "Verify your Local Link email",
        "textContent": (
            f"Your Local Link code is {code}. It expires in 10 minutes. "
            "Never share it. If you didn't request this, ignore this email."
        ),
    }
    connection = HTTPSConnection("api.brevo.com", timeout=8)
    try:
        connection.request(
            "POST",
            "/v3/smtp/email",
            json.dumps(message),
            {
                "api-key": key.get_secret_value().strip(),
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
        )
        response = connection.getresponse()
        if response.status == 201:
            return
        logger.warning(
            "Brevo rejected verification email: HTTP %s (%s)",
            response.status,
            brevo_rejection_reason(response),
        )
    except (OSError, TransportError, ValueError) as exc:
        logger.warning("Brevo request failed: %s", type(exc).__name__)
    finally:
        connection.close()
    raise HTTPException(503, "Could not send a code. Please try again later.")


def verify_email(db, request, response, data):
    # The random challenge stays with the initiating browser. Only the code travels by mail.
    key = token_hash(f"{request.url.path}:{data.email}")
    now = int(time.time())
    if data.code is None:
        throttle(db, request, data.email, "send", 3, 600)
        challenge = secrets.token_urlsafe(32)
        code = f"{secrets.randbelow(100_000_000):08d}"
        db.execute(delete(EmailChallenge).where(EmailChallenge.expires <= now))
        values = dict(digest=token_hash(challenge + code), expires=now + 600)
        statement = insert(db, EmailChallenge).values(key=key, **values)
        db.execute(statement.on_conflict_do_update(index_elements=["key"], set_=values))
        db.commit()
        send_code(request.app.state.settings, data.email, code)
        response.status_code = 202
        return {"challenge": challenge}

    throttle(db, request, data.email, "verify", 6, 600)
    consumed = db.scalar(
        delete(EmailChallenge)
        .where(
            EmailChallenge.key == key,
            EmailChallenge.digest == token_hash(data.challenge + data.code),
            EmailChallenge.expires > int(time.time()),
        )
        .returning(EmailChallenge.key)
    )
    db.commit()
    if not consumed:
        raise HTTPException(
            400,
            "Incorrect or expired code. Use the latest email or request a new code.",
        )
