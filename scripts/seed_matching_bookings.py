"""Local-only fixtures. Run from the checkout with python -m scripts.seed_matching_bookings."""

import csv
import secrets
from datetime import datetime, time, timedelta
from pathlib import Path
from unittest.mock import patch

from sqlalchemy import select
from sqlalchemy.orm import Session

from locallink.booking_api import IST
from locallink.booking_models import (
    AvailabilityWindow,
    AvailabilityWindowListing,
    Booking,
    ServiceArea,
)
from locallink.bookings import (
    Action,
    Completion,
    Reason,
    Submission,
    act,
    create_booking,
)
from locallink.config import Settings
from locallink.db import make_engine
from locallink.matching import Criteria, now, search, utc
from locallink.models import Listing, User
from locallink.security import hash_password, password_matches


def seed(db):
    root = Path(".local")
    path = root / "matching-customers.csv"
    today = now().astimezone(IST).date()
    if not path.exists():
        with path.open("x", newline="") as f:
            w = csv.writer(f)
            w.writerow(["Name", "Email", "Password"])
            for i in range(1, 4):
                w.writerow(
                    [
                        f"Demo Customer {i}",
                        f"matching-{i}@locallink.example",
                        "Ll9-" + secrets.token_urlsafe(15),
                    ]
                )
    with path.open() as f:
        customers = list(csv.DictReader(f))
    ids = []
    for i, row in enumerate(customers, 1):
        email = f"matching-{i}@locallink.example"
        if row["Email"] != email:
            raise ValueError("Unexpected email")
        u = db.scalar(select(User).where(User.email == email))
        if not u:
            u = User(
                email=email,
                name=row["Name"],
                password_hash=hash_password(row["Password"]),
                roles=["customer"],
            )
            db.add(u)
            db.flush()
        if u.roles != ["customer"] or not password_matches(
            row["Password"], u.password_hash
        ):
            raise ValueError("Account collision")
        ids.append(u.id)
    db.commit()
    sat = today + timedelta(days=(5 - today.weekday()) % 7 or 7)
    secret = secrets.token_hex(32)
    with (root / "matching-logins.csv").open() as f:
        roster = {r["ID"]: r for r in csv.DictReader(f)}
    if len(roster) != 40:
        raise ValueError("Missing roster")
    for i, (code, day, start, end, status, place) in enumerate(
        [
            ("P01", sat, 10, 11, "confirmed", "Hanamkonda"),
            ("F04", sat, 9, 16, "confirmed", "Warangal"),
            ("P03", sat + timedelta(days=1), 11, 12, "requested", "Hanamkonda"),
            ("P02", sat + timedelta(days=1), 11, 12, "cancelled", "Hanamkonda"),
            ("P04", sat + timedelta(days=1), 11, 12, "declined", "Hanamkonda"),
            ("T03", today - timedelta(days=1), 14, 15, "completed", "Hanamkonda"),
        ]
    ):
        row = roster[code]
        pro = db.scalar(select(User).where(User.email == row["Email"]))
        if not password_matches(row["Password"], pro.password_hash):
            raise ValueError("Professional mismatch")
        customer = ids[i % 3]
        title = row["Primary service"] + " - " + row["Name"]
        listing = db.scalars(
            select(Listing).where(Listing.owner_id == pro.id, Listing.title == title)
        ).one()
        marker = "Fictional demo " + code + " · " + row["Primary service"]
        existing = next(
            (
                b
                for b in db.scalars(
                    select(Booking).where(
                        Booking.customer_id == customer,
                        Booking.listing_id == listing.id,
                    )
                )
                if b.terms["job_description"] == marker
            ),
            None,
        )
        if existing:
            print(code, existing.id, existing.status)
            continue
        left, right = [utc(datetime.combine(day, time(h), IST)) for h in (start, end)]
        historical = status == "completed"
        if historical:
            w = AvailabilityWindow(
                professional_id=pro.id, starts_at=left, ends_at=right
            )
            db.add(w)
            db.flush()
            db.add(AvailabilityWindowListing(window_id=w.id, listing_id=listing.id))
        clock = left - timedelta(hours=1) if historical else now()
        with (
            patch("locallink.bookings.now", return_value=clock),
            patch("locallink.matching.now", return_value=clock),
        ):
            criteria = Criteria(
                area_id=db.scalar(
                    select(ServiceArea.id).where(ServiceArea.locality == place)
                ),
                service_ids=listing.service_ids,
                starts_at=left,
                ends_at=right,
                job_description=marker,
            )
            offer = next(
                x
                for x in search(db, criteria, secret)["priced_matches"]
                if x["listing_id"] == listing.id
            )
            key = "matching-demo-" + code
            result = create_booking(
                db,
                customer,
                Submission(
                    **criteria.model_dump(),
                    option_id=offer["id"],
                    offer_token=offer["offer_token"],
                    action_key=key,
                ),
                secret,
                24,
            )
            bid = result["id"]
            if status in ("confirmed", "completed"):
                act(db, pro.id, bid, "accept", Action(action_key=key + "-accept"))
            elif status in ("cancelled", "declined"):
                act(
                    db,
                    customer if status == "cancelled" else pro.id,
                    bid,
                    "cancel" if status == "cancelled" else "decline",
                    Reason(
                        action_key=key + "-close", reason="Fictional schedule change"
                    ),
                )
        if historical:
            act(
                db,
                pro.id,
                bid,
                "complete",
                Completion(
                    action_key=key + "-done",
                    accepted_revision=1,
                    work_summary="Fictional maths lesson",
                ),
            )
        print(code, bid, db.get(Booking, bid).status)


if __name__ == "__main__":
    with (
        make_engine(Settings().database_url).begin() as connection,
        Session(connection, join_transaction_mode="create_savepoint") as db,
    ):
        seed(db)
