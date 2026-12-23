from datetime import timedelta
from decimal import Decimal
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from locallink.booking_catalog import professional_lock
from locallink.booking_models import (
    Booking,
    BookingEvent,
    BookingQuote,
    BookingQuoteLine,
    BookingReservation,
    DirectPayment,
    IdempotencyRecord,
    Notification,
    PriceOption,
)
from locallink.matching import (
    Criteria,
    comparable,
    covers,
    eligible,
    fingerprint,
    money,
    now,
    occupied,
    offer,
    offer_token,
    overlaps,
    search,
    utc,
)
from locallink.models import Listing, User

UNCONFIRMED = ("requested", "awaiting_customer_approval")


def conflict(code, **detail):
    raise HTTPException(409, {"code": code, **detail})


def record_event(db, booking, kind, actor=None, **detail):
    event = BookingEvent(
        booking_id=booking.id,
        actor_id=actor,
        kind=kind,
        detail=detail,
        created_at=now(),
    )
    db.add(event)
    db.flush()
    recipients = {booking.customer_id, booking.professional_id} - {actor}
    db.add_all(
        Notification(recipient_id=recipient, event_id=event.id)
        for recipient in recipients
    )


def get_quote(db, booking, revision):
    if revision is None:
        return None
    return db.scalar(
        select(BookingQuote).where(
            BookingQuote.booking_id == booking.id, BookingQuote.revision == revision
        )
    )


def close_proposal(db, booking, status):
    proposal = get_quote(db, booking, booking.proposed_revision)
    if proposal:
        proposal.status = status
        booking.proposed_revision = None


def end_request(db, booking, status, reason, actor=None):
    if booking.status in UNCONFIRMED and utc(booking.expires_at) <= now():
        status, reason, actor = "expired", "deadline_passed", None
    booking.status, booking.reason = status, reason
    close_proposal(db, booking, "expired" if status == "expired" else "rejected")
    record_event(db, booking, status, actor, reason=reason)


def affected_requests(db, *filters):
    return list(
        db.scalars(
            select(Booking)
            .where(Booking.status.in_(UNCONFIRMED), *filters)
            .order_by(Booking.id)
            .with_for_update()
        )
    )


def coverage_changed(db, professional_id, actor):
    for booking in affected_requests(db, Booking.professional_id == professional_id):
        if utc(booking.expires_at) <= now() or not covers(
            db, booking.listing_id, utc(booking.starts_at), utc(booking.ends_at)
        ):
            end_request(db, booking, "cancelled", "availability_changed", actor)


def listing_changed(db, listing, actor):
    for booking in affected_requests(db, Booking.listing_id == listing.id):
        if listing.status in {"hidden", "rejected"}:
            end_request(db, booking, "cancelled", "listing_unavailable", actor)
        elif utc(booking.expires_at) <= now():
            end_request(db, booking, "expired", "deadline_passed")
        elif listing.status != "approved":
            record_event(db, booking, "listing_under_review", actor)
        elif not eligible(db, listing, booking.terms["service_ids"], booking.area_id):
            end_request(
                db, booking, "cancelled", "service_or_locality_unavailable", actor
            )
        else:
            record_event(db, booking, "listing_reapproved", actor)


def expire_bookings(db, booking_filter=None):
    query = select(Booking.professional_id).where(
        Booking.status.in_(UNCONFIRMED), Booking.expires_at <= now()
    )
    if booking_filter is not None:
        query = query.where(booking_filter)
    professionals = list(db.scalars(query.distinct().order_by(Booking.professional_id)))
    count = 0
    for professional_id in professionals:
        professional_lock(db, professional_id)
        filters = [
            Booking.professional_id == professional_id,
            Booking.expires_at <= now(),
        ]
        if booking_filter is not None:
            filters.append(booking_filter)
        for booking in affected_requests(db, *filters):
            end_request(db, booking, "expired", "deadline_passed")
            count += 1
    db.commit()
    return count


def replay(db, actor, key, operation, payload):
    digest = fingerprint([operation, payload])
    if db.bind.dialect.name == "postgresql":
        action_lock = int(fingerprint([actor, key])[:16], 16) - 2**63
        db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": action_lock})
    saved = db.get(IdempotencyRecord, (actor, key))
    if saved and saved.fingerprint != digest:
        conflict("action_key_reused")
    return saved, digest


