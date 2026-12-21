import base64
from datetime import datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session
from test_onboarding import admin_login, post, register

from locallink.booking_models import Booking, BookingEvent, BookingReservation
from locallink.matching import now, utc


def key():
    return {"action_key": uuid4().hex}


def login(client, email, *, site="workspace"):
    client.site = site
    response = post(
        client, "/auth/login", {"email": email, "password": "fictional-test-password"}
    )
    assert response.status_code == 200, response.text
    client.headers["X-CSRF-Token"] = response.json()["csrf"]


def ok(response, code=200):
    assert response.status_code == code, response.text
    return response.json()


@pytest.fixture
def scenario(app):
    application, client = app
    admin_login(client)
    area = ok(
        post(client, "/admin/service-areas", {"locality": "Fictional North"}), 201
    )
    other_area = ok(
        post(client, "/admin/service-areas", {"locality": "Fictional South"}), 201
    )
    category = next(
        c for c in ok(client.get("/api/catalog")) if c["name"] == "education"
    )
    service = category["services"][0]["id"]
    starts = (now() + timedelta(days=2)).replace(
        hour=3, minute=30, second=0, microsecond=0
    )
    ends = starts + timedelta(hours=3)
    listing = {
        "category_id": category["id"],
        "title": "Fictional lessons and packages",
        "description": "Demo teaching work for tests.",
        "experience": 3,
        "area": "Warangal",
        "service_area_ids": [area["id"]],
        "service_ids": [service],
        "price_options": [
            {
                "kind": "hourly",
                "title": "Hourly tutor",
                "amount": "480",
                "price_scope": "whole_job",
            },
            {
                "kind": "fixed",
                "title": "Lesson package",
                "amount": "700",
                "price_scope": "whole_job",
            },
            {
                "kind": "quote_required",
                "title": "Custom lessons",
                "price_scope": "whole_job",
            },
        ],
    }
    provider = "provider-booking@example.test"
    customer = "customer-booking@example.test"
    register(client, provider)
    listing_id = ok(post(client, "/professional/listings", listing), 201)["id"]
    opening_data = {
        "starts_at": starts.isoformat(),
        "ends_at": ends.isoformat(),
        "listing_ids": [listing_id],
        "active": True,
    }
    opening_id = ok(post(client, "/professional/availability", opening_data), 201)["id"]
    admin_login(client)
    ok(post(client, f"/admin/listings/{listing_id}/review", {"decision": "approved"}))
    register(client, customer, "customer")
    criteria = {
        "service_ids": [service],
        "area_id": area["id"],
        "starts_at": starts.isoformat(),
        "ends_at": ends.isoformat(),
        "job_description": "Three hours of tutoring.",
    }
    return (
        application,
        client,
        provider,
        customer,
        listing_id,
        listing,
        opening_id,
        opening_data,
        criteria,
        other_area,
    )


def submit_request(client, criteria, kind):
    results = ok(post(client, "/matches", criteria))
    option = next(
        row
        for row in results["priced_matches"] + results["quote_required"]
        if row["kind"] == kind
    )
    payload = {
        **criteria,
        "visit_address": "12 Fictional Lane",
        "option_id": option["id"],
        "offer_token": option.get("offer_token"),
        **key(),
    }
    return ok(post(client, "/bookings", payload), 201), payload


def quote(amount, purpose="initial"):
    return {
        "purpose": purpose,
        "lines": [{"description": "Tutoring", "unit_price": amount}],
        "price_scope": "whole_job",
        "included_scope": "Lesson materials included",
        **key(),
    }


