"""Seed the fictional matching roster from a local checkout."""

import csv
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


def populate(db):
    root = Path(__file__).resolve().parents[1]
    data = json.loads((root / "docs/matching-demo.json").read_text())
    path = root / ".local/matching-logins.csv"
    path.parent.mkdir(exist_ok=True)
    catalog_lock(db, exclusive=True)
    if not path.exists():
        with path.open("x", newline="", encoding="utf8") as file:
            writer = csv.writer(file)
            writer.writerow(["ID", "Name", "Primary service", "Email", "Password"])
            for code, name, skill, *_ in data["profiles"]:
                writer.writerow(
                    [
                        code,
                        name,
                        skill,
                        f"demo-{code.lower()}@locallink.example",
                        "Ll9-" + secrets.token_urlsafe(15),
                    ]
                )
    with path.open(encoding="utf8") as file:
        credentials = {r["ID"]: r for r in csv.DictReader(file)}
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
    today = now().astimezone(IST).date()
    created = windows = skills = 0
    for code, name, skill, years, amount, kind, scope, a, b, shift in data["profiles"]:
        entry = credentials[code]
        email = f"demo-{code.lower()}@locallink.example"
        if entry["Email"] != email:
            raise ValueError("Unexpected demo email")
        user = db.scalar(select(User).where(User.email == email))
        if user:
            if (
                user.name != name
                or user.roles != ["professional"]
                or not password_matches(entry["Password"], user.password_hash)
            ):
                raise ValueError(
                    f"Existing account differs for {code}. No accounts changed."
                )
            continue
        user = User(
            name=name,
            email=email,
            password_hash=hash_password(entry["Password"]),
            roles=["professional"],
        )
        db.add(user)
        db.flush()
        created += 1
        places = [areas[a], areas[b]]
        if a == "HN":
            places.append(areas["DN"])
        ids = []
        extra = [row[1:] for row in data["additional_listings"] if row[0] == code]
        for title, experience, price, unit, basis in [
            (skill, years, amount, kind, scope),
            *extra,
        ]:
            service = services[title]
            work = WORK[title]
            draft = ListingInput(
                category_id=service.category_id,
                title=f"{title} - {name}",
                description=f"{work}. Fictional Local Link demo professional.",
                experience=experience,
                area="Warangal",
                service_ids=[service.id],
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
        for offset in range(30):
            day = today + timedelta(days=offset)
            if shift == "weekend" and day.weekday() < 5:
                continue
            for block in data["shifts"][shift]:
                start, end = [
                    utc(datetime.combine(day, time.fromisoformat(value), IST))
                    for value in block.split("-")
                ]
                if end <= now():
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
