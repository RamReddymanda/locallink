from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from locallink.booking_api import AreaInput, OpeningInput, save_area, save_window
from locallink.booking_models import (
    AvailabilityWindow,
    AvailabilityWindowListing,
    Booking,
    BookingEvent,
    BookingReservation,
    BookingReview,
    DirectPayment,
    ListingServiceArea,
    Notification,
    PriceOption,
    ServiceArea,
)
from locallink.booking_reviews import ReviewInput, save_review
from locallink.bookings import (
    Action,
    Approval,
    Proposal,
    Submission,
    act,
    create_booking,
    expire_bookings,
)
from locallink.config import Settings
from locallink.db import make_engine
from locallink.matching import Criteria, now, search
from locallink.models import Category, Listing, Service, User

pytestmark = pytest.mark.integration


@pytest.fixture
def migrated_db():
    engine = make_engine(Settings().database_url)
    schema = f"booking_test_{uuid4().hex}"
    with engine.begin() as connection:
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))

    # Alembic and its raw SQL use the connection search path, including for the
    # btree_gist operators. Each test owns a randomly named schema.
    def connect():
        connection = engine.connect()
        connection.execute(text(f'SET search_path TO "{schema}", public'))
        connection.commit()
        return connection

    def upgrade(revision):
        with connect() as connection:
            config = Config("alembic.ini")
            config.attributes["connection"] = connection
            config.attributes["version_table_schema"] = schema
            command.upgrade(config, revision)
            connection.commit()

    try:
        upgrade("0003_private_proofs")
        with connect() as connection:
            connection.execute(
                text(
                    "INSERT INTO users (name,email,password_hash,roles) VALUES "
                    "('Legacy fixture','legacy@example.test','fixture','[]')"
                )
            )
            connection.execute(
                text("INSERT INTO categories (name,active) VALUES ('legacy',true)")
            )
            connection.execute(
                text(
                    "INSERT INTO listings (owner_id,category_id,title,description,experience,area,price,"
                    "unit,details,service_ids,custom_services,status,active) "
                    "SELECT 1,1,unit,'Fictional work',2,'Unmapped',450,unit,'Fixture scope','[]','[]','approved',true "
                    "FROM (VALUES ('hour'),('service'),('visit')) AS kinds(unit)"
                )
            )
            connection.commit()
        upgrade("head")
        yield connect
    finally:
        with engine.begin() as connection:
            connection.execute(text("SET search_path TO public"))
            connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        engine.dispose()


def test_legacy_prices_migrate_without_turning_visit_fee_into_total(migrated_db):
    connect = migrated_db
    with connect() as connection, Session(connection) as db:
        rows = {row.kind: row for row in db.scalars(select(PriceOption))}
        assert rows["hourly"].amount == 450
        assert rows["fixed"].amount == 450
        assert rows["quote_required"].amount is None
        assert rows["quote_required"].visit_fee == 450
        assert list(db.scalars(select(ListingServiceArea))) == []


def prepare_race(db):
    provider, first, second = [
        User(
            name=name,
            email=f"{name}@example.test",
            password_hash="fixture",
            roles=[role],
        )
        for name, role in [
            ("professional", "professional"),
            ("first", "customer"),
            ("second", "customer"),
        ]
    ]
    category = Category(name="Demo")
    area = ServiceArea(locality="Fictional concurrency area")
    db.add_all([provider, first, second, category, area])
    db.flush()
    services = [
        Service(category_id=category.id, key=name, name=name)
        for name in ("Tutor", "Electrician")
    ]
    db.add_all(services)
    db.flush()
    start = (now() + timedelta(days=2)).replace(second=0, microsecond=0)
    end = start + timedelta(hours=1)
    window = AvailabilityWindow(
        professional_id=provider.id, starts_at=start, ends_at=end
    )
    db.add(window)
    db.flush()
    inputs = []
    for service in services:
        listing = Listing(
            owner_id=provider.id,
            category_id=category.id,
            title=service.name,
            description="Fictional work",
            experience=3,
            area="Warangal",
            details="",
            service_ids=[service.id],
            custom_services=[],
            status="approved",
        )
        db.add(listing)
        db.flush()
        db.add_all(
            [
                ListingServiceArea(listing_id=listing.id, area_id=area.id),
                AvailabilityWindowListing(listing_id=listing.id, window_id=window.id),
                PriceOption(
                    listing_id=listing.id,
                    title=service.name,
                    kind="fixed",
                    amount=250,
                    service_ids=[service.id],
                    price_scope="whole_job",
                ),
            ]
        )
        inputs.append(
            Criteria(
                service_ids=[service.id],
                area_id=area.id,
                starts_at=start,
                ends_at=end,
                job_description="Fictional competition",
            )
        )
    ids = (provider.id, first.id, second.id)
    db.commit()
    return ids, inputs