def save_action(db, actor, key, digest, booking, **result):
    result = {"id": booking.id, "status": booking.status, **result}
    db.add(
        IdempotencyRecord(
            actor_id=actor,
            action_key=key,
            fingerprint=digest,
            booking_id=booking.id,
            result=result,
        )
    )
    db.commit()
    return {"action_result": result, **booking_data(db, booking, actor)}


def replay_data(db, saved, actor):
    return {
        "action_result": saved.result,
        "replayed": True,
        **booking_data(db, db.get(Booking, saved.booking_id), actor),
    }


class Action(BaseModel):
    action_key: str = Field(min_length=8, max_length=100)


class Submission(Criteria, Action):
    visit_address: str = Field(min_length=8, max_length=300, pattern=r"(?:\S\s*){8}")
    method: Literal["manual", "auto", "chat"] = "manual"
    option_id: int
    offer_token: str | None = Field(default=None, max_length=64)


class Reason(Action):
    reason: str = Field(default="", max_length=180)


class Approval(Action):
    acknowledge_budget_change: bool = False


class QuoteLine(BaseModel):
    description: str = Field(min_length=1, max_length=300)
    unit: Literal["hour", "item", "fee"] = "item"
    quantity: int = Field(
        default=1, ge=1, le=10000, description="Minutes for hourly lines"
    )
    unit_price: Decimal = Field(ge=0, le=99999999, decimal_places=2)


class QuoteDraft(BaseModel):
    lines: list[QuoteLine] = Field(min_length=1, max_length=50)
    price_scope: Literal["labour", "whole_job"]
    included_scope: str = Field(min_length=1, max_length=3000)
    exclusions: str = Field(default="", max_length=3000)
    visit_fee_included: bool | None = None


class Proposal(QuoteDraft, Action):
    purpose: Literal["initial", "adjustment", "final"]


class Completion(Action):
    work_summary: str = Field(min_length=1, max_length=3000)
    final_quote: QuoteDraft | None = None
    accepted_revision: int | None = None


def line_total(line):
    amount = line.unit_price * line.quantity
    return money(amount / 60 if line.unit == "hour" else amount)


def create_quote(db, booking, draft, purpose, actor, accepted=False):
    close_proposal(db, booking, "superseded")
    revision = (
        db.scalar(
            select(func.max(BookingQuote.revision)).where(
                BookingQuote.booking_id == booking.id
            )
        )
        or 0
    ) + 1
    lines = list(draft.lines)
    fee = booking.terms.get("visit_fee")
    if fee and purpose == "initial":
        if draft.visit_fee_included is None:
            raise HTTPException(
                422, "Specify whether the disclosed assessment fee is included"
            )
        if not draft.visit_fee_included:
            lines.append(
                QuoteLine(
                    description="Disclosed assessment fee", unit="fee", unit_price=fee
                )
            )
    total = sum((line_total(line) for line in lines), Decimal("0.00"))
    if total >= Decimal("10000000000000000"):
        raise HTTPException(422, "Quote total exceeds the supported amount")
    quote = BookingQuote(
        booking_id=booking.id,
        revision=revision,
        purpose=purpose,
        total=total,
        status="accepted" if accepted else "proposed",
        proposer_id=actor,
        terms={
            **draft.model_dump(mode="json", exclude={"lines", "action_key", "purpose"}),
            "currency": "INR",
            "amount_kind": "fixed" if purpose == "final" else "estimate",
        },
        created_at=now(),
        approved_at=now() if accepted else None,
        endorsed_at=None if accepted else now(),
    )
    db.add(quote)
    db.flush()
    db.add_all(
        BookingQuoteLine(quote_id=quote.id, **line.model_dump(), total=line_total(line))
        for line in lines
    )
    if accepted:
        booking.accepted_revision = revision
    else:
        booking.proposed_revision = revision
    return quote


