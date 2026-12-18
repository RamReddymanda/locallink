"""Check the DATA-01 design without creating any user accounts."""

import json
from collections import Counter
from datetime import time
from pathlib import Path


def test_fictional_demo_manifest():
    data = json.loads(
        (Path(__file__).parents[1] / "docs/matching-demo.json").read_text()
    )
    rows = [dict(zip(data["columns"], row, strict=True)) for row in data["profiles"]]
    owners = {row["id"]: row for row in rows}
    assert data["fictional"] and len(owners) == len({r["name"] for r in rows}) == 40
    assert Counter(r["service"] for r in rows) == {
        "Tutoring": 10,
        "Plumbing": 10,
        "Electrical repairs": 10,
        "Computer repair": 5,
        "Furniture assembly": 5,
    }
    for r in rows:
        assert r["area"] != r["second_area"]
        assert {r["area"], r["second_area"]} <= data["areas"].keys()
        assert r["inr"] > 0 and 0 <= r["years"] <= 80
        end = time.min
        for block in data["shifts"][r["shift"]]:
            left, right = map(time.fromisoformat, block.split("-"))
            assert end <= left < right
            end = right
    skills = {(r["id"], r["service"]) for r in rows}
    for owner, service, years, amount, kind, scope in data["additional_listings"]:
        assert owner in owners and (owner, service) not in skills
        assert (
            years > 0
            and amount > 0
            and kind in {"fixed", "hourly"}
            and scope in {"whole_job", "labour"}
        )
        skills.add((owner, service))
    assert len(skills) == 42
    for owner, service, interval in data["planned_reservations"]:
        assert (owner, service) in skills
        start, end = interval.split("-")
        assert any(
            left <= start < end <= right
            for left, right in (
                block.split("-") for block in data["shifts"][owners[owner]["shift"]]
            )
        )