def test_appointment_cards_only_include_approved_public_photos(scenario):
    _, client, provider, customer, listing_id, _, _, _, criteria, _ = scenario
    login(client, provider)
    upload_path = f"/professional/listings/{listing_id}/proofs"
    photo = {
        "filename": "fictional.png",
        "kind": "photo",
        "content_type": "image/png",
        "content": base64.b64encode(
            b"\x89PNG\r\n\x1a\nfictional appointment photo"
        ).decode(),
    }
    ok(post(client, upload_path, photo), 201)
    ok(post(client, upload_path, {**photo, "public_requested": True}), 201)
    [listing] = ok(client.get("/api/professional/listings"))
    private, public = listing["proofs"]

    login(client, customer, site="customer")
    pending = ok(post(client, "/matches", criteria))
    assert pending["priced_matches"] + pending["quote_required"] == []
    admin_login(client)
    ok(post(client, f"/admin/listings/{listing_id}/review", {"decision": "approved"}))
    login(client, customer, site="customer")
    approved = ok(post(client, "/matches", criteria))
    offers = approved["priced_matches"] + approved["quote_required"]
    assert offers and all(offer["portfolio"] == [public["id"]] for offer in offers)
    assert client.get(f"/api/portfolio/{private['id']}").status_code == 404
    assert client.get(f"/api/portfolio/{public['id']}").status_code == 200


def test_arjun_books_the_only_eligible_tutor(scenario):
    _, client, abhi, arjun, _, listing, _, _, criteria, _ = scenario
    starts = datetime.fromisoformat(criteria["starts_at"])
    starts += timedelta(days=(5 - starts.weekday()) % 7 + 7)
    ends = starts + timedelta(hours=3)
    search = dict(
        criteria,
        starts_at=starts.isoformat(),
        ends_at=ends.isoformat(),
        budget="500",
        budget_unit="hour",
    )
    for tutor, email, rate, experience, minutes in [
        ("Shakti", "shakti@example.test", "450", 5, 150),
        ("Ram", "ram@example.test", "600", 4, 180),
        ("Abhi", abhi, "480", 2, 180),
    ]:
        if tutor == "Abhi":
            login(client, email)
        else:
            register(client, email)
        tutor_listing = dict(
            listing,
            title=f"{tutor} tuition",
            experience=experience,
            price_options=[dict(listing["price_options"][0], amount=rate)],
        )
        lid = ok(post(client, "/professional/listings", tutor_listing), 201)["id"]
        ok(
            post(
                client,
                "/professional/availability",
                {
                    "starts_at": starts.isoformat(),
                    "ends_at": (starts + timedelta(minutes=minutes)).isoformat(),
                    "listing_ids": [lid],
                },
            ),
            201,
        )
        admin_login(client)
        ok(post(client, f"/admin/listings/{lid}/review", {"decision": "approved"}))
    login(client, arjun, site="customer")
    matches = ok(post(client, "/matches", search))
    assert [
        (row["listing_title"], row["amount"], row["total"])
        for row in matches["priced_matches"]
    ] == [("Abhi tuition", "480.00", "1440.00")]
    booking, _ = submit_request(client, search, "hourly")
    assert booking["status"] == "requested"
    assert booking["terms"]["location"]["timezone"] == "Asia/Kolkata"
    bid = booking["id"]
    login(client, abhi)
    assert ok(post(client, f"/bookings/{bid}/accept", key()))["status"] == "confirmed"
    login(client, arjun, site="customer")
    confirmed = ok(client.get(f"/api/bookings/{bid}"))
    assert confirmed["status"] == "confirmed"
    assert datetime.fromisoformat(confirmed["starts_at"]) == starts
    assert datetime.fromisoformat(confirmed["ends_at"]) == ends
    assert confirmed["quotes"][0]["total"] == "1440.00"


@pytest.mark.parametrize("status", ["requested", "awaiting_customer_approval"])
def test_professional_can_decline_an_unconfirmed_request(scenario, status):
    _, client, provider, customer, _, _, _, _, criteria, _ = scenario
    booking, _ = submit_request(client, criteria, "quote_required")
    path = f"/bookings/{booking['id']}"
    login(client, provider)
    if status == "awaiting_customer_approval":
        ok(post(client, f"{path}/quotes", quote("600")))
    result = ok(post(client, f"{path}/decline", key()))
    assert result["status"] == "declined"
    assert result["proposed_revision"] is None
    login(client, customer, site="customer")
    assert ok(client.get(f"/api{path}"))["status"] == "declined"
    notes = ok(client.get("/api/notifications"))
    assert [(n["booking_id"], n["kind"]) for n in notes].count(
        (booking["id"], "declined")
    ) == 1
    assert post(client, f"{path}/quotes/1/approve", key()).status_code == 409
    replacement, _ = submit_request(client, criteria, "quote_required")
    assert replacement["id"] != booking["id"]