def create_booking(db, customer_id, data, secret, timeout):
    saved, digest = replay(
        db, customer_id, data.action_key, "submit", data.model_dump(mode="json")
    )
    if saved:
        return replay_data(db, saved, customer_id)
    option = db.get(PriceOption, data.option_id)
    if not option:
        raise HTTPException(404, "Pricing option not found")
    listing = db.get(Listing, option.listing_id)
    professional_lock(db, listing.owner_id)
    db.refresh(option)
    db.refresh(listing)
    criteria = Criteria.model_validate(data.model_dump())
    area = criteria.validate_search(db)
    if data.method != "manual":
        if "preference" not in data.model_fields_set:
            raise HTTPException(422, "Choose a ranking preference")
        ranked = search(db, criteria, secret, customer_id=customer_id)["priced_matches"]
        if not ranked or ranked[0]["id"] != option.id:
            conflict("offer_unavailable")
    if listing.owner_id == customer_id:
        raise HTTPException(422, "Choose another professional")
    available = (
        eligible(db, listing, criteria.service_ids, area.id)
        and listing.experience >= criteria.experience
        and covers(db, listing.id, data.starts_at, data.ends_at)
        and not occupied(db, listing.owner_id, data.starts_at, data.ends_at)
    )
    if not available:
        conflict("offer_unavailable")
    if not option.active:
        conflict("terms_changed")
    terms = offer(db, listing, option, criteria)
    if terms is None:
        conflict("offer_unavailable")
    if not terms["quote_reason"]:
        token = offer_token(secret, criteria, terms)
        if not data.offer_token or data.offer_token != token:
            conflict("terms_changed", offer={**terms, "offer_token": token})
    elif terms["quote_reason"] != "custom_quote":
        conflict("incomparable_budget")
    elif data.offer_token:
        conflict("terms_changed")
    booking = Booking(
        method=data.method,
        customer_id=customer_id,
        professional_id=listing.owner_id,
        listing_id=listing.id,
        option_id=option.id,
        area_id=area.id,
        visit_address=data.visit_address.strip(),
        starts_at=data.starts_at,
        ends_at=data.ends_at,
        created_at=now(),
        expires_at=min(data.starts_at, now() + timedelta(hours=timeout)),
        terms={
            **terms,
            "criteria": criteria.model_dump(mode="json"),
            "scope": terms["included_scope"],
            "service_ids": criteria.service_ids,
            "job_description": criteria.job_description,
            "location": {
                "city": area.city,
                "locality": area.locality,
                "timezone": area.timezone,
            },
        },
    )
    db.add(booking)
    db.flush()
    if terms["total"] is not None:
        draft = QuoteDraft.model_construct(
            lines=[
                QuoteLine(
                    description=option.title,
                    unit="hour" if option.kind == "hourly" else "item",
                    quantity=terms["quantity"],
                    unit_price=option.amount,
                )
            ],
            price_scope=option.price_scope,
            included_scope=option.included_scope,
            exclusions=option.exclusions,
            visit_fee_included=None,
        )
        quote = create_quote(db, booking, draft, "initial", customer_id, accepted=True)
        quote.terms = {**quote.terms, "amount_kind": terms["amount_kind"]}
    record_event(db, booking, "requested", customer_id)
    return save_action(db, customer_id, data.action_key, digest, booking)


def confirm(db, booking, quote, actor, budget_override=False):
    listing = db.get(Listing, booking.listing_id)
    starts, ends = utc(booking.starts_at), utc(booking.ends_at)
    if listing.status in {"pending", "changes_requested"}:
        conflict("listing_under_review")
    if not eligible(db, listing, booking.terms["service_ids"], booking.area_id):
        conflict("listing_unavailable")
    if not covers(db, listing.id, starts, ends) or occupied(
        db, booking.professional_id, starts, ends
    ):
        conflict("slot_taken")
    if utc(booking.expires_at) <= now():
        end_request(db, booking, "expired", "deadline_passed")
        db.commit()
        conflict("expired")
    db.add(
        BookingReservation(
            booking_id=booking.id,
            professional_id=booking.professional_id,
            starts_at=starts,
            ends_at=ends,
        )
    )
    try:
        db.flush()
    except IntegrityError as error:
        if (
            getattr(getattr(error.orig, "diag", None), "constraint_name", None)
            != "no_overlapping_reservations"
        ):
            raise
        db.rollback()
        conflict("slot_taken")
    booking.status, booking.confirmed_at = "confirmed", now()
    quote.status, quote.approved_at = "accepted", quote.approved_at or now()
    booking.accepted_revision, booking.proposed_revision = quote.revision, None
    record_event(
        db,
        booking,
        "confirmed",
        actor,
        revision=quote.revision,
        budget_override=budget_override,
    )
    for other in affected_requests(
        db,
        Booking.professional_id == booking.professional_id,
        Booking.id != booking.id,
        *overlaps(Booking, starts, ends),
    ):
        end_request(db, other, "cancelled", "slot_taken")


