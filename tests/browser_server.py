"""Disposable browser test server with the repository's fictional demo fixtures."""

from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from locallink import main
from locallink.booking_models import (
    Booking,
    ListingServiceArea,
    PriceOption,
    ServiceArea,
)
from locallink.bookings import QuoteDraft, QuoteLine, create_quote
from locallink.config import Settings
from locallink.db import Base
from locallink.demo import DEMO_IDENTITIES, seed_public_demo
from locallink.manage import seed
from locallink.matching import now
from locallink.models import Listing, User


def completed_lesson(db, tutor, area):
    end = now() - timedelta(days=1)
    booking = Booking(
        customer_id=db.scalar(
            select(User.id).where(User.email == "customer@locallink.example")
        ),
        professional_id=tutor.owner_id,
        listing_id=tutor.id,
        option_id=db.scalar(
            select(PriceOption.id).where(PriceOption.listing_id == tutor.id)
        ),
        area_id=area.id,
        starts_at=end - timedelta(hours=1),
        ends_at=end,
        created_at=end - timedelta(days=1),
        expires_at=end - timedelta(hours=1),
        completed_at=end,
        status="completed",
        final_status="approved",
        terms={
            "listing_title": tutor.title,
            "location": {"locality": area.locality},
            "criteria": {},
            "professional": DEMO_IDENTITIES["professional"],
            "job_description": "Fictional completed lesson",
        },
    )
    db.add(booking)
    db.flush()
    draft = QuoteDraft(
        lines=[QuoteLine(description="Lesson", unit_price=480)],
        price_scope="whole_job",
        included_scope="Lesson",
    )
    create_quote(db, booking, draft, "final", tutor.owner_id, accepted=True)
    db.commit()


if __name__ == "__main__":
    with TemporaryDirectory() as directory:
        url = "sqlite:///" + str(Path(directory) / "browser.db")
        engine = create_engine(url)
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            seed(db)
            area = ServiceArea(locality="Hanamkonda")
            db.add(area)
            db.commit()
            seed_public_demo(
                db, {role: "fictional-browser-" + role for role in DEMO_IDENTITIES}
            )
            tutor = db.scalars(
                select(Listing).where(Listing.status == "approved")
            ).one()
            tutor.base_area_id = area.id
            db.add(ListingServiceArea(listing_id=tutor.id, area_id=area.id))
            db.commit()
            completed_lesson(db, tutor, area)
        main.make_engine = lambda _: engine
        app = main.create_app(
            Settings(
                _env_file=None,
                database_url=url,
                secure_cookies=False,
                run_booking_expiry=False,
            )
        )
        uvicorn.run(app, host="127.0.0.1", port=8130, log_level="warning")
