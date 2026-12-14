"""Business-rule coverage for REV-01 and the review portion of AC-09."""

from datetime import datetime, timedelta

import pytest
from pydantic import ValidationError
from test_bookings import key, login, ok, quote, submit_request
from test_bookings import scenario as scenario
from test_onboarding import admin_login, post, register

from locallink.booking_reviews import ReviewInput

FEEDBACK = {"rating": 4, "comment": "Clear explanations during the lesson."}


def booking_path(booking):
    return f"/api/bookings/{booking['id']}"


def finish_booking(client, provider, booking, monkeypatch, *, changed_amount=False):
    path = booking_path(booking)
    login(client, provider)
    confirmed = ok(client.post(path + "/accept", json=key()))
    after_work = datetime.fromisoformat(booking["ends_at"]) + timedelta(minutes=1)
    payload = {
        **key(),
        "accepted_revision": confirmed["accepted_revision"],
        "work_summary": "Finished the fictional tutoring session.",
    }
    if changed_amount:
        final = quote("1500", "final")
        del final["purpose"], final["action_key"]
        payload["final_quote"] = final
    with monkeypatch.context() as clock:
        clock.setattr("locallink.bookings.now", lambda: after_work)
        completed = ok(client.post(path + "/complete", json=payload))
    assert completed["status"] == "completed"
    return completed


@pytest.mark.parametrize(
    "status",
    [
        "requested",
        "awaiting_customer_approval",
        "confirmed",
        "declined",
        "expired",
        "cancelled",
    ],
)
def test_only_completed_work_can_be_reviewed(scenario, monkeypatch, status):
    _, client, provider, customer, listing_id, _, _, _, criteria, _ = scenario
    kind = "quote_required" if status == "awaiting_customer_approval" else "hourly"
    booking, _ = submit_request(client, criteria, kind)
    path = booking_path(booking)
    if status in {"awaiting_customer_approval", "confirmed", "declined"}:
        login(client, provider)
        if status == "awaiting_customer_approval":
            ok(client.post(path + "/quotes", json=quote("1400")))
        else:
            action = "accept" if status == "confirmed" else "decline"
            ok(client.post(f"{path}/{action}", json=key()))
        login(client, customer, site="customer")
    if status == "cancelled":
        ok(client.post(path + "/cancel", json=key()))
    if status in {"confirmed", "expired"}:
        after_work = datetime.fromisoformat(booking["ends_at"]) + timedelta(minutes=1)
        monkeypatch.setattr("locallink.bookings.now", lambda: after_work)

    assert ok(client.get(path))["status"] == status
    for method in (client.post, client.put):
        assert method(path + "/review", json=FEEDBACK).status_code == 409
    profile = ok(client.get(f"/api/listings/{listing_id}/worker"))
    assert profile["listings"][0]["customer_reviews"] == []


@pytest.mark.parametrize(
    ("quote_decision", "final_status"),
    [
        ("unchanged", "approved"),
        ("pending", "awaiting_approval"),
        ("approve", "approved"),
        ("reject", "rejected"),
    ],
)
def test_review_does_not_depend_on_approval_of_the_final_amount(
    scenario, monkeypatch, quote_decision, final_status
):
    _, client, provider, customer, _, _, _, _, criteria, _ = scenario
    booking, _ = submit_request(client, criteria, "hourly")
    path = booking_path(booking)
    completed = finish_booking(
        client,
        provider,
        booking,
        monkeypatch,
        changed_amount=quote_decision != "unchanged",
    )
    login(client, customer, site="customer")
    if quote_decision in {"approve", "reject"}:
        revision = completed["proposed_revision"]
        ok(client.post(f"{path}/quotes/{revision}/{quote_decision}", json=key()))

    before = ok(client.get(path))
    assert before["final_status"] == final_status
    assert before["customer_review"] is None
    created = ok(client.post(path + "/review", json=FEEDBACK), 201)
    edited = ok(client.put(path + "/review", json={**FEEDBACK, "rating": 1}))
    assert created["rating"] == 4
    assert edited["rating"] == 1
    assert edited["comment"] == FEEDBACK["comment"]
    assert ok(client.get(path)) == {**before, "customer_review": edited}


