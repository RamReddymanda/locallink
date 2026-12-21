"""Seed the fictional matching roster from a local checkout."""

import csv
import hmac
import json
import secrets
from datetime import datetime, time, timedelta
from pathlib import Path

from sqlalchemy import select

from locallink.api import ListingInput
from locallink.booking_api import IST
from locallink.booking_catalog import PriceInput, catalog_lock, listing_terms
from locallink.booking_models import (
    AvailabilityWindow,
    AvailabilityWindowListing,
    ListingServiceArea,
    ServiceArea,
)
from locallink.matching import now, utc
from locallink.models import Listing, Service, User
from locallink.security import hash_password, password_matches

WORK = {
    "Tutoring": "School maths lesson",
    "Plumbing": "Repair one leaking tap",
    "Electrical repairs": "Replace one switch",
    "Computer repair": "Software troubleshooting",
    "Furniture assembly": "Assemble one desk",
}


def credentials(path, rows, secret=None):
    """Hosted fixtures use distinct reproducible passwords without writing files."""
    if secret:
        for row in rows:
            row["Password"] = hmac.digest(
                secret.encode(), ("matching-v1:" + row["Email"]).encode(), "sha256"
            ).hex()
        return rows
    path.parent.mkdir(exist_ok=True)
    if not path.exists():
        with path.open("x", newline="", encoding="utf8") as file:
            writer = csv.DictWriter(file, fieldnames=[*rows[0], "Password"])
            writer.writeheader()
            for row in rows:
                writer.writerow({**row, "Password": "Ll9-" + secrets.token_urlsafe(15)})
    with path.open(encoding="utf8") as file:
        saved = list(csv.DictReader(file))
    if len(saved) != len(rows) or any(
        original["Email"] != stored["Email"] for original, stored in zip(rows, saved)
    ):
        raise ValueError("Unexpected demo credential file")
    return saved


def populate(db, *, directory=None, today=None, secret=None):
    root = Path(__file__).resolve().parents[1]
    data = json.loads((root / "docs/matching-demo.json").read_text(encoding="utf8"))
    path = (directory or root / ".local") / "matching-logins.csv"
    catalog_lock(db, exclusive=True)
    rows = credentials(
        path,
        [
            {
                "ID": code,
                "Name": name,
                "Primary service": skill,
                "Email": f"demo-{code.lower()}@locallink.example",
            }
            for code, name, skill, *_ in data["profiles"]
        ],
        secret,
    )
    roster = {row["ID"]: row for row in rows}
    areas = {}
    for key, locality in {**data["areas"], "DN": "Demo North (fictional)"}.items():
        area = db.scalar(
            select(ServiceArea).where(
                ServiceArea.city == "Warangal", ServiceArea.locality == locality
            )
        )
        if not area:
            area = ServiceArea(locality=locality)
            db.add(area)
            db.flush()
        areas[key] = area.id
    services = {s.name: s for s in db.scalars(select(Service).where(Service.active))}
    today = today or now().astimezone(IST).date()
    created = windows = skills = 0
    for code, name, skill, years, amount, kind, scope, a, b, shift in data["profiles"]:
        entry = roster[code]
        email = f"demo-{code.lower()}@locallink.example"
        if entry["Email"] != email:
            raise ValueError("Unexpected demo email")
        user = db.scalar(select(User).where(User.email == email))
        existing = user is not None
        if existing:
            if (
                user.name != name
                or user.roles != ["professional"]
                or not password_matches(entry["Password"], user.password_hash)
            ):
                raise ValueError(
                    f"Existing account differs for {code}. No accounts changed."
                )
        else:
            user = User(
                name=name,
                email=email,
                password_hash=hash_password(entry["Password"]),
                roles=["professional"],
            )
            db.add(user)
            db.flush()
            created += 1
        user.email_status = "provisioned"
        places = [areas[a], areas[b]]
        if a == "HN":
            places.append(areas["DN"])
        ids = []
        extra = [row[1:] for row in data["additional_listings"] if row[0] == code]
        for title, experience, price, unit, basis in [
            (skill, years, amount, kind, scope),
            *extra,
        ]:
            if existing:
                listing = db.scalars(
                    select(Listing).where(
                        Listing.owner_id == user.id,
                        Listing.title == f"{title} - {name}",
                    )
                ).one_or_none()
                if listing and listing.status == "approved" and listing.active:
                    if listing.base_area_id is None and db.get(
                        ListingServiceArea, (listing.id, places[0])
                    ):
                        listing.base_area_id = places[0]
                    ids.append(listing.id)
                continue
            service = services[title]
            work = WORK[title]
            draft = ListingInput(
                category_id=service.category_id,
                title=f"{title} - {name}",
                description=f"{work}. Fictional Local Link demo professional.",
                experience=experience,
                area="Warangal",
                service_ids=[service.id],
                base_area_id=places[0],
                service_area_ids=places,
                price_options=[
                    PriceInput(
                        title=work,
                        kind=unit,
                        amount=price,
                        price_scope=basis,
                        included_scope=work,
                        exclusions="Parts and materials" if basis == "labour" else "",
                    )
                ],
            )
            listing = Listing(
                owner_id=user.id,
                status="approved",
                **draft.model_dump(exclude={"price_options", "service_area_ids"}),
            )
            db.add(listing)
            db.flush()
            listing_terms(db, listing, draft)
            ids.append(listing.id)
            skills += 1
        if not ids:
            continue
        # Include disabled windows so a refresh never undoes a manual closure.
        occupied = [
            (utc(left), utc(right))
            for left, right in db.execute(
                select(AvailabilityWindow.starts_at, AvailabilityWindow.ends_at).where(
                    AvailabilityWindow.professional_id == user.id,
                    AvailabilityWindow.ends_at
                    > utc(datetime.combine(today, time.min, IST)),
                )
            )
        ]
        for offset in range(1, 31):
            day = today + timedelta(days=offset)
            if shift == "weekend" and day.weekday() < 5:
                continue
            for block in data["shifts"][shift]:
                start, end = [
                    utc(datetime.combine(day, time.fromisoformat(value), IST))
                    for value in block.split("-")
                ]
                if any(left < end and start < right for left, right in occupied):
                    continue
                opening = AvailabilityWindow(
                    professional_id=user.id, starts_at=start, ends_at=end
                )
                db.add(opening)
                db.flush()
                db.add_all(
                    AvailabilityWindowListing(window_id=opening.id, listing_id=i)
                    for i in ids
                )
                windows += 1
    db.commit()
    print(f"Added {created} professionals, {skills} listings, {windows} openings")
    return roster
