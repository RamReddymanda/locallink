from datetime import timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, false, func, select
from sqlalchemy.orm import Session

from locallink.booking_catalog import catalog_lock, professional_lock
from locallink.booking_models import (
    AvailabilityWindow,
    AvailabilityWindowListing,
    Booking,
    BookingEvent,
    BookingReservation,
    BookingReview,
    Notification,
    ServiceArea,
)
from locallink.booking_reviews import (
    EMPTY_RATING,
    ReviewInput,
    rating_summaries,
    review_data,
    save_review,
)
from locallink.bookings import (
    UNCONFIRMED,
    Action,
    Approval,
    Completion,
    Proposal,
    Reason,
    Submission,
    act,
    affected_requests,
    booking_data,
    coverage_changed,
    create_booking,
    end_request,
    expire_bookings,
)
from locallink.locations import centre
from locallink.matching import Criteria, Interval, free_intervals, now, search, utc
from locallink.models import Listing, User
from locallink.portfolio import portfolio_ids
from locallink.security import (
    current_site,
    current_user,
    database,
    require_role,
    site_roles,
)

router = APIRouter()
professional = require_role("professional")
customer = require_role("customer")
admin = require_role("admin")
IST = timezone(timedelta(hours=5, minutes=30))


def portal_bookings(request: Request, user: User):
    roles = site_roles(current_site(request), user)
    if "customer" in roles:
        return Booking.customer_id == user.id
    if "professional" in roles:
        return Booking.professional_id == user.id
    return false()


class AreaInput(BaseModel):
    locality: str = Field(min_length=1, max_length=120, pattern=r"\S")
    active: bool = True


def area_data(area):
    return {
        "id": area.id,
        "city": area.city,
        "locality": area.locality,
        "centre": centre(area),
        "timezone": area.timezone,
        "active": area.active,
    }


@router.get("/service-areas")
def areas(include_inactive: bool = False, db: Session = Depends(database)):
    query = select(ServiceArea).order_by(ServiceArea.locality)
    if not include_inactive:
        query = query.where(ServiceArea.active)
    return [area_data(area) for area in db.scalars(query)]


@router.post("/admin/service-areas", status_code=201)
@router.patch("/admin/service-areas/{area_id}")
def save_area(
    data: AreaInput,
    area_id: int | None = None,
    user: User = Depends(admin),
    db: Session = Depends(database),
):
    catalog_lock(db, exclusive=True)
    locality = " ".join(data.locality.split())
    if any(
        area.id != area_id and area.locality.casefold() == locality.casefold()
        for area in db.scalars(select(ServiceArea))
    ):
        raise HTTPException(409, "This locality already exists")
    if area_id is None:
        area = ServiceArea(locality=locality, active=data.active)
        db.add(area)
    else:
        area = db.get(ServiceArea, area_id)
        if not area:
            raise HTTPException(404, "Locality not found")
        area.locality, area.active = locality, data.active
        if not data.active:
            for booking in affected_requests(db, Booking.area_id == area.id):
                end_request(db, booking, "cancelled", "locality_unavailable", user.id)
    db.commit()
    return area_data(area)


class OpeningInput(Interval):
    listing_ids: list[int] = Field(min_length=1, max_length=50)
    active: bool = True


def window_data(db, window):
    return {
        "id": window.id,
        "starts_at": utc(window.starts_at),
        "ends_at": utc(window.ends_at),
        "active": window.active,
        "listing_ids": list(
            db.scalars(
                select(AvailabilityWindowListing.listing_id)
                .where(AvailabilityWindowListing.window_id == window.id)
                .order_by(AvailabilityWindowListing.listing_id)
            )
        ),
    }


@router.get("/professional/availability")
def availability(user: User = Depends(professional), db: Session = Depends(database)):
    current = now()
    earliest = current.replace(second=0, microsecond=0) + timedelta(minutes=1)
    reservations = db.scalars(
        select(BookingReservation)
        .where(
            BookingReservation.professional_id == user.id,
            BookingReservation.released_at.is_(None),
            BookingReservation.ends_at > current,
        )
        .order_by(BookingReservation.starts_at)
    ).all()
    busy = [(row.starts_at, row.ends_at) for row in reservations]
    openings = []
    for window in db.scalars(
        select(AvailabilityWindow)
        .where(AvailabilityWindow.professional_id == user.id)
        .order_by(AvailabilityWindow.starts_at)
    ):
        data = window_data(db, window)
        data["free_slots"] = (
            [
                {"starts_at": start, "ends_at": end}
                for start, end in free_intervals(
                    max(earliest, data["starts_at"]), data["ends_at"], busy
                )
            ]
            if window.active
            else []
        )
        openings.append(data)
    return {
        "openings": openings,
        "reservations": [
            {
                "booking_id": row.booking_id,
                "starts_at": utc(row.starts_at),
                "ends_at": utc(row.ends_at),
            }
            for row in reservations
        ],
    }


