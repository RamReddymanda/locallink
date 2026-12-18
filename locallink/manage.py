"""Explicit local setup commands. Admin passwords are entered interactively."""

import argparse
import os
import subprocess
import sys
import time
from datetime import datetime, timedelta
from datetime import time as midnight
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
            "seed-matching-demo",
            "seed-public-demo",
            "admin",
            "expire-bookings",
            "booking-worker",
            "matching-worker",
            "verify-portfolio",
        ],
    )
    args = parser.parse_args()
    if args.command == "verify-portfolio":
        from fastapi import HTTPException

        from locallink.portfolio import R2Portfolio

        settings = Settings()
        if not settings.r2_account_id:
            raise SystemExit("R2 is not configured. Set all four R2 settings.")
        try:
            R2Portfolio(settings).verify()
        except HTTPException as error:
            raise SystemExit(error.detail) from None
        print("R2 upload, byte comparison and cleanup succeeded.")
        return
    with Session(make_engine(Settings().database_url)) as db:
        if args.command == "matching-worker":
            from locallink.booking_api import IST

            while True:
                # A separate interpreter isolates historical fixture clocks from HTTP requests.
                result = subprocess.run(
                    [sys.executable, "-m", "scripts.seed_matching_bookings"]
                )
                current = datetime.now(IST)
                tomorrow = datetime.combine(
                    current.date() + timedelta(days=1), midnight.min, IST
                )
                time.sleep(
                    900 if result.returncode else (tomorrow - current).total_seconds()
                )
        if args.command == "seed":
            seed(db)
            return
        if args.command == "seed-matching-demo":
            from locallink.matching_demo import populate

            populate(db)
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
            from locallink.demo import demo_passwords, seed_public_demo

            passwords = demo_passwords(os.environ)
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
                email_status="provisioned",
                password_hash=hash_password(password),
                roles=["admin"],
            )
        )
        db.commit()
        print("Admin created")


if __name__ == "__main__":
    main()