def budget_consent(db, booking, quote, acknowledged):
    criteria = Criteria.model_validate(booking.terms["criteria"])
    if criteria.budget is None:
        return False
    lines = list(
        db.scalars(
            select(BookingQuoteLine).where(BookingQuoteLine.quote_id == quote.id)
        )
    )
    rate = lines[0].unit_price if len(lines) == 1 and lines[0].unit == "hour" else None
    amount = comparable(criteria, quote.terms["price_scope"], rate, quote.total)
    changed = amount is None or amount > criteria.budget
    if changed and not acknowledged:
        raise HTTPException(
            422, "Explicitly approve the changed budget or pricing basis"
        )
    return changed


def record_direct_payment(db, booking, actor, action, revision):
    # Called under the booking lock. Only the server's approved quote sets the amount.
    if booking.status != "completed" or booking.final_status != "approved":
        conflict("final_amount_not_approved")
    if revision != booking.accepted_revision:
        conflict("stale_quote", revision=booking.accepted_revision)
    quote = get_quote(db, booking, revision)
    if not quote or quote.status != "accepted" or quote.total <= 0:
        conflict("invalid_booking_state")
    payment = db.get(DirectPayment, booking.id)
    if action == "report_payment":
        if payment:
            conflict("payment_already_reported")
        payment = DirectPayment(
            booking_id=booking.id,
            revision=revision,
            amount=quote.total,
            reported_at=now(),
        )
        db.add(payment)
        kind = "payment_reported"
    else:
        if not payment:
            conflict("payment_not_reported")
        if payment.confirmed_at:
            conflict("payment_already_confirmed")
        if payment.revision != revision or payment.amount != quote.total:
            conflict("stale_quote")
        payment.confirmed_at = now()
        kind = "receipt_confirmed"
    record_event(
        db, booking, kind, actor, revision=revision, amount=str(payment.amount)
    )


def act(db, actor, booking_id, action, data, revision=None):
    booking = db.get(Booking, booking_id)
    if not booking or actor not in {booking.customer_id, booking.professional_id}:
        raise HTTPException(404, "Booking not found")
    customer = actor == booking.customer_id
    if action != "cancel" and customer != (
        action in {"approve", "reject", "report_payment"}
    ):
        raise HTTPException(403, "This booking action belongs to the other party")
    payload = [booking_id, revision, data.model_dump(mode="json")]
    saved, digest = replay(db, actor, data.action_key, action, payload)
    if saved:
        return replay_data(db, saved, actor)
    professional_lock(db, booking.professional_id)
    db.refresh(booking, with_for_update=True)
    if booking.status in UNCONFIRMED and utc(booking.expires_at) <= now():
        end_request(db, booking, "expired", "deadline_passed")
        return save_action(db, actor, data.action_key, digest, booking)
    if (
        action == "accept"
        and booking.status == "requested"
        and booking.accepted_revision
    ):
        quote = get_quote(db, booking, booking.accepted_revision)
        quote.endorsed_at = now()
        confirm(db, booking, quote, actor)
    elif action in {"report_payment", "confirm_receipt"}:
        record_direct_payment(db, booking, actor, action, revision)
    elif action == "quote":
        states = {
            "initial": UNCONFIRMED,
            "adjustment": ("confirmed",),
            "final": ("completed",),
        }
        if booking.status not in states[data.purpose] or (
            data.purpose == "final" and booking.final_status == "approved"
        ):
            conflict("invalid_booking_state")
        quote = create_quote(db, booking, data, data.purpose, actor)
        if data.purpose == "initial":
            booking.status = "awaiting_customer_approval"
        elif data.purpose == "final":
            booking.final_status = "awaiting_approval"
        record_event(db, booking, "quote_proposed", actor, revision=quote.revision)
    elif action in {"approve", "reject"}:
        if revision != booking.proposed_revision:
            conflict(
                booking.reason or "stale_quote", revision=booking.proposed_revision
            )
        quote = get_quote(db, booking, revision)
        states = {
            "initial": "awaiting_customer_approval",
            "adjustment": "confirmed",
            "final": "completed",
        }
        if states[quote.purpose] != booking.status or quote.status != "proposed":
            conflict("invalid_booking_state")
        if action == "approve":
            changed = budget_consent(db, booking, quote, data.acknowledge_budget_change)
            if quote.purpose == "initial":
                confirm(db, booking, quote, actor, changed)
            else:
                quote.status, quote.approved_at = "accepted", now()
                booking.accepted_revision, booking.proposed_revision = revision, None
                if quote.purpose == "final":
                    booking.final_status = "approved"
                record_event(
                    db,
                    booking,
                    "quote_approved",
                    actor,
                    revision=revision,
                    budget_override=changed,
                )
        elif quote.purpose == "initial":
            end_request(db, booking, "cancelled", "quote_declined", actor)
        else:
            close_proposal(db, booking, "rejected")
            if quote.purpose == "final":
                booking.final_status = "rejected"
            record_event(db, booking, "quote_rejected", actor, revision=revision)
    elif action == "decline" and booking.status in UNCONFIRMED:
        end_request(
            db, booking, "declined", data.reason or "professional_declined", actor
        )
    elif (
        action == "cancel"
        and booking.status in (*UNCONFIRMED, "confirmed")
        and now() < utc(booking.starts_at)
    ):
        reservation = db.get(BookingReservation, booking.id)
        if reservation:
            reservation.released_at = now()
        end_request(
            db, booking, "cancelled", data.reason or "cancelled_by_party", actor
        )
    elif (
        action == "complete"
        and booking.status == "confirmed"
        and now() >= utc(booking.starts_at)
    ):
        if data.accepted_revision != booking.accepted_revision:
            conflict("stale_quote", revision=booking.accepted_revision)
        close_proposal(db, booking, "superseded")
        booking.status, booking.completed_at = "completed", now()
        booking.work_summary = data.work_summary
        if data.final_quote is None:
            booking.final_status = "approved"
        else:
            accepted = get_quote(db, booking, booking.accepted_revision)
            proposal = create_quote(db, booking, data.final_quote, "final", actor)
            comparable_fields = ("price_scope", "included_scope", "exclusions")
            if proposal.total == accepted.total and all(
                proposal.terms.get(field) == accepted.terms.get(field)
                for field in comparable_fields
            ):
                proposal.status, proposal.approved_at = "accepted", accepted.approved_at
                booking.accepted_revision, booking.proposed_revision = (
                    proposal.revision,
                    None,
                )
                booking.final_status = "approved"
            else:
                booking.final_status = "awaiting_approval"
        record_event(db, booking, "completed", actor)
    else:
        conflict(booking.reason or "invalid_booking_state")
    return save_action(db, actor, data.action_key, digest, booking, revision=revision)