def test_simultaneous_identical_submissions_create_one_request(migrated_db):
    connect = migrated_db
    with connect() as connection, Session(connection) as db:
        (_, customer, _), inputs = prepare_race(db)
        criteria = inputs[0]
        offer = search(db, criteria, "fixture")["priced_matches"][0]
        submission = Submission(
            **criteria.model_dump(),
            visit_address="12 Fictional Lane",
            option_id=offer["id"],
            offer_token=offer["offer_token"],
            action_key=uuid4().hex,
        )
    barrier = Barrier(2)

    def submit():
        with connect() as connection, Session(connection) as db:
            barrier.wait(timeout=10)
            return create_booking(db, customer, submission, "fixture", 24)

    with ThreadPoolExecutor(max_workers=2) as executor:
        futures = [executor.submit(submit) for _ in range(2)]
        first, second = (future.result(timeout=15) for future in futures)
    assert first["id"] == second["id"]
    assert first["status"] == second["status"] == "requested"
    with connect() as connection, Session(connection) as db:
        assert list(db.scalars(select(Booking.id))) == [first["id"]]
        assert list(db.scalars(select(BookingEvent.kind))) == ["requested"]
        assert len(list(db.scalars(select(Notification.id)))) == 1


def test_simultaneous_direct_payment_actions_are_recorded_once(migrated_db):
    with migrated_db() as connection, Session(connection) as db:
        (provider, customer, _), inputs = prepare_race(db)
        criteria = inputs[0]
        offer = search(db, criteria, "fixture")["priced_matches"][0]
        result = create_booking(
            db,
            customer,
            Submission(
                **criteria.model_dump(),
                visit_address="12 Fictional Lane",
                option_id=offer["id"],
                offer_token=offer["offer_token"],
                action_key=uuid4().hex,
            ),
            "fixture",
            24,
        )
        bid = result["id"]
        booking = db.get(Booking, bid)
        booking.status = "completed"
        booking.completed_at = now()
        booking.final_status = "approved"
        db.commit()

    for actor, action in [(customer, "report_payment"), (provider, "confirm_receipt")]:
        barrier = Barrier(2)

        def submit():
            with migrated_db() as connection, Session(connection) as db:
                barrier.wait(timeout=10)
                try:
                    act(
                        db,
                        actor,
                        bid,
                        action,
                        Action(action_key=uuid4().hex),
                        result["accepted_revision"],
                    )
                except HTTPException as error:
                    return error.status_code
                return 200

        with ThreadPoolExecutor(max_workers=2) as executor:
            futures = [executor.submit(submit) for _ in range(2)]
            assert sorted(f.result(timeout=15) for f in futures) == [200, 409]
    with migrated_db() as connection, Session(connection) as db:
        payment = db.scalars(select(DirectPayment)).one()
        assert payment.amount == 250 and payment.confirmed_at
        assert list(
            db.scalars(select(BookingEvent.kind).order_by(BookingEvent.id))
        ) == ["requested", "payment_reported", "receipt_confirmed"]


def test_simultaneous_review_submissions_create_one_review(migrated_db):
    with migrated_db() as connection, Session(connection) as db:
        (_, customer, _), inputs = prepare_race(db)
        criteria = inputs[0]
        offer = search(db, criteria, "fixture")["priced_matches"][0]
        result = create_booking(
            db,
            customer,
            Submission(
                **criteria.model_dump(),
                visit_address="12 Fictional Lane",
                option_id=offer["id"],
                offer_token=offer["offer_token"],
                action_key=uuid4().hex,
            ),
            "fixture",
            24,
        )
        booking = db.get(Booking, result["id"])
        booking.status = "completed"
        booking.completed_at = now()
        db.commit()
        booking_id = booking.id

    barrier = Barrier(2)

    def submit():
        with migrated_db() as connection, Session(connection) as db:
            barrier.wait(timeout=10)
            try:
                save_review(
                    db,
                    booking_id,
                    customer,
                    ReviewInput(rating=5, comment="Fictional review."),
                )
            except HTTPException as error:
                return error.status_code
            return 201

    with ThreadPoolExecutor(max_workers=2) as executor:
        futures = [executor.submit(submit) for _ in range(2)]
        assert sorted(future.result(timeout=15) for future in futures) == [201, 409]
    with migrated_db() as connection, Session(connection) as db:
        assert list(db.scalars(select(BookingReview.booking_id))) == [booking_id]


