import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal
from typing import Literal

from fastapi import HTTPException
from pydantic import AwareDatetime, BaseModel, Field, model_validator
from sqlalchemy import select

from locallink.booking_catalog import option_data
from locallink.booking_models import (
    AvailabilityWindow,
    AvailabilityWindowListing,
    BookingReservation,
    ListingServiceArea,
    PriceOption,
    ServiceArea,
)
from locallink.locations import centre, distance_km
from locallink.models import Category, Listing, Service, User

Money = Decimal


def money(value):
    return Decimal(value).quantize(Decimal(".01"), rounding=ROUND_HALF_UP)


def utc(value):
    return (
        value.replace(tzinfo=timezone.utc)
        if value.tzinfo is None
        else value.astimezone(timezone.utc)
    )


def now():
    return datetime.now(timezone.utc)


class Interval(BaseModel):
    starts_at: AwareDatetime
    ends_at: AwareDatetime

    @model_validator(mode="after")
    def check_interval(self):
        self.starts_at, self.ends_at = utc(self.starts_at), utc(self.ends_at)
        if self.ends_at <= self.starts_at or any(
            t.second or t.microsecond for t in (self.starts_at, self.ends_at)
        ):
            raise ValueError("Choose an end after the start using whole minutes")
        return self


class Criteria(Interval):
    service_ids: list[int] = Field(min_length=1, max_length=20)
    area_id: int
    job_description: str = Field(min_length=1, max_length=3000)
    quantity: int = Field(default=1, ge=1, le=100)
    budget: Money | None = Field(default=None, gt=0, le=99999999, decimal_places=2)
    budget_unit: Literal["hour", "total"] = "total"
    budget_scope: Literal["labour", "whole_job"] = "whole_job"
    experience: int = Field(default=0, ge=0, le=80)
    preference: Literal["price", "experience", "earliest", "nearest"] = "price"

    def validate_search(self, db):
        area = db.get(ServiceArea, self.area_id)
        services = set(self.service_ids)
        if self.starts_at <= now():
            raise HTTPException(422, "Choose a future appointment")
        if (
            not area
            or not area.active
            or services
            != set(
                db.scalars(
                    select(Service.id).where(Service.id.in_(services), Service.active)
                )
            )
        ):
            raise HTTPException(422, "Select an active locality and services")
        return area


def overlaps(model, starts, ends):
    return (model.starts_at < ends, model.ends_at > starts)


def covers(db, listing_id, starts, ends):
    windows = db.execute(
        select(AvailabilityWindow.starts_at, AvailabilityWindow.ends_at)
        .join(AvailabilityWindowListing)
        .where(
            AvailabilityWindowListing.listing_id == listing_id,
            AvailabilityWindow.active,
            *overlaps(AvailabilityWindow, starts, ends),
        )
        .order_by(AvailabilityWindow.starts_at)
    )
    cursor = starts
    for start, end in windows:
        if utc(start) > cursor:
            break
        cursor = max(cursor, utc(end))
        if cursor >= ends:
            return True
    return False


def occupied(db, professional_id, starts, ends):
    return (
        db.scalar(
            select(BookingReservation.booking_id)
            .where(
                BookingReservation.professional_id == professional_id,
                BookingReservation.released_at.is_(None),
                *overlaps(BookingReservation, starts, ends),
            )
            .limit(1)
        )
        is not None
    )


def eligible(db, listing, services, area_id):
    category = db.get(Category, listing.category_id)
    area = db.get(ServiceArea, area_id)
    return (
        listing.active
        and listing.status == "approved"
        and category.active
        and area is not None
        and area.active
        and db.get(ListingServiceArea, (listing.id, area_id)) is not None
        and set(services).issubset(listing.service_ids)
        and all(
            (service := db.get(Service, sid)) is not None and service.active
            for sid in listing.service_ids
        )
    )


def comparable(criteria, scope, rate, total):
    if criteria.budget is None:
        return total
    if scope != criteria.budget_scope:
        return None
    return rate if criteria.budget_unit == "hour" else total


