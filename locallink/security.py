import hashlib
import hmac
import secrets
import time

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from locallink.models import LoginSession, User

SITE_ROLES = {"customer": {"customer"}, "workspace": {"professional", "admin"}}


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


def current_site(request: Request) -> str:
    site = request.url.path.split("/")[2]
    if site not in SITE_ROLES:
        raise HTTPException(401, "Sign in from the Customer site or Workspace")
    return site


def session_token_hash(site: str, token: str) -> str:
    return token_hash(f"{site}:{token}")


def site_roles(site: str, user: User) -> list[str]:
    return [role for role in user.roles if role in SITE_ROLES[site]]


def current_user(request: Request, db: Session = Depends(database)) -> User:
    site = current_site(request)
    token = request.cookies.get(f"{site}_session", "")
    session = db.get(LoginSession, session_token_hash(site, token)) if token else None
    if not session or session.expires <= time.time():
        raise HTTPException(401, "Please sign in")
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        if not hmac.compare_digest(
            request.headers.get("X-CSRF-Token", "").encode(), session.csrf.encode()
        ):
            raise HTTPException(403, "Refresh the page and try again")
    request.state.login_session = session
    user = db.get(User, session.user_id)
    if not user or user.email_status not in {"verified", "provisioned"}:
        raise HTTPException(401, "Please verify your email")
    return user


def require_role(role: str):
    def check(request: Request, user: User = Depends(current_user)) -> User:
        if role not in site_roles(current_site(request), user):
            raise HTTPException(403, "This action requires the " + role + " role")
        return user

    return check
