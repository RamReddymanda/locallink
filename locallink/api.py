import base64
import binascii
import secrets
import time
from datetime import datetime, timezone
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from locallink.booking_catalog import (
    PriceInput,
    listing_terms,
    option_data,
    professional_lock,
)
from locallink.booking_models import ListingServiceArea, PriceOption, ServiceArea
from locallink.booking_reviews import EMPTY_RATING, listing_reviews, rating_summaries
from locallink.bookings import listing_changed
from locallink.models import (
    Category,
    CategorySuggestion,
    Listing,
    LoginSession,
    Proof,
    Review,
    Service,
    User,
)
from locallink.portfolio import portfolio_ids, proof_bytes
from locallink.security import (
    SITE_ROLES,
    current_site,
    current_user,
    database,
    hash_password,
    password_matches,
    require_role,
    session_token_hash,
    site_roles,
)
from locallink.verification import throttle, verify_email

router = APIRouter()
professional = require_role("professional")
admin = require_role("admin")


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Credentials(Input):
    model_config = ConfigDict(str_strip_whitespace=False)
    email: str = Field(
        min_length=3,
        max_length=254,
        pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$",
    )
    password: str = Field(min_length=12, max_length=128)
    challenge: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{43}$")
    code: str | None = Field(default=None, pattern=r"^[0-9]{8}$")

    @model_validator(mode="after")
    def check_pair(self):
        if (self.challenge is None) != (self.code is None):
            raise ValueError("Provide both the code and challenge")
        return self

    @field_validator("email", "name", mode="before", check_fields=False)
    @classmethod
    def trim_text(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value):
        return value.casefold()


class Registration(Credentials):
    email: str = Field(
        max_length=254,
        pattern=r"^[a-zA-Z0-9_+%'-]+(\.[a-zA-Z0-9_+%'-]+)*@[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$",
    )
    name: str = Field(min_length=1, max_length=120)
    role: Literal["customer", "professional"]

    @field_validator("password")
    @classmethod
    def password_length(cls, value):
        if len(value.strip()) < 12:
            raise ValueError("Use at least 12 characters excluding surrounding spaces")
        return value


class Enrollment(Input):
    role: Literal["customer", "professional"]


class Name(Input):
    name: str = Field(min_length=2, max_length=120)


class ServiceInput(Name):
    category_id: int


class ListingInput(Input):
    category_id: int
    title: str = Field(min_length=2, max_length=120)
    description: str = Field(min_length=10, max_length=5000)
    experience: int = Field(ge=0, le=80)
    area: str = Field(min_length=2, max_length=120)
    price: Decimal | None = Field(default=None, gt=0, le=99999999, decimal_places=2)
    unit: Literal["hour", "visit", "service"] | None = None
    price_options: list[PriceInput] | None = Field(
        default=None, min_length=1, max_length=50
    )
    base_area_id: int | None = None
    service_area_ids: list[int] | None = Field(default=None, max_length=100)
    details: str = Field(default="", max_length=3000)
    service_ids: list[int] = Field(default_factory=list, max_length=20)
    custom_services: list[str] = Field(default_factory=list, max_length=20)

    @model_validator(mode="after")
    def pricing_shape(self):
        if (self.price is None) != (self.unit is None):
            raise ValueError("Legacy prices require both amount and unit")
        if self.price_options is not None and self.price is not None:
            raise ValueError("Use pricing options or legacy pricing fields")
        return self

    @field_validator("custom_services")
    @classmethod
    def clean_names(cls, values):
        names = list(dict.fromkeys(" ".join(v.split()) for v in values))
        if any(len(n) < 2 or len(n) > 120 for n in names):
            raise ValueError("Service names must contain 2 to 120 characters")
        return names


class Decision(Input):
    decision: Literal["approved", "rejected", "changes_requested", "hidden"]
    reason: str = Field(default="", max_length=3000)
    # Maps each original proposed name to an existing catalog service.
    resolutions: dict[str, int] = Field(default_factory=dict)


def user_data(user, site):
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "email_status": user.email_status,
        "roles": site_roles(site, user),
    }


