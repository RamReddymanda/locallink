from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from locallink.booking_models import (
    AvailabilityWindow,
    AvailabilityWindowListing,
    ListingServiceArea,
    PriceOption,
    ServiceArea,
)
from locallink.matching import Criteria, now, search
from locallink.models import Listing, Service, User


# Durations are in minutes from the requested appointment start.
@pytest.mark.parametrize(
    "duration, cap, unit, experience, rows, cheapest, experienced",
    [
        (
            180,
            500,
            "hour",
            0,
            [
                ("Shakti", 0, 150, 450, 5),
                ("Ram", 0, 180, 600, 4),
                ("Abhi", 0, 180, 480, 2),
            ],
            "Abhi",
            "Abhi",
        ),
        (
            120,
            600,
            "hour",
            0,
            [
                ("Shakti", 0, 150, 450, 2),
                ("Ram", 0, 240, 600, 5),
                ("Abhi", 0, 300, 400, 3),
                ("Sahithi", 0, 180, 500, 5),
            ],
            "Abhi",
            "Sahithi",
        ),
        (
            180,
            600,
            "hour",
            3,
            [
                ("Shakti", 0, 150, 450, 2),
                ("Ram", 0, 240, 600, 5),
                ("Abhi", 0, 300, 400, 3),
                ("Sahithi", 0, 180, 500, 5),
            ],
            "Abhi",
            "Sahithi",
        ),
        (
            60,
            700,
            "total",
            0,
            [
                ("Kiran", 0, 60, 650, 6),
                ("Dev", 0, 60, 550, 3),
                ("Manoj", 30, 90, 600, 8),
            ],
            "Dev",
            "Kiran",
        ),
        (
            60,
            600,
            "total",
            0,
            [
                ("Farhan", 0, 60, 500, 3),
                ("Suresh", 0, 60, 650, 4),
                ("Ravi", 0, 30, 400, 4),
            ],
            "Farhan",
            "Farhan",
        ),
        (
            60,
            800,
            "total",
            3,
            [
                ("Nisha", 0, 60, 700, 4),
                ("Priya", 0, 60, 650, 2),
                ("Anu", 0, 60, 600, 5),
            ],
            "Nisha",
            "Nisha",
        ),
    ],
    ids=["AC-01", "AC-02-two-hours", "AC-02-three-hours", "AC-03", "AC-04", "AC-05"],
)
def test_acceptance_matching_fixtures(
    app, duration, cap, unit, experience, rows, cheapest, experienced
):
    application, _ = app
    with Session(application.state.engine) as db:
        area = ServiceArea(locality="Hanamkonda")
        other = ServiceArea(locality="Kazipet")
        service = db.scalar(select(Service).order_by(Service.id))
        db.add_all([area, other])
        db.flush()
        start = (now() + timedelta(days=1)).replace(second=0, microsecond=0)
        for name, offset, end, rate, years in rows:
            user = User(
                name=name,
                email=f"{uuid4().hex}@example.test",
                password_hash="fixture",
                roles=["professional"],
            )
            db.add(user)
            db.flush()
            listing = Listing(
                owner_id=user.id,
                category_id=service.category_id,
                title=name,
                base_area_id=area.id
                if name in ("Kiran", "Manoj")
                else other.id
                if name == "Dev"
                else None,
                description="Fictional demo work",
                experience=years,
                area="Warangal",
                service_ids=[service.id],
                custom_services=[],
                status="approved",
                details="",
            )
            opening = AvailabilityWindow(
                professional_id=user.id,
                starts_at=start + timedelta(minutes=offset),
                ends_at=start + timedelta(minutes=end),
            )
            db.add_all([listing, opening])
            db.flush()
            db.add_all(
                [
                    ListingServiceArea(
                        listing_id=listing.id,
                        area_id=other.id if name == "Anu" else area.id,
                    ),
                    AvailabilityWindowListing(
                        listing_id=listing.id, window_id=opening.id
                    ),
                    PriceOption(
                        listing_id=listing.id,
                        title="Work",
                        kind="hourly" if unit == "hour" else "fixed",
                        amount=rate,
                        service_ids=[service.id],
                        price_scope="labour",
                        included_scope="Labour",
                        exclusions="Parts",
                    ),
                ]
            )
        criteria = Criteria(
            area_id=area.id,
            service_ids=[service.id],
            starts_at=start,
            ends_at=start + timedelta(minutes=duration),
            budget=cap,
            budget_unit=unit,
            budget_scope="labour",
            experience=experience,
            job_description="Fictional acceptance scenario",
        )
        prices = search(db, criteria, "fixture")["priced_matches"]
        assert prices[0]["professional"] == cheapest
        assert prices[0]["exclusions"] == "Parts"
        experienced_results = search(
            db, criteria.model_copy(update={"preference": "experience"}), "fixture"
        )
        assert experienced_results["priced_matches"][0]["professional"] == experienced
        if cheapest == "Dev":
            db.add(
                ListingServiceArea(listing_id=prices[0]["listing_id"], area_id=other.id)
            )
            db.flush()
            near = search(
                db, criteria.model_copy(update={"preference": "nearest"}), "fixture"
            )["priced_matches"]
            assert [r["professional"] for r in near] == ["Kiran", "Dev"]
            assert near[0]["distance_km"] == 0 and 5 < near[1]["distance_km"] < 8
        if cap == 600 and unit == "hour":
            assert "Ram" in {row["professional"] for row in prices}
        if cap == 500:
            too_low = criteria.model_copy(update={"budget": 100})
            # The partial slot and over-budget rates have different causes.
            assert search(db, too_low, "fixture", explain=True)["reason"] == "none"
            short = too_low.model_copy(update={"ends_at": start + timedelta(hours=1)})
            assert search(db, short, "fixture", explain=True)["reason"] == "price"
            assert [(row["professional"], row["total"]) for row in prices] == [
                ("Abhi", "1440.00")
            ]
