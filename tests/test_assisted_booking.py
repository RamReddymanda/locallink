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


def test_auto_requires_top_offer_preference_and_unchanged_terms(scenario):
    _, client, provider, customer, _, _, opening_id, opening, criteria, _ = scenario
    results = ok(post(client, "/matches", criteria))
    top, second = results["priced_matches"]
    payload = {
        **criteria,
        **key(),
        "method": "auto",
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