@router.post("/professional/availability", status_code=201)
@router.patch("/professional/availability/{window_id}")
def save_window(
    data: OpeningInput,
    window_id: int | None = None,
    user: User = Depends(professional),
    db: Session = Depends(database),
):
    professional_lock(db, user.id)
    window = db.get(AvailabilityWindow, window_id) if window_id is not None else None
    if window_id is not None and (not window or window.professional_id != user.id):
        raise HTTPException(404, "Opening not found")
    ids = set(data.listing_ids)
    allowed = set(
        db.scalars(
            select(Listing.id).where(Listing.id.in_(ids), Listing.owner_id == user.id)
        )
    )
    if allowed != ids:
        raise HTTPException(422, "Select your own listings")
    if data.active and (
        data.ends_at <= now()
        or data.starts_at.astimezone(IST).date()
        != (data.ends_at - timedelta(microseconds=1)).astimezone(IST).date()
    ):
        raise HTTPException(422, "Choose an opening on one date that has not ended")
    if window is None:
        window = AvailabilityWindow(professional_id=user.id)
        db.add(window)
    else:
        db.execute(
            delete(AvailabilityWindowListing).where(
                AvailabilityWindowListing.window_id == window.id
            )
        )
    window.starts_at, window.ends_at, window.active = (
        data.starts_at,
        data.ends_at,
        data.active,
    )
    db.flush()
    db.add_all(
        AvailabilityWindowListing(window_id=window.id, listing_id=lid) for lid in ids
    )
    if window_id is not None:
        coverage_changed(db, user.id, user.id)
    db.commit()
    return window_data(db, window)


class MatchInput(Criteria):
    explain: bool = False
    duration_minutes: int | None = Field(default=None, ge=1, le=1440)


@router.post("/matches")
def matches(
    data: MatchInput,
    request: Request,
    user: User = Depends(customer),
    db: Session = Depends(database),
):
    results = search(
        db,
        Criteria.model_validate(data.model_dump()),
        request.app.state.offer_signing_key,
        customer_id=user.id,
        duration_minutes=data.duration_minutes,
        explain=data.explain,
    )
    offers = results["priced_matches"] + results["quote_required"]
    listing_ids = {offer["listing_id"] for offer in offers}
    ratings = rating_summaries(db, listing_ids)
    photos = portfolio_ids(db, listing_ids)
    for offer in offers:
        listing_id = offer["listing_id"]
        offer["rating_summary"] = ratings.get(listing_id, EMPTY_RATING)
        offer["portfolio"] = photos.get(listing_id, [])[:1]
    return results


@router.post("/bookings", status_code=201)
def submit_booking(
    data: Submission,
    request: Request,
    response: Response,
    user: User = Depends(customer),
    db: Session = Depends(database),
):
    result = create_booking(
        db,
        user.id,
        data,
        request.app.state.offer_signing_key,
        request.app.state.settings.booking_timeout_hours,
    )
    if result.pop("replayed", False):
        response.status_code = 200
    return result


@router.get("/bookings")
def bookings(
    request: Request,
    role: Literal["customer", "professional"],
    group: Literal["all", "upcoming", "pending", "completed", "closed"] = "all",
    offset: int = Query(0, ge=0),
    limit: int = Query(25, ge=1, le=100),
    user: User = Depends(current_user),
    db: Session = Depends(database),
):
    if role not in site_roles(current_site(request), user):
        raise HTTPException(403, "Enroll in the requested role")
    owned = (
        Booking.customer_id if role == "customer" else Booking.professional_id
    ) == user.id
    expire_bookings(db, owned)
    query = select(Booking).where(owned)
    if group == "upcoming":
        query = query.where(
            Booking.status == "confirmed", Booking.ends_at > now()
        ).order_by(Booking.starts_at)
    elif group == "pending":
        query = query.where(Booking.status.in_(UNCONFIRMED))
    elif group == "completed":
        query = query.where(Booking.status == "completed")
    elif group == "closed":
        query = query.where(Booking.status.in_(("cancelled", "declined", "expired")))
    rows = db.scalars(query.order_by(Booking.id.desc()).offset(offset).limit(limit))
    return [booking_data(db, row, user.id) for row in rows]


@router.get("/bookings/{booking_id}")
def details(
    booking_id: int,
    request: Request,
    user: User = Depends(current_user),
    db: Session = Depends(database),
):
    row = db.scalar(
        select(Booking).where(Booking.id == booking_id, portal_bookings(request, user))
    )
    if not row:
        raise HTTPException(404, "Booking not found")
    expire_bookings(db, Booking.id == booking_id)
    detail = booking_data(db, row, user.id, history=True)
    if user.id == row.customer_id and row.status == "completed":
        review = db.get(BookingReview, booking_id)
        detail["customer_review"] = review_data(review) if review else None
    return detail


