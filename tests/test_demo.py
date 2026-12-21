from datetime import datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from locallink.booking_api import IST
from locallink.booking_models import AvailabilityWindow, PriceOption, ServiceArea
from locallink.demo import (
    DEMO_IDENTITIES,
    DEMO_LOCALITY,
    DEMO_TUTOR,
    demo_passwords,
    seed_public_demo,
)
from locallink.models import Listing, Review, Service, User


def test_demo_password_errors_identify_settings_without_values():
    with pytest.raises(SystemExit) as error:
        demo_passwords({"DEMO_PROFESSIONAL_PASSWORD": "fictional"})
    message = str(error.value)
    assert "DEMO_CUSTOMER_PASSWORD is missing or empty" in message
    assert "DEMO_PROFESSIONAL_PASSWORD must contain 12–128 characters" in message
    assert "DEMO_ADMIN_PASSWORD is missing or empty" in message
    assert "fictional" not in message


def test_demo_passwords_follow_sign_in_whitespace_and_separate_roles():
    environment = {
        "DEMO_CUSTOMER_PASSWORD": "customer-demo-secret",
        "DEMO_PROFESSIONAL_PASSWORD": "professional-demo-secret",
        "DEMO_ADMIN_PASSWORD": "  customer-demo-secret\n",
    }
    with pytest.raises(SystemExit) as error:
        demo_passwords(environment)
    assert "DEMO_ADMIN_PASSWORD must differ from DEMO_CUSTOMER_PASSWORD" in str(
        error.value
    )
    assert "customer-demo-secret" not in str(error.value)

    environment["DEMO_ADMIN_PASSWORD"] = "  administrator-demo-secret\n"
    assert demo_passwords(environment)["admin"] == "administrator-demo-secret"


def test_public_demo_can_be_reseeded_and_booked(app, monkeypatch):
    application, client = app
    passwords = {role: f"fictional-test-{role}-password" for role in DEMO_IDENTITIES}
    with Session(application.state.engine) as db:
        seed_public_demo(db, passwords)
        seed_public_demo(db, passwords)
        users = db.scalars(select(User).where(User.email.like("%@locallink.example")))
        assert {user.email: user.roles for user in users} == {
            f"{role}@locallink.example": [role] for role in DEMO_IDENTITIES
        }
        listings = db.scalars(select(Listing).order_by(Listing.id)).all()
        assert [(item.title, item.status) for item in listings] == [
            (DEMO_TUTOR, "approved"),
            ("Computer help (fictional)", "pending"),
        ]
        assert db.scalar(select(func.count(Review.id))) == 1
        assert db.scalar(select(func.count(PriceOption.id))) == 2
        assert 30 <= db.scalar(select(func.count(AvailabilityWindow.id))) <= 31
        area = db.scalar(
            select(ServiceArea).where(ServiceArea.locality == DEMO_LOCALITY)
        )
        service = db.scalar(select(Service).where(Service.name == "Tutoring"))
        tomorrow = datetime.now(IST).date() + timedelta(days=1)
        start = datetime(tomorrow.year, tomorrow.month, tomorrow.day, 9, tzinfo=IST)
        criteria = {
            "area_id": area.id,
            "service_ids": [service.id],
            "starts_at": start.isoformat(),
            "ends_at": (start + timedelta(hours=3)).isoformat(),
            "job_description": "Fictional maths tutoring",
            "budget": "500",
            "budget_unit": "hour",
        }
        listing_id = listings[0].id

    def sign_in(role):
        client.site = "customer" if role == "customer" else "workspace"
        login = client.post(
            "/api/auth/login",
            json={"email": f"{role}@locallink.example", "password": passwords[role]},
            headers={"X-Requested-With": "LocalLink"},
        )
        assert login.status_code == 200, login.text
        client.headers["X-CSRF-Token"] = login.json()["csrf"]

    sign_in("customer")
    response = client.post("/api/matches", json=criteria)
    assert response.status_code == 200, response.text
    [match] = response.json()["priced_matches"]
    assert match["listing_id"] == listing_id
    assert match["total"] == "1440.00"
    request = client.post(
        "/api/bookings",
        json={
            **criteria,
            "visit_address": "12 Fictional Lane",
            "option_id": match["id"],
            "offer_token": match["offer_token"],
            "action_key": str(uuid4()),
        },
    )
    assert request.status_code == 201, request.text
    assert request.json()["status"] == "requested"
    path = f"/api/bookings/{request.json()['id']}"

    sign_in("professional")
    accepted = client.post(f"{path}/accept", json={"action_key": str(uuid4())})
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["status"] == "confirmed"

    monkeypatch.setattr("locallink.bookings.now", lambda: start + timedelta(minutes=1))
    completed = client.post(
        f"{path}/complete",
        json={
            "action_key": str(uuid4()),
            "accepted_revision": accepted.json()["accepted_revision"],
            "work_summary": "Finished a fictional maths lesson.",
        },
    )
    assert completed.status_code == 200, completed.text
    assert completed.json()["status"] == "completed"

    sign_in("customer")
    feedback = {"rating": 4, "comment": "Clear explanations."}
    posted = client.post(f"{path}/review", json=feedback)
    assert posted.status_code == 201, posted.text
    edited = client.put(f"{path}/review", json={**feedback, "rating": 5})
    assert edited.status_code == 200, edited.text
    assert edited.json()["rating"] == 5
