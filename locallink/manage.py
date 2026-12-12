"""Explicit local setup commands. Admin passwords are entered interactively."""

import argparse
import os
import time
from getpass import getpass

from sqlalchemy import select
from sqlalchemy.orm import Session

from locallink.booking_catalog import catalog_lock
from locallink.booking_models import ServiceArea
from locallink.bookings import expire_bookings
from locallink.config import Settings
from locallink.db import make_engine
from locallink.models import Category, Service, User
from locallink.security import hash_password


def seed(db):
    catalog_lock(db, exclusive=True)
    for name, services in {
        "technical": ["Electrical repairs", "Computer repair"],
        "education": ["Tutoring"],
        "labour": ["Plumbing", "Furniture assembly"],
    }.items():
        category = db.scalar(select(Category).where(Category.name == name))
        if not category:
            category = Category(name=name)
            db.add(category)
            db.flush()
        for service_name in services:
            key = f"{category.id}:{service_name.casefold()}"
            if not db.scalar(select(Service).where(Service.key == key)):
                db.add(Service(category_id=category.id, name=service_name, key=key))
    db.commit()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "command",
        choices=[
            "seed",
            "seed-booking-demo",
            "seed-public-demo",
            "admin",
            "expire-bookings",
            "booking-worker",
        ],
    )
    args = parser.parse_args()
    with Session(make_engine(Settings().database_url)) as db:
        if args.command == "seed":
            seed(db)
            return
        if args.command == "seed-booking-demo":
            seed(db)
            for locality in ("Demo North (fictional)", "Demo South (fictional)"):
                if not db.scalar(
                    select(ServiceArea.id).where(ServiceArea.locality == locality)
                ):
                    db.add(ServiceArea(locality=locality))
            db.commit()
            return
        if args.command == "seed-public-demo":
            from locallink.demo import DEMO_IDENTITIES, seed_public_demo

            passwords = {
                role: os.environ.get(f"DEMO_{role.upper()}_PASSWORD", "")
                for role in DEMO_IDENTITIES
            }
            if any(
                not 12 <= len(password) <= 128 or password != password.strip()
                for password in passwords.values()
            ) or len(set(passwords.values())) != len(passwords):
                raise SystemExit(
                    "Set three distinct demo passwords of 12–128 characters"
                )
            seed(db)
            seed_public_demo(db, passwords)
            print("Public demo fixtures ready")
            return
        if args.command in {"expire-bookings", "booking-worker"}:
            while True:
                count = expire_bookings(db)
                if args.command == "expire-bookings" or count:
                    print(f"Expired {count} booking(s)", flush=True)
                if args.command == "expire-bookings":
                    return
                time.sleep(60)
        email = input("Admin email: ").strip().casefold()
        password = getpass("Password (12+ characters): ")
        if "@" not in email or len(password) < 12:
            raise SystemExit(
                "Enter a valid email and a password of at least 12 characters"
            )
        if password != getpass("Confirm password: "):
            raise SystemExit("Passwords differ")
        user = db.scalar(select(User).where(User.email == email))
        if user:
            raise SystemExit("Account already exists. Use a separate admin identity.")
        db.add(
            User(
                email=email,
                name="Administrator",
                password_hash=hash_password(password),
                roles=["admin"],
            )
        )
        db.commit()
        print("Admin created")


if __name__ == "__main__":
    main()