def test_only_the_booked_customer_can_create_or_edit_the_review(scenario, monkeypatch):
    _, client, provider, customer, _, _, _, _, criteria, _ = scenario
    booking, _ = submit_request(client, criteria, "hourly")
    finish_booking(client, provider, booking, monkeypatch)
    path = booking_path(booking) + "/review"
    owner_review = {"rating": 1, "comment": "The lesson started late."}
    assert post(client, "/auth/enroll", {"role": "customer"}).status_code == 403
    login(client, provider, site="customer")
    ok(post(client, "/auth/enroll", {"role": "customer"}))
    for method in (client.post, client.put):
        assert method(path, json=FEEDBACK).status_code == 404

    login(client, customer, site="customer")
    assert client.put(path, json=owner_review).status_code == 404
    assert (
        client.post(
            path, json=owner_review, headers={"X-CSRF-Token": "invalid"}
        ).status_code
        == 403
    )
    created = ok(client.post(path, json=owner_review), 201)
    assert client.post(path, json=FEEDBACK).status_code == 409
    assert (
        client.put(path, json=FEEDBACK, headers={"X-CSRF-Token": "invalid"}).status_code
        == 403
    )

    login(client, provider)
    for method in (client.post, client.put):
        assert method(path, json=FEEDBACK).status_code == 403
    register(client, "review-other-customer@example.test", "customer")
    for method in (client.post, client.put):
        assert method(path, json=FEEDBACK).status_code == 404
    admin_login(client)
    for method in (client.post, client.put):
        assert method(path, json=FEEDBACK).status_code == 403
    client.cookies.clear()
    for method in (client.post, client.put):
        assert method(path, json=FEEDBACK).status_code == 401

    login(client, customer, site="customer")
    missing_path = "/api/bookings/999999/review"
    for method in (client.post, client.put):
        assert method(missing_path, json=FEEDBACK).status_code == 404
    assert ok(client.get(booking_path(booking)))["customer_review"] == created


@pytest.mark.parametrize("rating", [1, 2, 3, 4, 5])
def test_star_scale_accepts_every_whole_rating(rating):
    assert ReviewInput(rating=rating, comment="Fictional feedback").rating == rating


@pytest.mark.parametrize(
    ("update", "invalid_field"),
    [
        ({"rating": 0}, "rating"),
        ({"rating": 6}, "rating"),
        ({"rating": 4.0}, "rating"),
        ({"rating": 4.5}, "rating"),
        ({"rating": True}, "rating"),
        ({"rating": "4"}, "rating"),
        ({"rating": None}, "rating"),
        ({"comment": None}, "comment"),
        ({"comment": 42}, "comment"),
        ({"comment": ""}, "comment"),
        ({"comment": " \n\t "}, "comment"),
        ({"comment": "a" * 3001}, "comment"),
        ({"listing_id": 2}, "listing_id"),
        ({"customer_id": 2}, "customer_id"),
    ],
)
def test_invalid_review_input_is_rejected(update, invalid_field):
    with pytest.raises(ValidationError) as error:
        ReviewInput.model_validate({**FEEDBACK, **update})
    assert error.value.errors()[0]["loc"] == (invalid_field,)


@pytest.mark.parametrize("field", ["rating", "comment"])
def test_each_review_field_is_required(field):
    with pytest.raises(ValidationError) as error:
        ReviewInput.model_validate(
            {name: value for name, value in FEEDBACK.items() if name != field}
        )
    assert error.value.errors()[0]["loc"] == (field,)


def test_comment_edit_replaces_previous_text_and_preserves_rating(
    scenario, monkeypatch
):
    _, client, provider, customer, listing_id, _, _, _, criteria, _ = scenario
    booking, _ = submit_request(client, criteria, "hourly")
    finish_booking(client, provider, booking, monkeypatch)
    login(client, customer, site="customer")
    path = booking_path(booking) + "/review"
    assert client.post(path, json={"rating": 5}).status_code == 422
    created = ok(client.post(path, json={"rating": 5, "comment": "A"}), 201)
    comment = "అ" * 3000
    updated = ok(client.put(path, json={"rating": 5, "comment": comment}))
    assert updated["rating"] == 5
    assert updated["comment"] == comment
    assert updated["created_at"] == created["created_at"]
    assert (
        client.put(path, json={"rating": 1, "comment": comment + "A"}).status_code
        == 422
    )
    assert ok(client.get(booking_path(booking)))["customer_review"] == updated
    profile = ok(client.get(f"/api/listings/{listing_id}/worker"))
    assert profile["listings"][0]["customer_reviews"] == [updated]