@pytest.mark.parametrize("change", ["price", "opening", "locality"])
def test_old_search_offer_cannot_create_a_booking(scenario, change):
    _, client, provider, customer, lid, listing, wid, opening, criteria, _ = scenario
    old_offer = next(
        row
        for row in ok(post(client, "/matches", criteria))["priced_matches"]
        if row["kind"] == "hourly"
    )
    if change == "locality":
        admin_login(client)
        ok(
            client.patch(
                f"/api/admin/service-areas/{criteria['area_id']}",
                json={"locality": "Fictional North", "active": False},
            )
        )
    else:
        login(client, provider)
        if change == "price":
            listing["price_options"][0]["amount"] = "550"
            ok(client.put(f"/api/professional/listings/{lid}", json=listing))
            admin_login(client)
            ok(post(client, f"/admin/listings/{lid}/review", {"decision": "approved"}))
        else:
            ok(
                client.patch(
                    f"/api/professional/availability/{wid}",
                    json=dict(opening, active=False),
                )
            )
    login(client, customer, site="customer")
    response = post(
        client,
        "/bookings",
        {
            **criteria,
            "visit_address": "12 Fictional Lane",
            "option_id": old_offer["id"],
            "offer_token": old_offer["offer_token"],
            **key(),
        },
    )
    assert response.status_code in {409, 422}
    assert ok(client.get("/api/bookings", params={"role": "customer"})) == []
    if change == "price":
        updated, _ = submit_request(client, criteria, "hourly")
        assert updated["terms"]["total"] == "1650.00"


def test_changed_price_requires_current_authorized_quote_approval(scenario):
    app, client, provider, customer, _, _, _, _, criteria, _ = scenario
    booking, payload = submit_request(client, criteria, "fixed")
    bid = booking["id"]
    path = f"/bookings/{bid}"
    assert ok(post(client, "/bookings", payload))["id"] == bid
    assert post(client, f"{path}/quotes", quote("900")).status_code == 403
    login(client, provider)
    notes = ok(client.get("/api/notifications"))
    assert [(n["booking_id"], n["kind"]) for n in notes] == [(bid, "requested")]
    ok(post(client, f"{path}/quotes", quote("900")))
    latest = ok(post(client, f"{path}/quotes", quote("950")))
    assert latest["status"] == "awaiting_customer_approval"
    assert [q["total"] for q in latest["quotes"]] == ["700.00", "900.00", "950.00"]
    with Session(app.state.engine) as db:
        assert db.get(BookingReservation, bid) is None
    current = latest["proposed_revision"]
    assert post(client, f"{path}/quotes/{current}/approve", key()).status_code == 403
    register(client, "unrelated@example.test", "customer")
    assert client.get(f"/api{path}").status_code == 404
    assert post(client, f"{path}/quotes/{current}/approve", key()).status_code == 404
    login(client, customer, site="customer")
    assert (
        post(client, f"{path}/quotes/{current - 1}/approve", key()).status_code == 409
    )
    approval = key()
    for _ in range(2):
        result = ok(post(client, f"{path}/quotes/{current}/approve", approval))
        assert result["status"] == "confirmed"
        assert result["accepted_revision"] == current
    with Session(app.state.engine) as db:
        assert db.get(BookingReservation, bid).released_at is None
        events = db.scalars(select(BookingEvent).where(BookingEvent.booking_id == bid))
        assert [event.kind for event in events].count("confirmed") == 1


