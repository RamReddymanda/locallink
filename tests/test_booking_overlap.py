"""BOOK-01: 09:00–12:00 IST opening with a 10:00–11:00 commitment."""

from datetime import datetime, timedelta

from test_bookings import key, login, ok, submit_request
from test_bookings import scenario as scenario
from test_onboarding import admin_login, post


def test_cross_skill_calendar_and_customer_paths(scenario):
    _, client, provider, customer, _, listing, _, opening, criteria, _ = scenario
    login(client, provider)
    labour = next(c for c in ok(client.get("/api/catalog")) if c["name"] == "labour")
    plumbing = next(s["id"] for s in labour["services"] if s["name"] == "Plumbing")
    second = ok(
        post(
            client,
            "/professional/listings",
            {
                **listing,
                "category_id": labour["id"],
                "service_ids": [plumbing],
                "title": "Fictional tap repairs",
            },
        ),
        201,
    )
    ok(
        post(
            client,
            "/professional/availability",
            {**opening, "listing_ids": [second["id"]]},
        ),
        201,
    )
    admin_login(client)
    ok(post(client, f"/admin/listings/{second['id']}/review", {"decision": "approved"}))
    login(client, customer, site="customer")
    base = datetime.fromisoformat(criteria["starts_at"])

    def interval(start, end):
        return {
            "starts_at": (base + timedelta(minutes=start)).isoformat(),
            "ends_at": (base + timedelta(minutes=end)).isoformat(),
        }

    def matches(data):
        return ok(post(client, "/matches", data))

    fixed = {**criteria, **interval(60, 120), "preference": "price"}
    repair = {**fixed, "service_ids": [plumbing], "job_description": "Broken tap"}
    booking, _ = submit_request(client, fixed, "hourly")
    # Pending requests do not reserve time, even on the requested skill.
    assert matches(fixed)["priced_matches"]
    prior = matches(repair)["priced_matches"][0]
    bid = booking["id"]
    login(client, provider)
    ok(post(client, f"/bookings/{bid}/accept", key()))
    calendar = ok(client.get("/api/professional/availability"))
    login(client, customer, site="customer")
    for skill in (fixed, repair):
        for start, end in [
            (30, 90),
            (60, 120),
            (75, 105),
            (90, 150),
            (0, 180),
            (59, 61),
            (119, 121),
        ]:
            assert matches({**skill, **interval(start, end)}) == {
                "priced_matches": [],
                "quote_required": [],
            }
        for start, end in [(0, 60), (120, 180)]:
            result = matches({**skill, **interval(start, end)})
            assert result["priced_matches"] and result["quote_required"]
        flexible = {
            **skill,
            **interval(30, 180),
            "duration_minutes": 60,
            "preference": "earliest",
        }
        assert (
            matches(flexible)["priced_matches"][0]["starts_at"]
            == interval(120, 180)["starts_at"]
        )
        assert not matches({**flexible, "duration_minutes": 61})["priced_matches"]
    for method in ("manual", "auto", "chat"):
        ok(
            post(
                client,
                "/bookings",
                {
                    **repair,
                    **key(),
                    "method": method,
                    "visit_address": "12 Fictional Lane",
                    "option_id": prior["id"],
                    "offer_token": prior["offer_token"],
                },
            ),
            409,
        )
    ok(post(client, f"/bookings/{bid}/cancel", key()))
    assert matches(repair)["priced_matches"]
    login(client, provider)
    released = ok(client.get("/api/professional/availability"))

    def spans(window):
        return [
            (
                datetime.fromisoformat(s["starts_at"]),
                datetime.fromisoformat(s["ends_at"]),
            )
            for s in window["free_slots"]
        ]

    assert len(calendar["openings"]) == 2
    for window in calendar["openings"]:
        assert spans(window) == [
            (base, base + timedelta(hours=1)),
            (base + timedelta(hours=2), base + timedelta(hours=3)),
        ]
    for window in released["openings"]:
        assert spans(window) == [(base, base + timedelta(hours=3))]