def sign_in(user, site, request, response, db):
    cookie_name = f"{site}_session"
    previous_token = request.cookies.get(cookie_name)
    previous = (
        db.get(LoginSession, session_token_hash(site, previous_token))
        if previous_token
        else None
    )
    if previous:
        db.delete(previous)
    token = secrets.token_urlsafe(32)
    csrf = secrets.token_urlsafe(32)
    db.add(
        LoginSession(
            token_hash=session_token_hash(site, token),
            user_id=user.id,
            csrf=csrf,
            expires=int(time.time()) + 43200,
        )
    )
    db.commit()
    response.set_cookie(
        cookie_name,
        token,
        httponly=True,
        secure=request.app.state.settings.secure_cookies,
        samesite="lax",
        max_age=43200,
        path=f"/api/{site}",
    )
    return {"user": user_data(user, site), "csrf": csrf}


@router.post("/auth/register", status_code=201)
def register(
    data: Registration,
    request: Request,
    response: Response,
    db: Session = Depends(database),
):
    site = current_site(request)
    if data.role not in SITE_ROLES[site]:
        raise HTTPException(403, "Register from the site for this role")
    if pending := verify_email(db, request, response, data):
        return pending
    user = User(
        email_status="verified",
        email=data.email,
        name=data.name,
        password_hash=hash_password(data.password),
        roles=[data.role],
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            409, "An account already exists. Sign in to enroll in another role."
        ) from None
    return sign_in(user, site, request, response, db)


@router.post("/auth/login")
def login(
    data: Credentials,
    request: Request,
    response: Response,
    db: Session = Depends(database),
):
    site = current_site(request)
    throttle(db, request, data.email, "login", 12, 300)
    user = db.scalar(select(User).where(User.email == data.email))
    # Run password derivation even when the account is absent.
    stored = user.password_hash if user else "0" * 32 + ":" + "0" * 128
    matches = password_matches(data.password, stored)
    if not user or not matches:
        raise HTTPException(401, "Email or password is incorrect")
    if user.email_status == "pending":
        if pending := verify_email(db, request, response, data):
            return pending
        user.email_status = "verified"
    return sign_in(user, site, request, response, db)


@router.get("/auth/me")
def me(request: Request, user: User = Depends(current_user)):
    return {
        "user": user_data(user, current_site(request)),
        "csrf": request.state.login_session.csrf,
    }


@router.post("/auth/logout")
def logout(
    request: Request,
    response: Response,
    user: User = Depends(current_user),
    db: Session = Depends(database),
):
    db.delete(request.state.login_session)
    db.commit()
    site = current_site(request)
    response.delete_cookie(
        f"{site}_session",
        path=f"/api/{site}",
        httponly=True,
        secure=request.app.state.settings.secure_cookies,
    )
    return {"ok": True}