@pytest.mark.parametrize("quote_count", [0, 1, 2])
def test_atomic_competing_acceptances_across_skills(migrated_db, quote_count):
    connect = migrated_db
    booking_ids = []
    attempts = []
    with connect() as connection, Session(connection) as db:
        (professional, first, second), inputs = prepare_race(db)
        for actor, criteria in zip([first, second], inputs, strict=True):
            offer = search(db, criteria, "fixture")["priced_matches"][0]
            booking_ids.append(
                create_booking(
                    db,
                    actor,
                    Submission(
                        **criteria.model_dump(),
                        visit_address="12 Fictional Lane",
                        option_id=offer["id"],
                        offer_token=offer["offer_token"],
                        action_key=uuid4().hex,
                    ),
                    "fixture",
                    24,
                )["id"]
            )
            booking_id = booking_ids[-1]
            if len(attempts) < quote_count:
                result = act(
                    db,
                    professional,
                    booking_id,
                    "quote",
                    Proposal(
                        action_key=uuid4().hex,
                        purpose="initial",
                        included_scope="Whole job",
                        price_scope="whole_job",
                        lines=[{"description": "Work", "unit_price": "320"}],
                    ),
                )
                attempts.append(
                    (actor, booking_id, "approve", result["proposed_revision"])
                )
            else:
                attempts.append((professional, booking_id, "accept", None))
    barrier = Barrier(2)

    def accept(attempt):
        actor, booking_id, operation, revision = attempt
        with connect() as connection, Session(connection) as db:
            barrier.wait(timeout=10)
            try:
                return act(
                    db,
                    actor,
                    booking_id,
                    operation,
                    Approval(action_key=uuid4().hex)
                    if revision
                    else Action(action_key=uuid4().hex),
                    revision,
                )["status"]
            except HTTPException as error:
                assert error.status_code == 409
                return error.detail["code"]

    with ThreadPoolExecutor(max_workers=2) as executor:
        assert sorted(executor.map(accept, attempts)) == ["confirmed", "slot_taken"]
    with connect() as connection, Session(connection) as db:
        assert len(list(db.scalars(select(BookingReservation)))) == 1
        assert sorted(db.scalars(select(Booking.status))) == ["cancelled", "confirmed"]


def test_database_constraint_rejects_overlaps_and_allows_adjacency(migrated_db):
    connect = migrated_db
    with connect() as connection, Session(connection) as db:
        (professional, first, second), inputs = prepare_race(db)
        ids = []
        for actor, criteria in zip([first, second], inputs, strict=True):
            offer = search(db, criteria, "fixture")["priced_matches"][0]
            ids.append(
                create_booking(
                    db,
                    actor,
                    Submission(
                        **criteria.model_dump(),
                        visit_address="12 Fictional Lane",
                        option_id=offer["id"],
                        offer_token=offer["offer_token"],
                        action_key=uuid4().hex,
                    ),
                    "fixture",
                    24,
                )["id"]
            )
        start, end = inputs[0].starts_at, inputs[0].ends_at
        db.add(
            BookingReservation(
                booking_id=ids[0],
                professional_id=professional,
                starts_at=start,
                ends_at=end,
            )
        )
        db.commit()

        with pytest.raises(IntegrityError) as error:
            db.add(
                BookingReservation(
                    booking_id=ids[1],
                    professional_id=professional,
                    starts_at=start,
                    ends_at=end,
                )
            )
            db.commit()
        assert error.value.orig.diag.constraint_name == "no_overlapping_reservations"
        db.rollback()
        db.add(
            BookingReservation(
                booking_id=ids[1],
                professional_id=professional,
                starts_at=end,
                ends_at=end + timedelta(hours=1),
            )
        )
        db.commit()


@pytest.mark.parametrize("remove", ["opening", "locality"])
def test_eligibility_change_racing_confirmation(migrated_db, remove):
    connect = migrated_db
    with connect() as connection, Session(connection) as db:
        (provider, customer, _), inputs = prepare_race(db)
        criteria = inputs[0]
        option = search(db, criteria, "fixture")["priced_matches"][0]
        booking_id = create_booking(
            db,
            customer,
            Submission(
                **criteria.model_dump(),
                visit_address="12 Fictional Lane",
                option_id=option["id"],
                offer_token=option["offer_token"],
                action_key=uuid4().hex,
            ),
            "fixture",
            24,
        )["id"]
        window_id = db.scalar(select(AvailabilityWindow.id))
        listing_ids = list(db.scalars(select(AvailabilityWindowListing.listing_id)))
        locality = db.get(ServiceArea, criteria.area_id).locality
    barrier = Barrier(2)

    def accept():
        with connect() as connection, Session(connection) as db:
            barrier.wait(timeout=10)
            try:
                return act(
                    db, provider, booking_id, "accept", Action(action_key=uuid4().hex)
                )["status"]
            except HTTPException as error:
                assert error.status_code == 409
                return error.detail["code"]

    def change_eligibility():
        with connect() as connection, Session(connection) as db:
            user = db.get(User, provider)
            barrier.wait(timeout=10)
            if remove == "opening":
                save_window(
                    OpeningInput(
                        starts_at=criteria.starts_at,
                        ends_at=criteria.ends_at,
                        listing_ids=listing_ids,
                        active=False,
                    ),
                    window_id,
                    user,
                    db,
                )
            else:
                save_area(
                    AreaInput(locality=locality, active=False),
                    criteria.area_id,
                    user,
                    db,
                )

    with ThreadPoolExecutor(max_workers=2) as executor:
        acceptance = executor.submit(accept)
        change = executor.submit(change_eligibility)
        change.result(timeout=12)
        result = acceptance.result(timeout=12)
    with connect() as connection, Session(connection) as db:
        booking = db.get(Booking, booking_id)
        reservation = db.get(BookingReservation, booking_id)
        if result == "confirmed":
            assert booking.status == "confirmed"
            assert reservation.released_at is None
        else:
            expected = (
                "availability_changed"
                if remove == "opening"
                else "locality_unavailable"
            )
            assert result == booking.reason == expected
            assert booking.status == "cancelled"
            assert reservation is None


