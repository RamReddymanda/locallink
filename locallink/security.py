import hashlib
import hmac
import secrets
import time

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from locallink.models import LoginSession, User


def database(request: Request):
    with Session(request.app.state.engine) as db:
        yield db


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1)
    return salt + ":" + digest.hex()


def password_matches(password: str, stored: str) -> bool:
    salt, expected = stored.split(":")
    actual = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1)
    return hmac.compare_digest(actual.hex(), expected)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def current_user(request: Request, db: Session = Depends(database)) -> User:
    session = db.get(LoginSession, token_hash(request.cookies.get("session", "")))
    if not session or session.expires < time.time():
        raise HTTPException(401, "Please sign in")
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        if not hmac.compare_digest(
            request.headers.get("X-CSRF-Token", ""), session.csrf
        ):
            raise HTTPException(403, "Refresh the page and try again")
    request.state.login_session = session
    return db.get(User, session.user_id)


def require_role(role: str):
    def check(user: User = Depends(current_user)) -> User:
        if role not in user.roles:
            raise HTTPException(403, "This action requires the " + role + " role")
        return user

    return check