@pytest.mark.parametrize("duration_until_start", [1, 48])
def test_expiry_uses_the_earlier_deadline(scenario, monkeypatch, duration_until_start):
    _, client, provider, customer, _, _, _, _, criteria, _ = scenario

    starts = datetime.fromisoformat(criteria["starts_at"])
    submitted = starts - timedelta(hours=duration_until_start)
    monkeypatch.setattr("locallink.matching.now", lambda: submitted)
    monkeypatch.setattr("locallink.bookings.now", lambda: submitted)
    booking, _ = submit_request(client, criteria, "quote_required")
    cutoff = min(starts, submitted + timedelta(hours=24))
    assert datetime.fromisoformat(booking["expires_at"]) == cutoff
    assert booking["status"] == "requested"
    path = f"/bookings/{booking['id']}"
    login(client, provider)
    monkeypatch.setattr("locallink.bookings.now", lambda: cutoff - timedelta(seconds=1))
    result = ok(post(client, f"{path}/quotes", quote("600")))
    assert datetime.fromisoformat(result["expires_at"]) == cutoff
    login(client, customer, site="customer")
    monkeypatch.setattr("locallink.bookings.now", lambda: cutoff)
    assert ok(client.get(f"/api{path}"))["status"] == "expired"
    assert post(client, f"{path}/quotes/1/approve", key()).status_code == 409


@pytest.mark.parametrize("cancelled_by", ["customer", "professional"])
def test_cancelling_a_confirmed_booking_releases_its_opening(scenario, cancelled_by):
    app, client, provider, customer, _, _, _, _, criteria, _ = scenario
    booking, _ = submit_request(client, criteria, "fixed")
    bid = booking["id"]
    login(client, provider)
    ok(post(client, f"/bookings/{bid}/accept", key()))
    if cancelled_by == "customer":
        login(client, customer, site="customer")
    actor = ok(client.get("/api/auth/me"))["user"]["id"]
    assert ok(post(client, f"/bookings/{bid}/cancel", key()))["status"] == "cancelled"
    with Session(app.state.engine) as db:
        assert db.get(BookingReservation, bid).released_at is not None
        event = db.scalar(
            select(BookingEvent).where(
                BookingEvent.booking_id == bid, BookingEvent.kind == "cancelled"
            )
        )
        assert event.actor_id == actor
    if cancelled_by == "customer":
        login(client, provider)
    else:
        login(client, customer, site="customer")
    assert (bid, "cancelled") in {
        (n["booking_id"], n["kind"]) for n in ok(client.get("/api/notifications"))
    }
    login(client, customer, site="customer")
    replacement, _ = submit_request(client, criteria, "fixed")
    assert replacement["id"] != bid


def test_manual_hourly_budget_retry_and_competing_request(scenario):
    app, client, provider, customer, _, _, _, _, criteria, other = scenario
    priced = dict(criteria, budget="500", budget_unit="hour", experience=3)
    results = ok(post(client, "/matches", priced))
    assert [(row["amount"], row["total"]) for row in results["priced_matches"]] == [
        ("480.00", "1440.00")
    ]
    assert ok(post(client, "/matches", dict(priced, budget="480")))["priced_matches"]
    assert not ok(post(client, "/matches", dict(priced, area_id=other["id"])))[
        "priced_matches"
    ]
    assert not ok(post(client, "/matches", dict(priced, experience=4)))[
        "priced_matches"
    ]
    first, payload = submit_request(client, priced, "hourly")
    assert ok(post(client, "/bookings", payload))["id"] == first["id"]
    assert (
        post(client, "/bookings", dict(payload, job_description="Changed")).status_code
        == 409
    )
    register(client, "competitor@example.test", "customer")
    competitor, _ = submit_request(client, dict(criteria, quantity=2), "fixed")
    assert competitor["terms"]["total"] == "1400.00"
    assert client.get(f"/api/bookings/{first['id']}").status_code == 404
    login(client, provider)
    path = f"/bookings/{first['id']}/accept"
    action = key()
    assert ok(post(client, path, action))["status"] == "confirmed"
    assert ok(post(client, path, action))["action_result"]["status"] == "confirmed"
    assert ok(client.get(f"/api/bookings/{competitor['id']}"))["reason"] == "slot_taken"
    with Session(app.state.engine) as db:
        assert len(list(db.scalars(select(BookingReservation)))) == 1
    login(client, customer, site="customer")
    assert ok(post(client, "/bookings", payload))["status"] == "confirmed"


