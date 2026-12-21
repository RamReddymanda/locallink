from datetime import datetime, timedelta

import pytest
from test_bookings import key, login, ok, submit_request
from test_bookings import scenario as scenario
from test_onboarding import post

from locallink.matching import now


@pytest.mark.parametrize("method", ["auto", "chat"])
def test_ranked_request_and_acceptance(scenario, method):
    _, client, provider, customer, _, _, _, _, criteria, _ = scenario
    data = {**criteria, "preference": "price", "budget": 500, "budget_unit": "hour"}
    if method == "chat":
        data.update(
            starts_at=(now() + timedelta(minutes=20))
            .replace(second=0, microsecond=0)
            .isoformat(),
            duration_minutes=180,
            preference="earliest",
        )
    results = ok(post(client, "/matches", data))
    assert len(results["priced_matches"]) == 1
    match = results["priced_matches"][0]
    assert match["total"] == "1440.00"
    assert match["starts_at"] == criteria["starts_at"]
    payload = {
        **data,
        **key(),
        "method": method,
        "visit_address": "12 Fictional Lane",
        "option_id": match["id"],
        "offer_token": match["offer_token"],
        "starts_at": match["starts_at"],
        "ends_at": match["ends_at"],
    }
    payload.pop("duration_minutes", None)
    request = ok(post(client, "/bookings", payload), 201)
    assert request["status"] == "requested" and request["method"] == method
    assert ok(post(client, "/bookings", payload))["id"] == request["id"]
    login(client, provider)
    assert (
        ok(post(client, f"/bookings/{request['id']}/accept", key()))["status"]
        == "confirmed"
    )
    login(client, customer, site="customer")
    assert ok(client.get(f"/api/bookings/{request['id']}"))["status"] == "confirmed"
    assert not ok(post(client, "/matches", data))["priced_matches"]


@pytest.mark.parametrize("method", ["auto", "chat"])
def test_assisted_requires_top_offer_preference_and_unchanged_terms(scenario, method):
    _, client, provider, customer, _, _, opening_id, opening, criteria, _ = scenario
    results = ok(post(client, "/matches", criteria))
    top, second = results["priced_matches"]
    payload = {
        **criteria,
        **key(),
        "method": method,
        "visit_address": "12 Fictional Lane",
        "option_id": top["id"],
        "offer_token": top["offer_token"],
    }
    ok(post(client, "/bookings", payload), 422)
    payload["preference"] = "price"
    for wrong in (second, results["quote_required"][0]):
        ok(
            post(
                client,
                "/bookings",
                {
                    **payload,
                    "option_id": wrong["id"],
                    "offer_token": wrong.get("offer_token"),
                },
            ),
            409,
        )
    ok(post(client, "/bookings", {**payload, "offer_token": "stale"}), 409)
    login(client, provider)
    ok(
        client.patch(
            f"/api/professional/availability/{opening_id}",
            json={**opening, "active": False},
        )
    )
    login(client, customer, site="customer")
    ok(post(client, "/bookings", payload), 409)
    assert ok(client.get("/api/bookings?role=customer")) == []


def test_flexible_slot_starts_after_busy_period_and_must_fit(scenario):
    _, client, provider, customer, _, _, _, _, criteria, _ = scenario

    start = datetime.fromisoformat(criteria["starts_at"])
    end = (start + timedelta(hours=1)).isoformat()

    booking, _ = submit_request(client, {**criteria, "ends_at": end}, "hourly")
    login(client, provider)
    ok(post(client, f"/bookings/{booking['id']}/accept", key()))
    login(client, customer, site="customer")
    data = {**criteria, "duration_minutes": 120, "preference": "earliest"}
    assert ok(post(client, "/matches", data))["priced_matches"][0]["starts_at"] == end
    assert not ok(post(client, "/matches", {**data, "duration_minutes": 121}))[
        "priced_matches"
    ]


def test_history_tabs_and_unread_notices_follow_booking_state(scenario):
    _, client, provider, customer, _, _, _, _, criteria, _ = scenario

    def ids(role, group):
        return [
            r["id"]
            for r in ok(client.get(f"/api/bookings?role={role}&group={group}&limit=1"))
        ]

    request, _ = submit_request(client, criteria, "hourly")
    bid = request["id"]
    assert ids("customer", "pending") == [bid]
    assert ids("customer", "upcoming") == []
    assert ids("customer", "completed") == []
    ok(client.get("/api/bookings?role=professional&group=pending"), 403)
    ok(client.get("/api/bookings?role=customer&group=invalid"), 422)
    login(client, provider)
    assert ids("professional", "pending") == [bid]
    notes = client.get("/api/notifications?unread_only=true&limit=1")
    assert notes.headers["X-Unread-Count"] == "1"
    note = ok(notes)[0]
    assert not note["read"] and note["booking_id"] == bid
    ok(post(client, f"/bookings/{bid}/accept", key()))
    assert ids("professional", "upcoming") == [bid]
    assert ids("professional", "pending") == []
    login(client, customer, site="customer")
    assert ids("customer", "upcoming") == [bid]
    assert ids("customer", "closed") == []
    assert client.post(f"/api/notifications/{note['id']}/read").status_code == 404
    notices = client.get("/api/notifications?unread_only=true")
    assert notices.headers["X-Unread-Count"] == "1"
    nid = ok(notices)[0]["id"]
    assert client.post(f"/api/notifications/{nid}/read").is_success
    after = client.get("/api/notifications?unread_only=true")
    assert ok(after) == [] and after.headers["X-Unread-Count"] == "0"
    assert ok(client.get("/api/notifications"))[0]["read"]
    ok(post(client, f"/bookings/{bid}/cancel", key()))
    assert ids("customer", "upcoming") == []
    assert ids("customer", "closed") == [bid]


def test_chat_explains_only_visible_matching_constraints(scenario):
    _, client, _, _, _, _, _, _, criteria, other_area = scenario

    def explain(**changes):
        return ok(post(client, "/matches", {**criteria, **changes, "explain": True}))

    assert explain() == ok(post(client, "/matches", criteria))
    for change, reason in [
        ({"area_id": other_area["id"]}, "coverage"),
        ({"experience": 4}, "experience"),
        (
            {
                "ends_at": (
                    datetime.fromisoformat(criteria["ends_at"]) + timedelta(minutes=1)
                ).isoformat()
            },
            "slot",
        ),
    ]:
        assert explain(**change) == {
            "priced_matches": [],
            "quote_required": [],
            "reason": reason,
        }
        assert "reason" not in ok(post(client, "/matches", {**criteria, **change}))
    assert explain(budget=480, budget_unit="hour", experience=3)["priced_matches"]
    result = explain(budget="479.99", budget_unit="hour")
    assert not result["priced_matches"]
    assert result["reason"] == "quote"
    assert all("offer_token" not in row for row in result["quote_required"])