def booking_data(db, booking, actor, history=False):
    result = {
        "method": booking.method,
        "id": booking.id,
        "status": booking.status,
        "reason": booking.reason,
        "starts_at": utc(booking.starts_at),
        "ends_at": utc(booking.ends_at),
        "expires_at": utc(booking.expires_at),
        "terms": booking.terms,
        "visit_address": booking.visit_address
        if actor == booking.customer_id
        or (actor == booking.professional_id and booking.status == "confirmed")
        else None,
        "customer": db.get(User, booking.customer_id).name,
        "view_as": "customer" if actor == booking.customer_id else "professional",
        "listing_status": db.get(Listing, booking.listing_id).status,
        "accepted_revision": booking.accepted_revision,
        "proposed_revision": booking.proposed_revision,
        "final_status": booking.final_status,
        "work_summary": booking.work_summary,
    }
    result["direct_payment"] = None
    if booking.status == "completed" and booking.final_status == "approved":
        payment = db.get(DirectPayment, booking.id)
        if payment:
            result["direct_payment"] = {
                "status": "confirmed"
                if payment.confirmed_at
                else "pending_confirmation",
                "revision": payment.revision,
                "amount": str(payment.amount),
                "reported_at": utc(payment.reported_at),
                "confirmed_at": utc(payment.confirmed_at)
                if payment.confirmed_at
                else None,
            }
    result["quotes"] = [
        {
            "revision": quote.revision,
            "purpose": quote.purpose,
            "status": quote.status,
            "total": str(quote.total),
            "terms": quote.terms,
            "lines": [
                {
                    "description": line.description,
                    "quantity": line.quantity,
                    "unit": line.unit,
                    "unit_price": str(line.unit_price),
                    "total": str(line.total),
                }
                for line in db.scalars(
                    select(BookingQuoteLine)
                    .where(BookingQuoteLine.quote_id == quote.id)
                    .order_by(BookingQuoteLine.id)
                )
            ],
        }
        for quote in db.scalars(
            select(BookingQuote)
            .where(BookingQuote.booking_id == booking.id)
            .order_by(BookingQuote.revision)
        )
    ]
    if history:
        result["history"] = [
            {
                "kind": event.kind,
                "detail": event.detail,
                "created_at": utc(event.created_at),
            }
            for event in db.scalars(
                select(BookingEvent)
                .where(BookingEvent.booking_id == booking.id)
                .order_by(BookingEvent.id)
            )
        ]
    return result