@router.post("/bookings/{booking_id}/accept")
def accept(
    booking_id: int,
    data: Action,
    user: User = Depends(professional),
    db: Session = Depends(database),
):
    return act(db, user.id, booking_id, "accept", data)


@router.post("/bookings/{booking_id}/decline")
def decline(
    booking_id: int,
    data: Reason,
    user: User = Depends(professional),
    db: Session = Depends(database),
):
    return act(db, user.id, booking_id, "decline", data)


@router.post("/bookings/{booking_id}/cancel")
def cancel(
    booking_id: int,
    data: Reason,
    request: Request,
    user: User = Depends(current_user),
    db: Session = Depends(database),
):
    if not db.scalar(
        select(Booking.id).where(
            Booking.id == booking_id, portal_bookings(request, user)
        )
    ):
        raise HTTPException(404, "Booking not found")
    return act(db, user.id, booking_id, "cancel", data)


@router.post("/bookings/{booking_id}/quotes")
def propose(
    booking_id: int,
    data: Proposal,
    user: User = Depends(professional),
    db: Session = Depends(database),
):
    return act(db, user.id, booking_id, "quote", data)


@router.post("/bookings/{booking_id}/quotes/{revision}/approve")
def approve(
    booking_id: int,
    revision: int,
    data: Approval,
    user: User = Depends(customer),
    db: Session = Depends(database),
):
    return act(db, user.id, booking_id, "approve", data, revision)


@router.post("/bookings/{booking_id}/quotes/{revision}/reject")
def reject(
    booking_id: int,
    revision: int,
    data: Action,
    user: User = Depends(customer),
    db: Session = Depends(database),
):
    return act(db, user.id, booking_id, "reject", data, revision)


@router.post("/bookings/{booking_id}/direct-payment/{revision}/report")
def report_payment(
    booking_id: int,
    revision: int,
    data: Action,
    user: User = Depends(customer),
    db: Session = Depends(database),
):
    return act(db, user.id, booking_id, "report_payment", data, revision)


@router.post("/bookings/{booking_id}/direct-payment/{revision}/confirm")
def confirm_receipt(
    booking_id: int,
    revision: int,
    data: Action,
    user: User = Depends(professional),
    db: Session = Depends(database),
):
    return act(db, user.id, booking_id, "confirm_receipt", data, revision)


@router.post("/bookings/{booking_id}/complete")
def complete(
    booking_id: int,
    data: Completion,
    user: User = Depends(professional),
    db: Session = Depends(database),
):
    return act(db, user.id, booking_id, "complete", data)


@router.post("/bookings/{booking_id}/review", status_code=201)
def create_review(
    booking_id: int,
    data: ReviewInput,
    user: User = Depends(customer),
    db: Session = Depends(database),
):
    return save_review(db, booking_id, user.id, data)


@router.put("/bookings/{booking_id}/review")
def update_review(
    booking_id: int,
    data: ReviewInput,
    user: User = Depends(customer),
    db: Session = Depends(database),
):
    return save_review(db, booking_id, user.id, data, edit=True)


@router.get("/notifications")
def notifications(
    request: Request,
    response: Response,
    unread_only: bool = False,
    offset: int = Query(0, ge=0),
    limit: int = Query(25, ge=1, le=100),
    user: User = Depends(current_user),
    db: Session = Depends(database),
):
    query = (
        select(Notification, BookingEvent)
        .join(BookingEvent, BookingEvent.id == Notification.event_id)
        .join(Booking, Booking.id == BookingEvent.booking_id)
        .where(Notification.recipient_id == user.id, portal_bookings(request, user))
    )
    unread = query.where(Notification.read_at.is_(None))
    response.headers["X-Unread-Count"] = str(
        db.scalar(unread.with_only_columns(func.count(Notification.id)))
    )
    if unread_only:
        query = unread
    rows = db.execute(
        query.order_by(Notification.id.desc()).offset(offset).limit(limit)
    )
    return [
        {
            "id": note.id,
            "booking_id": event.booking_id,
            "kind": event.kind,
            "detail": event.detail,
            "created_at": utc(event.created_at),
            "read": note.read_at is not None,
        }
        for note, event in rows
    ]


@router.post("/notifications/{notification_id}/read")
def mark_read(
    notification_id: int,
    request: Request,
    user: User = Depends(current_user),
    db: Session = Depends(database),
):
    note = db.scalar(
        select(Notification)
        .join(BookingEvent, BookingEvent.id == Notification.event_id)
        .join(Booking, Booking.id == BookingEvent.booking_id)
        .where(
            Notification.id == notification_id,
            Notification.recipient_id == user.id,
            portal_bookings(request, user),
        )
        .with_for_update(of=Notification)
    )
    if not note:
        raise HTTPException(404, "Notification not found")
    note.read_at = note.read_at or now()
    db.commit()
    return {"read": True}