def test_two_rated_skills_keep_separate_reviews_and_search_averages(
    scenario, monkeypatch
):
    _, client, provider, customer, tutoring, listing, _, opening, criteria, _ = scenario
    first, _ = submit_request(client, criteria, "hourly")
    login(client, provider)
    coaching = ok(
        post(client, "/professional/listings", dict(listing, title="Exam coaching")),
        201,
    )["id"]
    next_day = {
        field: (datetime.fromisoformat(criteria[field]) + timedelta(days=1)).isoformat()
        for field in ("starts_at", "ends_at")
    }
    later = {
        field: (datetime.fromisoformat(criteria[field]) + timedelta(days=2)).isoformat()
        for field in ("starts_at", "ends_at")
    }
    ok(
        post(
            client,
            "/professional/availability",
            {**opening, **next_day, "listing_ids": [coaching]},
        ),
        201,
    )
    ok(
        post(
            client,
            "/professional/availability",
            {**opening, **later, "listing_ids": [tutoring, coaching]},
        ),
        201,
    )
    admin_login(client)
    ok(post(client, f"/admin/listings/{coaching}/review", {"decision": "approved"}))
    login(client, customer, site="customer")
    second, _ = submit_request(client, {**criteria, **next_day}, "hourly")

    reviews = {}
    for booking, listing_id, rating in ((first, tutoring, 1), (second, coaching, 5)):
        finish_booking(client, provider, booking, monkeypatch)
        login(client, customer, site="customer")
        reviews[listing_id] = [
            ok(
                client.post(
                    booking_path(booking) + "/review",
                    json={**FEEDBACK, "rating": rating},
                ),
                201,
            )
        ]

    client.cookies.clear()
    profile = ok(client.get(f"/api/listings/{coaching}/worker"))
    assert {
        row["id"]: row["customer_reviews"] for row in profile["listings"]
    } == reviews
    expected = {
        tutoring: {"average": 1.0, "count": 1},
        coaching: {"average": 5.0, "count": 1},
    }
    listings = ok(client.get("/api/listings"))
    assert {row["id"]: row["rating_summary"] for row in listings} == expected
    login(client, customer, site="customer")
    matches = ok(post(client, "/matches", {**criteria, **later}))
    offers = matches["priced_matches"] + matches["quote_required"]
    assert {row["listing_id"] for row in offers} == expected.keys()
    assert all(row["rating_summary"] == expected[row["listing_id"]] for row in offers)

    admin_login(client)
    decision = f"/admin/listings/{coaching}/review"
    ok(
        post(
            client, decision, {"decision": "hidden", "reason": "Fictional admin audit"}
        )
    )
    client.cookies.clear()
    assert client.get(f"/api/listings/{coaching}/worker").status_code == 404
    profile = ok(client.get(f"/api/listings/{tutoring}/worker"))
    assert {row["id"]: row["customer_reviews"] for row in profile["listings"]} == {
        tutoring: reviews[tutoring]
    }
    assert {row["id"] for row in ok(client.get("/api/listings"))} == {tutoring}

    login(client, customer, site="customer")
    updated = ok(
        client.put(
            booking_path(second) + "/review",
            json={"rating": 3, "comment": "Revised feedback on the exam coaching."},
        )
    )
    admin_login(client)
    ok(post(client, decision, {"decision": "approved"}))
    client.cookies.clear()
    profile = ok(client.get(f"/api/listings/{coaching}/worker"))
    assert {row["id"]: row["customer_reviews"] for row in profile["listings"]} == {
        tutoring: reviews[tutoring],
        coaching: [updated],
    }
