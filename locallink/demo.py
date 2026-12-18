"""Fictional fixtures for a dedicated public demo database."""

from datetime import datetime, time, timedelta

from sqlalchemy import select

from locallink.api import ListingInput
from locallink.booking_api import IST
from locallink.booking_catalog import PriceInput, catalog_lock, listing_terms
from locallink.booking_models import (
    AvailabilityWindow,
    AvailabilityWindowListing,
    ServiceArea,
)
from locallink.matching import now, utc
from locallink.models import Category, Listing, Review, Service, User
from locallink.security import hash_password, password_matches

DEMO_IDENTITIES = {
    "customer": "Demo Customer",
    "professional": "Demo Professional",
    "admin": "Demo Administrator",
}
DEMO_LOCALITY = "Demo North (fictional)"
DEMO_TUTOR = "School maths tutoring (fictional)"


def demo_passwords(environment):
    passwords = {}
    seen = {}
    errors = []
    for role in DEMO_IDENTITIES:
        key = f"DEMO_{role.upper()}_PASSWORD"
        password = environment.get(key, "").strip()
        if not password:
            errors.append(f"{key} is missing or empty")
        elif not 12 <= len(password) <= 128:
            errors.append(f"{key} must contain 12–128 characters")
        elif password in seen:
            errors.append(f"{key} must differ from {seen[password]}")
        else:
            seen[password] = key
            passwords[role] = password
    if errors:
        raise SystemExit("Demo password configuration: " + ". ".join(errors) + ".")
    return passwords


def seed_public_demo(db, passwords):
    catalog_lock(db, exclusive=True)
    users = {}
    for role, name in DEMO_IDENTITIES.items():
        email = f"{role}@locallink.example"
        user = db.scalar(select(User).where(User.email == email))
        if user is None:
            user = User(
                email=email,
                name=name,
                roles=[role],
                password_hash=hash_password(passwords[role]),
            )
            db.add(user)
        elif (
            user.name != name
            or role not in user.roles
            or (
                user.email_status == "pending"
                and not password_matches(passwords[role], user.password_hash)
            )
        ):
            raise SystemExit(
                f"Demo identity already belongs to another account: {email}"
            )
        user.email_status = "provisioned"
        users[role] = user

    area = db.scalar(
        select(ServiceArea).where(
            ServiceArea.city == "Warangal", ServiceArea.locality == DEMO_LOCALITY
        )
    )
    if area is None:
        area = ServiceArea(locality=DEMO_LOCALITY)
        db.add(area)
    db.flush()

    professional = users["professional"]
    for category, service_name, title, approved in (
        ("education", "Tutoring", DEMO_TUTOR, True),
        ("technical", "Computer repair", "Computer help (fictional)", False),
    ):
        listing = db.scalar(
            select(Listing)
            .where(Listing.owner_id == professional.id, Listing.title == title)
            .order_by(Listing.id)
            .limit(1)
        )
        if listing is None:
            service = db.execute(
                select(Service)
                .join(Category)
                .where(Category.name == category, Service.name == service_name)
            ).scalar_one()
            data = ListingInput(
                category_id=service.category_id,
                title=title,
                description="Fictional provider profile for trying the Local Link demo.",
                experience=3,
                area=area.city,
                service_ids=[service.id],
                service_area_ids=[area.id],
                price_options=[
                    PriceInput(
                        title="Hourly session",
                        kind="hourly",
                        amount=480,
                        price_scope="whole_job",
                    )
                ],
            )
            listing = Listing(
                owner_id=professional.id,
                status="approved" if approved else "pending",
                **data.model_dump(exclude={"price_options", "service_area_ids"}),
            )
            db.add(listing)
            db.flush()
            listing_terms(db, listing, data)
            if approved:
                db.add(
                    Review(
                        listing_id=listing.id,
                        reviewer_id=users["admin"].id,
                        decision="approved",
                        reason="Fictional demo listing",
                        date=now().isoformat(),
                    )
                )
        if approved:
            seed_tutoring_openings(db, professional.id, listing.id)
    db.commit()


def seed_tutoring_openings(db, professional_id, listing_id):
    current = now()
    first_day = current.astimezone(IST).date()
    existing_starts = {
        utc(starts_at)
        for starts_at in db.scalars(
            select(AvailabilityWindow.starts_at)
            .join(AvailabilityWindowListing)
            .where(
                AvailabilityWindowListing.listing_id == listing_id,
                AvailabilityWindow.ends_at > current,
            )
        )
    }
    for offset in range(31):
        day = first_day + timedelta(days=offset)
        starts_at = utc(datetime.combine(day, time(9), IST))
        ends_at = utc(datetime.combine(day, time(17), IST))
        if ends_at <= current or starts_at in existing_starts:
            continue
        opening = AvailabilityWindow(
            professional_id=professional_id, starts_at=starts_at, ends_at=ends_at
        )
        db.add(opening)
        db.flush()
        db.add(AvailabilityWindowListing(window_id=opening.id, listing_id=listing_id))