def test_custom_quote_revision_budget_and_expiry(scenario):
    app, client, provider, customer, _, _, _, _, criteria, _ = scenario
    booking, _ = submit_request(client, dict(criteria, budget="500"), "quote_required")
    assert booking["terms"]["total"] is None
    bid = booking["id"]
    login(client, provider)
    first = ok(post(client, f"/bookings/{bid}/quotes", quote("600")))
    assert first["status"] == "awaiting_customer_approval"
    assert first["expires_at"] == booking["expires_at"]
    second = ok(post(client, f"/bookings/{bid}/quotes", quote("650")))
    assert second["proposed_revision"] == 2
    login(client, customer, site="customer")
    assert post(client, f"/bookings/{bid}/quotes/1/approve", key()).status_code == 409
    assert post(client, f"/bookings/{bid}/quotes/2/approve", key()).status_code == 422
    approve = dict(key(), acknowledge_budget_change=True)
    assert (
        ok(post(client, f"/bookings/{bid}/quotes/2/approve", approve))["status"]
        == "confirmed"
    )
    replay = ok(post(client, f"/bookings/{bid}/quotes/2/approve", approve))
    assert replay["action_result"]["revision"] == 2


def test_pause_reapproval_expiry_and_saved_price(scenario):
    (
        app,
        client,
        provider,
        customer,
        lid,
        listing,
        window_id,
        opening_data,
        criteria,
        _,
    ) = scenario
    booking, _ = submit_request(client, criteria, "hourly")
    bid = booking["id"]
    login(client, provider)
    alt = ok(post(client, "/professional/availability", opening_data), 201)
    path = f"/api/professional/availability/{window_id}"
    ok(client.patch(path, json=dict(opening_data, active=False)))
    assert ok(client.get(f"/api/bookings/{bid}"))["status"] == "requested"
    listing["price_options"][0]["amount"] = "550"
    ok(client.put(f"/api/professional/listings/{lid}", json=listing))
    assert (
        post(client, f"/bookings/{bid}/accept", key()).json()["detail"]["code"]
        == "listing_under_review"
    )
    admin_login(client)
    ok(post(client, f"/admin/listings/{lid}/review", {"decision": "approved"}))
    login(client, provider)
    result = ok(post(client, f"/bookings/{bid}/accept", key()))
    assert result["quotes"][0]["total"] == "1440.00"
    ok(
        client.patch(
            f"/api/professional/availability/{alt['id']}",
            json=dict(opening_data, active=False),
        )
    )
    assert ok(client.get(f"/api/bookings/{bid}"))["status"] == "confirmed"
    ok(post(client, f"/bookings/{bid}/cancel", key()))
    ok(client.patch(path, json=opening_data))
    login(client, customer, site="customer")
    expired, _ = submit_request(client, criteria, "quote_required")
    exp_id = expired["id"]
    login(client, provider)
    ok(post(client, f"/bookings/{exp_id}/quotes", quote("550")))
    with Session(app.state.engine) as db:
        db.get(Booking, exp_id).expires_at = now()
        db.commit()
    login(client, customer, site="customer")
    assert ok(client.get(f"/api/bookings/{exp_id}"))["status"] == "expired"
    assert (
        post(client, f"/bookings/{exp_id}/quotes/1/approve", key()).status_code == 409
    )
    paused, _ = submit_request(client, criteria, "quote_required")
    login(client, provider)
    ok(client.patch(path, json=dict(opening_data, active=False)))
    assert (
        ok(client.get(f"/api/bookings/{paused['id']}"))["reason"]
        == "availability_changed"
    )