def offer(db, listing, option, criteria):
    if not set(criteria.service_ids).issubset(
        option.service_ids or listing.service_ids
    ):
        return None
    terms = option_data(option)
    mins = int((criteria.ends_at - criteria.starts_at).total_seconds() // 60)
    quantity = mins if option.kind == "hourly" else criteria.quantity
    total = option.amount
    if total is not None:
        total = money(
            total * quantity / 60 if option.kind == "hourly" else total * quantity
        )
    rate = option.amount if option.kind == "hourly" else None
    comparison = comparable(criteria, option.price_scope, rate, total)
    if (
        comparison is not None
        and criteria.budget is not None
        and comparison > criteria.budget
    ):
        return None
    reason = None
    if total is None:
        reason = "custom_quote"
    elif criteria.budget is not None and comparison is None:
        reason = "incomparable_budget"
    return {
        **terms,
        "distance_km": distance_km(
            centre(db.get(ServiceArea, criteria.area_id)),
            centre(db.get(ServiceArea, listing.base_area_id))
            if listing.base_area_id
            else None,
        ),
        "listing_id": listing.id,
        "listing_title": listing.title,
        "professional": db.get(User, listing.owner_id).name,
        "experience": listing.experience,
        "quantity": quantity,
        "total": str(total) if total is not None else None,
        "amount_kind": "fixed" if option.kind == "fixed" else "estimate",
        "quote_reason": reason,
        "starts_at": criteria.starts_at.isoformat(),
        "ends_at": criteria.ends_at.isoformat(),
    }


def fingerprint(value):
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def offer_token(secret, criteria, terms):
    digest = fingerprint([criteria.model_dump(mode="json"), terms])
    return hmac.new(secret.encode(), digest.encode(), hashlib.sha256).hexdigest()


def first_slot(db, listing, criteria, duration):
    """A free interval can start at the lower bound, an opening or a release."""
    start, end = criteria.starts_at, criteria.ends_at
    openings = db.execute(
        select(AvailabilityWindow.starts_at, AvailabilityWindow.ends_at)
        .join(AvailabilityWindowListing)
        .where(
            AvailabilityWindowListing.listing_id == listing.id,
            AvailabilityWindow.active,
            *overlaps(AvailabilityWindow, start, end),
        )
        .order_by(AvailabilityWindow.starts_at)
    )
    spans = []
    for left, right in openings:
        left, right = max(start, utc(left)), min(end, utc(right))
        if spans and left <= spans[-1][1]:
            spans[-1] = (spans[-1][0], max(right, spans[-1][1]))
        else:
            spans.append((left, right))
    busy = db.execute(
        select(BookingReservation.starts_at, BookingReservation.ends_at)
        .where(
            BookingReservation.professional_id == listing.owner_id,
            BookingReservation.released_at.is_(None),
            *overlaps(BookingReservation, start, end),
        )
        .order_by(BookingReservation.starts_at)
    ).all()
    for left, right in spans:
        for cursor, limit in free_intervals(left, right, busy):
            if cursor + duration <= limit:
                return criteria.model_copy(
                    update={"starts_at": cursor, "ends_at": cursor + duration}
                )
    return None


def free_intervals(cursor, limit, reservations):
    """Subtract ordered half-open commitments across every skill."""
    for start, end in reservations:
        start, end = utc(start), utc(end)
        if start >= limit:
            break
        if start > cursor:
            yield cursor, start
        cursor = max(cursor, end)
        if cursor >= limit:
            return
    if cursor < limit:
        yield cursor, limit


def search(
    db, criteria, secret, *, customer_id=None, duration_minutes=None, explain=False
):
    criteria.validate_search(db)
    priced, quotes = [], []
    blocked = set()
    for listing in db.scalars(
        select(Listing)
        .join(ListingServiceArea)
        .where(
            ListingServiceArea.area_id == criteria.area_id,
            Listing.active,
            Listing.status == "approved",
            True if explain else Listing.experience >= criteria.experience,
        )
    ):
        if listing.owner_id == customer_id or not eligible(
            db, listing, criteria.service_ids, criteria.area_id
        ):
            continue
        if listing.experience < criteria.experience:
            blocked.add("experience")
            continue
        slot = criteria
        if duration_minutes:
            slot = first_slot(
                db, listing, criteria, timedelta(minutes=duration_minutes)
            )
            if slot is None:
                blocked.add("slot")
                continue
        elif not covers(
            db, listing.id, criteria.starts_at, criteria.ends_at
        ) or occupied(db, listing.owner_id, criteria.starts_at, criteria.ends_at):
            blocked.add("slot")
            continue
        has_option = False
        for option in db.scalars(
            select(PriceOption).where(
                PriceOption.listing_id == listing.id, PriceOption.active
            )
        ):
            if not set(criteria.service_ids).issubset(
                option.service_ids or listing.service_ids
            ):
                continue
            has_option = True
            terms = offer(db, listing, option, slot)
            if terms is None:
                blocked.add("price")
                continue
            if terms["quote_reason"]:
                quotes.append(terms)
            else:
                priced.append(
                    {**terms, "offer_token": offer_token(secret, slot, terms)}
                )

        if not has_option:
            blocked.add("none")

    def proximity(row):
        if criteria.preference != "nearest":
            return ()
        distance = row["distance_km"]
        return (distance is None, distance)

    def rank(row):
        price = Decimal(
            row["amount"]
            if criteria.budget is not None and criteria.budget_unit == "hour"
            else row["total"]
        )
        scope = row["price_scope"]
        order = (
            (-row["experience"], scope, price)
            if criteria.preference == "experience"
            else (scope, price, -row["experience"])
        )
        first = (row["starts_at"],) if criteria.preference == "earliest" else ()
        return (
            *proximity(row),
            *first,
            *order,
            row["starts_at"],
            row["listing_id"],
            row["id"],
        )

    results = {
        "priced_matches": sorted(priced, key=rank),
        "quote_required": sorted(
            quotes,
            key=lambda row: (
                *proximity(row),
                -row["experience"],
                row["listing_id"],
                row["id"],
            ),
        ),
    }

    # Report only a common obstacle among visible candidates. Never reveal
    # rejected providers, owners' calendars or individual failed checks.
    if explain and not priced:
        if quotes:
            results["reason"] = "quote"
        elif not blocked:
            results["reason"] = "coverage"
        else:
            results["reason"] = next(iter(blocked)) if len(blocked) == 1 else "none"
    return results