@router.post("/auth/enroll")
def enroll(
    data: Enrollment,
    request: Request,
    user: User = Depends(current_user),
    db: Session = Depends(database),
):
    site = current_site(request)
    if data.role not in SITE_ROLES[site]:
        raise HTTPException(403, "Sign in on the site for this role to enroll")
    user = db.scalar(
        select(User)
        .where(User.id == user.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if data.role not in user.roles:
        user.roles = [*user.roles, data.role]
        db.commit()
    return user_data(user, site)


@router.get("/catalog")
def catalog(db: Session = Depends(database)):
    categories = db.scalars(
        select(Category).where(Category.active).order_by(Category.name)
    ).all()
    return [
        {
            "id": c.id,
            "name": c.name,
            "services": [
                {"id": s.id, "name": s.name}
                for s in db.scalars(
                    select(Service)
                    .where(Service.category_id == c.id, Service.active)
                    .order_by(Service.name)
                )
            ],
        }
        for c in categories
    ]


@router.post("/admin/categories", status_code=201)
def add_category(
    data: Name, user: User = Depends(admin), db: Session = Depends(database)
):
    category = db.scalar(select(Category).where(Category.name == data.name.casefold()))
    if not category:
        category = Category(name=data.name.casefold())
        db.add(category)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            409, "Category already exists. Refresh the catalog."
        ) from None
    return {"id": category.id, "name": category.name}


def valid_category(db, category_id):
    category = db.get(Category, category_id)
    if not category or not category.active:
        raise HTTPException(422, "Choose an active category")


def valid_service(db, service_id, category_id):
    if service_id is None:
        raise HTTPException(422, "Resolve every custom service before approval")
    service = db.get(Service, service_id)
    if not service or not service.active or service.category_id != category_id:
        raise HTTPException(422, "Choose an active service in this category")


@router.post("/admin/services", status_code=201)
def add_service(
    data: ServiceInput, user: User = Depends(admin), db: Session = Depends(database)
):
    valid_category(db, data.category_id)
    key = str(data.category_id) + ":" + " ".join(data.name.casefold().split())
    service = db.scalar(select(Service).where(Service.key == key))
    if not service:
        service = Service(category_id=data.category_id, name=data.name, key=key)
        db.add(service)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        service = db.scalar(select(Service).where(Service.key == key))
    return {"id": service.id, "name": service.name}


@router.post("/professional/category-suggestions", status_code=201)
def suggest(
    data: Name, user: User = Depends(professional), db: Session = Depends(database)
):
    db.add(CategorySuggestion(owner_id=user.id, name=data.name))
    db.commit()
    return {"status": "pending"}


@router.get("/admin/category-suggestions")
def suggestions(user: User = Depends(admin), db: Session = Depends(database)):
    return [
        {"id": s.id, "name": s.name, "status": s.status}
        for s in db.scalars(select(CategorySuggestion))
    ]


@router.post("/professional/listings", status_code=201)
def submit(
    data: ListingInput,
    user: User = Depends(professional),
    db: Session = Depends(database),
):
    professional_lock(db, user.id)
    valid_category(db, data.category_id)
    if not data.service_ids and not data.custom_services:
        raise HTTPException(422, "Select or propose at least one service")
    for service_id in data.service_ids:
        valid_service(db, service_id, data.category_id)
    listing = Listing(
        owner_id=user.id,
        **data.model_dump(
            exclude={"price_options", "service_area_ids", "base_area_id"}
        ),
    )
    db.add(listing)
    db.flush()
    listing_terms(db, listing, data)
    db.commit()
    return {"id": listing.id, "status": listing.status}


def listing_data(listing, db, private=False, photos=None):
    owner = db.get(User, listing.owner_id)
    result = {
        "id": listing.id,
        "title": listing.title,
        "description": listing.description,
        "experience": listing.experience,
        "area": listing.area,
        "base_area_id": listing.base_area_id,
        "price": str(listing.price) if listing.price is not None else None,
        "unit": listing.unit,
        "details": listing.details,
        "status": listing.status,
        "category_id": listing.category_id,
        "professional": owner.name,
        "price_options": [
            option_data(option)
            for option in db.scalars(
                select(PriceOption)
                .where(PriceOption.listing_id == listing.id, PriceOption.active)
                .order_by(PriceOption.id)
            )
        ],
        "service_area_ids": list(
            db.scalars(
                select(ListingServiceArea.area_id)
                .where(ListingServiceArea.listing_id == listing.id)
                .order_by(ListingServiceArea.area_id)
            )
        ),
        "localities": list(
            db.scalars(
                select(ServiceArea.locality)
                .join(ListingServiceArea)
                .where(ListingServiceArea.listing_id == listing.id, ServiceArea.active)
                .order_by(ServiceArea.locality)
            )
        ),
        "services": [
            {"id": s.id, "name": s.name}
            for sid in listing.service_ids
            if (s := db.get(Service, sid))
        ],
    }
    if photos is None:
        photos = (
            portfolio_ids(db, [listing.id]).get(listing.id, [])
            if is_public_listing(db, listing)
            else []
        )
    result["portfolio"] = photos
    if private:
        result["proofs"] = [
            {"id": proof.id, "filename": proof.filename, "kind": proof.kind}
            for proof in db.execute(
                select(Proof.id, Proof.filename, Proof.kind)
                .where(Proof.listing_id == listing.id)
                .order_by(Proof.id)
            )
        ]
        result["custom_services"] = listing.custom_services
        result["reviews"] = [
            {"decision": r.decision, "reason": r.reason, "date": r.date}
            for r in db.scalars(
                select(Review)
                .where(Review.listing_id == listing.id)
                .order_by(Review.id)
            )
        ]
    return result


def is_public_listing(db, listing):
    return (
        listing is not None
        and listing.status == "approved"
        and listing.active
        and db.get(Category, listing.category_id).active
        and all(db.get(Service, sid).active for sid in listing.service_ids)
    )


@router.get("/portfolio/{proof_id}")
def portfolio(proof_id: int, request: Request, db: Session = Depends(database)):
    proof = db.get(Proof, proof_id)
    if not proof or proof.kind != "photo" or not proof.public_requested:
        raise HTTPException(404, "Photo not found")
    listing = db.get(Listing, proof.listing_id)
    if not is_public_listing(db, listing):
        raise HTTPException(404, "Photo not found")
    return Response(
        proof_bytes(proof, request.app.state.portfolio_store),
        media_type=proof.content_type,
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"},
    )


@router.put("/professional/listings/{listing_id}")
def correct_listing(
    listing_id: int,
    data: ListingInput,
    user: User = Depends(professional),
    db: Session = Depends(database),
):
    professional_lock(db, user.id)
    listing = db.scalar(
        select(Listing)
        .where(Listing.id == listing_id, Listing.owner_id == user.id)
        .with_for_update()
    )
    if not listing:
        raise HTTPException(404, "Listing not found")
    valid_category(db, data.category_id)
    if not data.service_ids and not data.custom_services:
        raise HTTPException(422, "Select or propose at least one service")
    for service_id in data.service_ids:
        valid_service(db, service_id, data.category_id)
    for key, value in data.model_dump(
        exclude={"price_options", "service_area_ids", "base_area_id"}
    ).items():
        setattr(listing, key, value)
    listing_terms(db, listing, data)
    listing.status = "pending"
    listing_changed(db, listing, user.id)
    db.commit()
    return {"status": "pending"}


class ProofInput(Input):
    filename: str = Field(min_length=1, max_length=150)
    kind: Literal["certificate", "photo"]
    content_type: Literal["application/pdf", "image/png", "image/jpeg"]
    content: str = Field(max_length=2800000)
    public_requested: bool = False


@router.post("/professional/listings/{listing_id}/proofs", status_code=201)
def upload_proof(
    listing_id: int,
    data: ProofInput,
    request: Request,
    user: User = Depends(professional),
    db: Session = Depends(database),
):
    professional_lock(db, user.id)
    listing = db.scalar(
        select(Listing)
        .where(Listing.id == listing_id, Listing.owner_id == user.id)
        .with_for_update()
    )
    if not listing:
        raise HTTPException(404, "Listing not found")
    try:
        content = base64.b64decode(data.content, validate=True)
    except (ValueError, binascii.Error):
        raise HTTPException(422, "Invalid file data") from None
    signatures = {
        "application/pdf": b"%PDF-",
        "image/png": b"\x89PNG\r\n\x1a\n",
        "image/jpeg": b"\xff\xd8\xff",
    }
    if (
        not content.startswith(signatures[data.content_type])
        or len(content) > 2 * 1024 * 1024
    ):
        raise HTTPException(422, "Choose a PDF, PNG or JPEG under 2 MB")
    if data.kind == "certificate" and data.public_requested:
        raise HTTPException(422, "Certificates must stay private")
    if data.kind == "photo" and data.content_type == "application/pdf":
        raise HTTPException(422, "Choose an image for a portfolio photo")
    store = request.app.state.portfolio_store
    object_key = (
        store.upload(content, data.content_type)
        if store and data.public_requested
        else None
    )
    db.add(
        Proof(
            listing_id=listing.id,
            filename=data.filename,
            kind=data.kind,
            content_type=data.content_type,
            content=None if object_key else content,
            object_key=object_key,
            public_requested=data.public_requested,
        )
    )
    listing.status = "pending"
    listing_changed(db, listing, user.id)
    db.commit()
    return {"status": "pending"}


@router.get("/proofs/{proof_id}")
def download_proof(
    proof_id: int,
    request: Request,
    user: User = Depends(current_user),
    db: Session = Depends(database),
):
    roles = site_roles(current_site(request), user)
    proof = db.get(Proof, proof_id)
    if not proof or (
        "admin" not in roles
        and (
            "professional" not in roles
            or db.get(Listing, proof.listing_id).owner_id != user.id
        )
    ):
        raise HTTPException(404, "Proof not found")
    return Response(
        proof_bytes(proof, request.app.state.portfolio_store),
        media_type=proof.content_type,
        headers={
            "Content-Disposition": 'attachment; filename="proof"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )


@router.get("/professional/listings")
def own_listings(user: User = Depends(professional), db: Session = Depends(database)):
    return [
        listing_data(listing, db, True)
        for listing in db.scalars(
            select(Listing)
            .where(Listing.owner_id == user.id)
            .order_by(Listing.id.desc())
        )
    ]


@router.get("/admin/listings")
def review_queue(user: User = Depends(admin), db: Session = Depends(database)):
    return [
        listing_data(listing, db, True)
        for listing in db.scalars(select(Listing).order_by(Listing.id.desc()))
    ]


@router.post("/admin/listings/{listing_id}/review")
def review(
    listing_id: int,
    data: Decision,
    user: User = Depends(admin),
    db: Session = Depends(database),
):
    owner_id = db.scalar(select(Listing.owner_id).where(Listing.id == listing_id))
    if owner_id is None:
        raise HTTPException(404, "Listing not found")
    professional_lock(db, owner_id)
    listing = db.scalar(
        select(Listing).where(Listing.id == listing_id).with_for_update()
    )
    if not listing:
        raise HTTPException(404, "Listing not found")
    if data.decision != "approved" and not data.reason:
        raise HTTPException(422, "Enter a reason for this decision")
    if data.decision == "approved":
        valid_category(db, listing.category_id)
        resolved = list(listing.service_ids)
        for name in listing.custom_services:
            service_id = data.resolutions.get(name)
            valid_service(db, service_id, listing.category_id)
            resolved.append(service_id)
        for service_id in resolved:
            valid_service(db, service_id, listing.category_id)
        listing.service_ids = list(dict.fromkeys(resolved))
        listing.custom_services = []
    listing.status = data.decision
    listing_changed(db, listing, user.id)
    db.add(
        Review(
            listing_id=listing.id,
            reviewer_id=user.id,
            decision=data.decision,
            reason=data.reason,
            date=datetime.now(timezone.utc).isoformat(),
        )
    )
    db.commit()
    return {"status": listing.status}


def visible_listings(db, *conditions):
    return [
        listing
        for listing in db.scalars(
            select(Listing)
            .where(Listing.status == "approved", Listing.active, *conditions)
            .order_by(Listing.id)
        )
        if is_public_listing(db, listing)
    ]


@router.get("/listings")
def public_listings(db: Session = Depends(database)):
    listings = visible_listings(db)
    listing_ids = [listing.id for listing in listings]
    ratings = rating_summaries(db, listing_ids)
    photos = portfolio_ids(db, listing_ids)
    return [
        {
            **listing_data(listing, db, photos=photos.get(listing.id, [])),
            "rating_summary": ratings.get(listing.id, EMPTY_RATING),
        }
        for listing in listings
    ]


@router.get("/listings/{listing_id}/worker")
def worker_profile(listing_id: int, db: Session = Depends(database)):
    selected = db.get(Listing, listing_id)
    if not is_public_listing(db, selected):
        raise HTTPException(404, "Listing not found")
    listings = visible_listings(db, Listing.owner_id == selected.owner_id)
    listings.sort(key=lambda listing: listing.id != listing_id)
    reviews = listing_reviews(db, [listing.id for listing in listings])
    return {
        "name": db.get(User, selected.owner_id).name,
        "listings": [
            {
                "id": listing.id,
                "title": listing.title,
                "customer_reviews": reviews[listing.id],
            }
            for listing in listings
        ],
    }