def test_expiry_worker_and_action_record_one_expiry(migrated_db):
    connect = migrated_db
    with connect() as connection, Session(connection) as db:
        (provider, customer, _), inputs = prepare_race(db)
        criteria = inputs[0]
        option = search(db, criteria, "fixture")["priced_matches"][0]
        booking_id = create_booking(
            db,
            customer,
            Submission(
                **criteria.model_dump(),
                visit_address="12 Fictional Lane",
                option_id=option["id"],
                offer_token=option["offer_token"],
                action_key=uuid4().hex,
            ),
            "fixture",
            24,
        )["id"]
        db.get(Booking, booking_id).expires_at = now()
        db.commit()
    barrier = Barrier(2)

    def worker():
        with connect() as connection, Session(connection) as db:
            barrier.wait(timeout=10)
            expire_bookings(db)

    def accept():
        with connect() as connection, Session(connection) as db:
            barrier.wait(timeout=10)
            try:
                assert (
                    act(
                        db,
                        provider,
                        booking_id,
                        "accept",
                        Action(action_key=uuid4().hex),
                    )["status"]
                    == "expired"
                )
            except HTTPException as error:
                assert error.status_code == 409
                assert error.detail["code"] == "deadline_passed"

    with ThreadPoolExecutor(max_workers=2) as executor:
        actions = [executor.submit(callback) for callback in (worker, accept)]
        for action in actions:
            action.result(timeout=12)
    with connect() as connection, Session(connection) as db:
        event = db.scalars(
            select(BookingEvent).where(
                BookingEvent.booking_id == booking_id, BookingEvent.kind == "expired"
            )
        ).one()
        notes = list(
            db.scalars(select(Notification).where(Notification.event_id == event.id))
        )
        assert {note.recipient_id for note in notes} == {provider, customer}
        assert len(notes) == 2
        assert db.get(BookingReservation, booking_id) is None


def test_rolling_demo_calendar(migrated_db, tmp_path):
    from locallink.booking_api import IST
    from locallink.manage import seed
    from locallink.matching import utc
    from scripts.seed_matching_bookings import seed as refresh

    today = now().astimezone(IST).date()
    with (
        migrated_db() as connection,
        Session(connection, join_transaction_mode="create_savepoint") as db,
    ):
        seed(db)

        def run(day):
            refresh(
                db,
                today=day,
                directory=tmp_path,
                fixture_secret="fictional-test-credential",
            )
            return list(db.scalars(select(Booking)))

        first = run(today)
        assert sorted(b.status for b in first) == [
            "cancelled",
            "completed",
            "confirmed",
            "confirmed",
            "declined",
            "requested",
        ]
        pro = db.scalar(select(User).where(User.email == "demo-p01@locallink.example"))

        def openings():
            return list(
                db.scalars(
                    select(AvailabilityWindow)
                    .where(AvailabilityWindow.professional_id == pro.id)
                    .order_by(AvailabilityWindow.starts_at)
                )
            )

        windows = openings()
        assert len(windows) == 30
        windows[-1].active = False
        db.commit()
        assert len(run(today)) == 6
        assert len(openings()) == 30 and not openings()[-1].active
        assert len(run(today + timedelta(days=7))) == 11
        assert [utc(w.starts_at).astimezone(IST).date() for w in openings()] == [
            today + timedelta(days=i) for i in range(1, 38)
        ]
        assert not list(tmp_path.glob("*.csv"))
        with pytest.raises(ValueError, match="Existing account differs"):
            refresh(db, directory=tmp_path, fixture_secret="different-test-credential")
