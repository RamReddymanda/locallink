"""PAY-01, PAY-03 and AC-09. No money is moved by these actions."""

import pytest
from test_booking_reviews import booking_path, finish_booking
from test_bookings import key, login, ok, quote, submit_request
from test_bookings import scenario as scenario
from test_onboarding import register


@pytest.mark.parametrize("changed", [False, True])
def test_only_parties_can_record_approved_amount_once(scenario, monkeypatch, changed):
    _, client, provider, customer, _, _, _, _, criteria, _ = scenario
    booking, _ = submit_request(client, criteria, "hourly")
    path = booking_path(booking)
    original = booking["accepted_revision"]
    base = path + "/direct-payment/"
    ok(client.post(f"{base}{original}/report", json=key()), 409)
    completed = finish_booking(
        client, provider, booking, monkeypatch, changed_amount=changed
    )
    revision = completed["proposed_revision"] if changed else original
    report = f"{base}{revision}/report"
    confirm = f"{base}{revision}/confirm"
    ok(client.post(confirm, json=key()), 409)
    ok(client.post(report, json=key()), 403)
    login(client, customer, site="customer")
    if changed:
        ok(client.post(report, json=key()), 409)
        ok(client.post(f"{path}/quotes/{revision}/approve", json=key()))
        ok(client.post(f"{base}{original}/report", json=key()), 409)
    ok(client.post(confirm, json=key()), 403)
    payload = key()
    pending = ok(client.post(report, json=payload))["direct_payment"]
    assert pending["status"] == "pending_confirmation"
    assert pending["amount"] == ("1500.00" if changed else "1440.00")
    assert pending["revision"] == revision and pending["confirmed_at"] is None
    assert ok(client.post(report, json=payload))["direct_payment"] == pending
    ok(client.post(report, json=key()), 409)
    login(client, provider)
    assert ok(client.get(path))["direct_payment"] == pending
    assert ok(client.get("/api/notifications"))[0]["kind"] == "payment_reported"
    receipt = key()
    confirmed = ok(client.post(confirm, json=receipt))["direct_payment"]
    assert confirmed["status"] == "confirmed" and confirmed["confirmed_at"]
    assert ok(client.post(confirm, json=receipt))["direct_payment"] == confirmed
    ok(client.post(confirm, json=key()), 409)
    login(client, customer, site="customer")
    assert ok(client.get("/api/notifications"))[0]["kind"] == "receipt_confirmed"
    current = ok(client.get(path))
    assert current["status"] == "completed"
    assert current["direct_payment"] == confirmed
    assert [e["kind"] for e in current["history"]][-2:] == [
        "payment_reported",
        "receipt_confirmed",
    ]
    assert ok(client.post(report, json=payload))["direct_payment"] == confirmed


def test_non_owners_and_rejected_amount_cannot_record_payment(scenario, monkeypatch):
    _, client, provider, customer, _, _, _, _, criteria, _ = scenario
    booking, _ = submit_request(client, criteria, "hourly")
    path = booking_path(booking)
    completed = finish_booking(
        client, provider, booking, monkeypatch, changed_amount=True
    )
    revision = completed["proposed_revision"]
    report = f"{path}/direct-payment/{revision}/report"
    register(client, "other-pro@example.test", "professional")
    ok(client.post(f"{path}/direct-payment/{revision}/confirm", json=key()), 404)
    register(client, "other-customer@example.test", "customer")
    ok(client.post(report, json=key()), 404)
    login(client, customer, site="customer")
    ok(client.post(f"{path}/quotes/{revision}/reject", json=key()))
    ok(client.post(report, json=key()), 409)
    assert ok(client.get(path))["direct_payment"] is None


def test_zero_final_amount_has_no_payment(scenario, monkeypatch):
    _, client, provider, customer, _, _, _, _, criteria, _ = scenario
    booking, _ = submit_request(client, criteria, "hourly")
    path = booking_path(booking)
    finish_booking(client, provider, booking, monkeypatch, changed_amount=True)
    free = ok(client.post(f"{path}/quotes", json=quote("0", "final")))
    revision = free["proposed_revision"]
    login(client, customer, site="customer")
    approved = ok(client.post(f"{path}/quotes/{revision}/approve", json=key()))
    assert approved["final_status"] == "approved"
    ok(client.post(f"{path}/direct-payment/{revision}/report", json=key()), 409)
    assert ok(client.get(path))["direct_payment"] is None