def test_completion_supersedes_adjustment_and_retains_reservation(
    scenario, monkeypatch
):
    app, client, provider, customer, _, _, _, _, criteria, _ = scenario
    booking, _ = submit_request(client, criteria, "hourly")
    bid = booking["id"]
    login(client, provider)
    ok(post(client, f"/bookings/{bid}/accept", key()))
    adjustment = ok(
        post(client, f"/bookings/{bid}/quotes", quote("1600", "adjustment"))
    )
    with Session(app.state.engine) as db:
        starts = db.get(Booking, bid).starts_at
    monkeypatch.setattr(
        "locallink.bookings.now", lambda: utc(starts) + timedelta(minutes=1)
    )
    final = quote("1550", "final")
    final.pop("purpose")
    final.pop("action_key")
    completed = ok(
        post(
            client,
            f"/bookings/{bid}/complete",
            {
                **key(),
                "accepted_revision": 1,
                "work_summary": "Finished tutoring",
                "final_quote": final,
            },
        )
    )
    assert completed["status"] == "completed"
    assert completed["final_status"] == "awaiting_approval"
    assert completed["quotes"][1]["status"] == "superseded"
    login(client, customer, site="customer")
    assert (
        post(
            client,
            f"/bookings/{bid}/quotes/{adjustment['proposed_revision']}/approve",
            key(),
        ).status_code
        == 409
    )
    assert (
        ok(post(client, f"/bookings/{bid}/quotes/3/reject", key()))["final_status"]
        == "rejected"
    )
    with Session(app.state.engine) as db:
        assert db.get(BookingReservation, bid).released_at is None


