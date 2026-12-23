from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from locallink.db import Base


class ServiceArea(Base):
    __tablename__ = "service_areas"
    __table_args__ = (UniqueConstraint("city", "locality"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    city: Mapped[str] = mapped_column(String(100), default="Warangal")
    locality: Mapped[str] = mapped_column(String(120))
    timezone: Mapped[str] = mapped_column(String(40), default="Asia/Kolkata")
    active: Mapped[bool] = mapped_column(default=True)


class ListingServiceArea(Base):
    __tablename__ = "listing_service_areas"

    listing_id: Mapped[int] = mapped_column(ForeignKey("listings.id"), primary_key=True)
    area_id: Mapped[int] = mapped_column(
        ForeignKey("service_areas.id"), primary_key=True, index=True
    )


class PriceOption(Base):
    __tablename__ = "price_options"
    __table_args__ = (
        CheckConstraint(
            "(kind IN ('hourly', 'fixed') AND amount IS NOT NULL AND amount > 0) OR "
            "(kind = 'quote_required' AND amount IS NULL)",
            name="valid_price_option",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("listings.id"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    kind: Mapped[str] = mapped_column(String(20))
    service_ids: Mapped[list] = mapped_column(JSON)
    amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    visit_fee: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    price_scope: Mapped[str] = mapped_column(String(20))
    included_scope: Mapped[str] = mapped_column(Text, default="")
    exclusions: Mapped[str] = mapped_column(Text, default="")
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class AvailabilityWindow(Base):
    __tablename__ = "availability_windows"
    __table_args__ = (
        CheckConstraint("starts_at < ends_at", name="valid_opening_interval"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    professional_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    active: Mapped[bool] = mapped_column(default=True)


class AvailabilityWindowListing(Base):
    __tablename__ = "availability_window_listings"

    window_id: Mapped[int] = mapped_column(
        ForeignKey("availability_windows.id"), primary_key=True
    )
    listing_id: Mapped[int] = mapped_column(
        ForeignKey("listings.id"), primary_key=True, index=True
    )


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint("starts_at < ends_at", name="valid_booking_interval"),
        Index("ix_booking_professional_status", "professional_id", "status"),
        Index("ix_booking_status_expiry", "status", "expires_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    professional_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    listing_id: Mapped[int] = mapped_column(ForeignKey("listings.id"), index=True)
    area_id: Mapped[int] = mapped_column(ForeignKey("service_areas.id"), index=True)
    visit_address: Mapped[str | None] = mapped_column(String(300))
    option_id: Mapped[int] = mapped_column(ForeignKey("price_options.id"))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(32), default="requested")
    method: Mapped[str] = mapped_column(String(16), default="manual")
    reason: Mapped[str | None] = mapped_column(String(200))
    terms: Mapped[dict] = mapped_column(JSON)
    accepted_revision: Mapped[int | None]
    proposed_revision: Mapped[int | None]
    final_status: Mapped[str | None]
    work_summary: Mapped[str | None] = mapped_column(Text)


class DirectPayment(Base):
    __tablename__ = "direct_payments"
    __table_args__ = (
        ForeignKeyConstraint(
            ["booking_id", "revision"],
            ["booking_quotes.booking_id", "booking_quotes.revision"],
        ),
        CheckConstraint("amount > 0", name="positive_direct_payment"),
    )

    booking_id: Mapped[int] = mapped_column(primary_key=True)
    revision: Mapped[int]
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2))
    reported_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class BookingReview(Base):
    __tablename__ = "booking_reviews"
    __table_args__ = (
        CheckConstraint("rating BETWEEN 1 AND 5", name="valid_booking_review_rating"),
    )

    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id"), primary_key=True)
    rating: Mapped[int]
    comment: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class BookingQuote(Base):
    __tablename__ = "booking_quotes"
    __table_args__ = (UniqueConstraint("booking_id", "revision"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id"))
    revision: Mapped[int]
    purpose: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16))
    proposer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    total: Mapped[Decimal] = mapped_column(Numeric(18, 2))
    terms: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    endorsed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class BookingQuoteLine(Base):
    __tablename__ = "booking_quote_lines"

    id: Mapped[int] = mapped_column(primary_key=True)
    quote_id: Mapped[int] = mapped_column(ForeignKey("booking_quotes.id"), index=True)
    description: Mapped[str] = mapped_column(String(300))
    unit: Mapped[str] = mapped_column(String(16))
    quantity: Mapped[int]
    unit_price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    total: Mapped[Decimal] = mapped_column(Numeric(18, 2))


class BookingReservation(Base):
    __tablename__ = "booking_reservations"
    __table_args__ = (
        CheckConstraint("starts_at < ends_at", name="valid_reservation_interval"),
    )

    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id"), primary_key=True)
    professional_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    released_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class BookingEvent(Base):
    __tablename__ = "booking_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id"), index=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    kind: Mapped[str] = mapped_column(String(40))
    detail: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (UniqueConstraint("recipient_id", "event_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    recipient_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("booking_events.id"))
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class IdempotencyRecord(Base):
    __tablename__ = "booking_actions"

    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    action_key: Mapped[str] = mapped_column(String(100), primary_key=True)
    fingerprint: Mapped[str] = mapped_column(String(64))
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id"))
    result: Mapped[dict] = mapped_column(JSON)
