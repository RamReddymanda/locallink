from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from locallink.booking_models import Booking, BookingReview
from locallink.matching import now, utc


class ReviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    rating: int = Field(strict=True, ge=1, le=5)
    comment: str = Field(min_length=1, max_length=3000)


def review_data(review):
    return {
        "rating": review.rating,
        "comment": review.comment,
        "created_at": utc(review.created_at),
        "updated_at": utc(review.updated_at) if review.updated_at else None,
    }


def save_review(db, booking_id, customer_id, data, *, edit=False):
    booking = db.get(Booking, booking_id)
    if booking is None or booking.customer_id != customer_id:
        raise HTTPException(404, "Booking not found")
    if booking.status != "completed":
        raise HTTPException(409, "Reviews open after the job is marked complete")

    review = db.get(BookingReview, booking_id, with_for_update=edit)
    if edit:
        if review is None:
            raise HTTPException(404, "Review not found")
        if (review.rating, review.comment) != (data.rating, data.comment):
            review.rating = data.rating
            review.comment = data.comment
            review.updated_at = now()
            db.commit()
        return review_data(review)

    if review is not None:
        raise HTTPException(409, "This booking already has a review")
    review = BookingReview(
        booking_id=booking_id,
        rating=data.rating,
        comment=data.comment,
        created_at=now(),
    )
    db.add(review)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        if db.get(BookingReview, booking_id) is not None:
            raise HTTPException(409, "This booking already has a review") from error
        raise
    return review_data(review)


EMPTY_RATING = {"average": None, "count": 0}


def rating_summaries(db, listing_ids):
    if not listing_ids:
        return {}
    rows = db.execute(
        select(Booking.listing_id, func.avg(BookingReview.rating), func.count())
        .join(BookingReview, BookingReview.booking_id == Booking.id)
        .where(Booking.listing_id.in_(listing_ids))
        .group_by(Booking.listing_id)
    )
    return {
        listing_id: {"average": float(average), "count": count}
        for listing_id, average, count in rows
    }


def listing_reviews(db, listing_ids):
    rows = db.execute(
        select(Booking.listing_id, BookingReview)
        .join(BookingReview, BookingReview.booking_id == Booking.id)
        .where(Booking.listing_id.in_(listing_ids))
        .order_by(BookingReview.created_at.desc(), BookingReview.booking_id.desc())
    )
    reviews = {listing_id: [] for listing_id in listing_ids}
    for listing_id, review in rows:
        reviews[listing_id].append(review_data(review))
    return reviews