def test_completed_booking_reviews_can_be_edited_and_stay_with_the_skill(
    scenario, monkeypatch
):
    app, client, provider, customer, listing_id, listing, _, opening, criteria, _ = (
        scenario
    )
    first, _ = submit_request(client, criteria, "hourly")
    path = f"/bookings/{first['id']}/review"
    feedback = {"rating": 4, "comment": "Clear explanations."}
    assert post(client, path, feedback).status_code == 409

    login(client, provider)
    other = ok(
        post(client, "/professional/listings", dict(listing, title="Exam coaching")),
        201,
    )["id"]
    private = ok(
        post(client, "/professional/listings", dict(listing, title="Private draft")),
        201,
    )["id"]
    second_start = datetime.fromisoformat(opening["starts_at"]) + timedelta(days=1)
    second_end = datetime.fromisoformat(opening["ends_at"]) + timedelta(days=1)
    second_times = {
        "starts_at": second_start.isoformat(),
        "ends_at": second_end.isoformat(),
    }
    future_times = {
        "starts_at": (second_start + timedelta(days=1)).isoformat(),
        "ends_at": (second_end + timedelta(days=1)).isoformat(),
    }
    ok(post(client, "/professional/availability", {**opening, **second_times}), 201)
    ok(post(client, "/professional/availability", {**opening, **future_times}), 201)
    ok(post(client, f"/bookings/{first['id']}/accept", key()))
    admin_login(client)
    ok(post(client, f"/admin/listings/{other}/review", {"decision": "approved"}))
    login(client, customer, site="customer")
    second, _ = submit_request(client, {**criteria, **second_times}, "hourly")
    login(client, provider)
    ok(post(client, f"/bookings/{second['id']}/accept", key()))
    monkeypatch.setattr(
        "locallink.bookings.now", lambda: second_start + timedelta(minutes=1)
    )
    final = quote("1550", "final")
    del final["purpose"], final["action_key"]
    for booking in (first, second):
        completed = ok(
            post(
                client,
                f"/bookings/{booking['id']}/complete",
                {
                    **key(),
                    "accepted_revision": 1,
                    "work_summary": "Finished tutoring",
                    "final_quote": final,
                },
            )
        )
        assert completed["final_status"] == "awaiting_approval"
    assert post(client, path, feedback).status_code == 403
    register(client, "other-review-customer@example.test", "customer")
    assert post(client, path, feedback).status_code == 404
    login(client, customer, site="customer")
    assert client.put("/api" + path, json=feedback).status_code == 404
    for invalid in [
        {**feedback, "rating": 0},
        {**feedback, "rating": 4.5},
        {**feedback, "comment": "  "},
        {**feedback, "listing_id": other},
    ]:
        assert post(client, path, invalid).status_code == 422
    created = ok(post(client, path, feedback), 201)
    assert created["updated_at"] is None
    assert post(client, path, feedback).status_code == 409
    ok(
        post(
            client,
            f"/bookings/{second['id']}/review",
            {"rating": 5, "comment": "Helpful practice."},
        ),
        201,
    )

    listings = {row["id"]: row for row in ok(client.get("/api/listings"))}
    assert listings[listing_id]["rating_summary"] == {"average": 4.5, "count": 2}
    assert listings[other]["rating_summary"] == {"average": None, "count": 0}
    matches = ok(post(client, "/matches", {**criteria, **future_times}))
    assert matches["priced_matches"]
    assert all(
        offer["rating_summary"] == {"average": 4.5, "count": 2}
        for offer in matches["priced_matches"] + matches["quote_required"]
    )

    edited = {"rating": 5, "comment": "Clear explanations and useful examples."}
    assert client.put("/api" + path, json={**edited, "comment": ""}).status_code == 422
    updated = ok(client.put("/api" + path, json=edited))
    assert updated["created_at"] == created["created_at"]
    assert updated["updated_at"]
    detail = ok(client.get(f"/api/bookings/{first['id']}"))
    assert detail["customer_review"] == updated
    assert detail["final_status"] == "awaiting_approval"
    register(client, "review-outsider@example.test", "customer")
    assert client.put("/api" + path, json=feedback).status_code == 404

    client.cookies.clear()
    profile = ok(client.get(f"/api/listings/{listing_id}/worker"))
    selected, sibling = profile["listings"]
    assert selected["id"] == listing_id
    assert updated in selected["customer_reviews"]
    assert set(selected["customer_reviews"][0]) == {
        "rating",
        "comment",
        "created_at",
        "updated_at",
    }
    assert sibling == {"id": other, "title": "Exam coaching", "customer_reviews": []}
    assert client.get(f"/api/listings/{private}/worker").status_code == 404
    listings = {row["id"]: row for row in ok(client.get("/api/listings"))}
    assert listings[listing_id]["rating_summary"] == {"average": 5.0, "count": 2}


def test_cancelled_booking_cannot_be_reviewed(scenario):
    _, client, _, _, _, _, _, _, criteria, _ = scenario
    booking, _ = submit_request(client, criteria, "hourly")
    ok(post(client, f"/bookings/{booking['id']}/cancel", key()))
    assert (
        post(
            client,
            f"/bookings/{booking['id']}/review",
            {"rating": 4, "comment": "This booking was cancelled."},
        ).status_code
        == 409
    )


def test_visit_address_required_and_private_until_confirmed(scenario):
    _, client, provider, _, _, _, _, _, criteria, _ = scenario
    offer = ok(post(client, "/matches", criteria))["priced_matches"][0]
    payload = {
        **criteria,
        **key(),
        "option_id": offer["id"],
        "offer_token": offer["offer_token"],
    }
    for extra in ({}, {"visit_address": "   abc       "}, {"visit_address": "x" * 301}):
        ok(post(client, "/bookings", {**payload, **extra}), 422)
    address = "12 Fictional Lane"
    request = ok(post(client, "/bookings", {**payload, "visit_address": address}), 201)
    assert request["visit_address"] == address
    path = f"/bookings/{request['id']}"
    login(client, provider)
    assert address not in client.get("/api" + path).text
    assert address not in client.get("/api/bookings").text
    assert ok(post(client, path + "/accept", key()))["visit_address"] == address
    assert ok(client.get("/api" + path))["visit_address"] == address
