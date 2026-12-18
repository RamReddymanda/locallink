import test from "node:test";
import assert from "node:assert/strict";
import {
  interpret,
  missing,
  criteriaFor,
  approvesOffer,
} from "../frontend/shared/chat.js";
const services = [
  "Plumbing",
  "Tutoring",
  "Computer repair",
  "Electrical repairs",
  "Furniture assembly",
].map((name, i) => ({ name, id: i + 1 }));
const areas = [
  { id: 8, locality: "Demo North" },
  { id: 9, locality: "Demo South" },
];
const now = new Date("2026-12-18T03:00:00Z");
const parse = (text) => interpret(text, services, areas, now);

test("broken tap asks only for locality, then uses earliest opening", () => {
  const job_description =
    "i need plumbe to fix , i want one to fix as sooon as possible, the tap breakout";
  const draft = { minutes: 60, job_description, ...parse(job_description) };
  assert.deepEqual(draft.service_ids, [1]);
  assert.match(missing(draft), /locality/);
  const ready = { ...draft, ...parse("Demo North") };
  assert.equal(missing(ready), "");
  const query = criteriaFor(ready, +now);
  assert.equal(query.preference, "earliest");
  assert.equal(query.duration_minutes, 60);
  assert.equal(query.starts_at, "2026-12-18T03:15:00.000Z");
  assert.equal(query.ends_at, "2027-01-01T03:15:00.000Z");
});
test("AC-01 Saturday tutoring preserves hourly cap and IST duration", () => {
  const job_description =
    "Cheapest tutor in Demo North Saturday 9 a.m. to noon, up to ₹500 per hour";
  const draft = { job_description, ...parse(job_description) };
  assert.equal(missing(draft), "");
  const query = criteriaFor(draft, +now);
  assert.deepEqual(query.service_ids, [2]);
  assert.equal(query.budget, "500");
  assert.equal(query.budget_unit, "hour");
  assert.equal(query.starts_at, "2026-12-19T03:30:00.000Z");
  assert.equal(query.ends_at, "2026-12-19T06:30:00.000Z");
});
test("AC-08 missing date, ambiguous services and past appointments", () => {
  assert.match(missing(parse("Plumber in Demo South at 9am")), /When/);
  assert.match(missing(parse("plumber and electrician ASAP")), /service/);
  assert.match(missing(parse("tutor Demo North tomorrow 9 to 12 pm")), /When/);
  assert.throws(
    () => criteriaFor(parse("Demo South tutoring today 7am"), +now),
    /future/,
  );
});
test("labour budget, experience and changed duration survive follow-ups", () => {
  const d = {
    ...parse(
      "most experienced electrician in Demo South ASAP up to ₹700 labour, 3 years",
    ),
    ...parse("90 minutes"),
  };
  assert.equal(d.experience, 3);
  assert.equal(d.preference, "experience");
  assert.equal(d.budget_scope, "labour");
  assert.equal(d.minutes, 90);
  assert.equal(d.budget, "700");
  assert.equal(d.area_id, 9);
});
test("only unambiguous consent can approve the current offer", () => {
  for (const message of [
    "book it",
    "Yes, book it!",
    "send the booking request",
  ])
    assert.ok(approvesOffer(message));
  for (const message of [
    "don't book it",
    "book it tomorrow",
    "yes",
    "book it if under ₹400",
    "book it?",
  ])
    assert.ok(!approvesOffer(message));
});

test("short locality, plain budget and shared visit length", () => {
  const d = interpret(
    "Cheapest tutor Demo North tomorrow 2-4 pm, my budget is 500 per hour",
    services,
    [{ id: 8, locality: "Demo North (fictional)" }],
    now,
  );
  assert.equal(d.area_id, 8);
  assert.equal(d.budget, "500");
  assert.equal(d.budget_unit, "hour");
  assert.equal(d.minutes, 120);
  assert.equal(d.clock, "14:00");
  assert.equal(missing(d), "");
  assert.throws(() => criteriaFor({ ...d, minutes: 0 }, +now), /duration/);
});

test("AC-11 explicit window keeps duration separate from the span", () => {
  const d = parse(
    "Plumber Demo North tomorrow between 9am and noon for 1 hour cheapest",
  );
  const q = criteriaFor(d, +now);
  assert.equal(q.duration_minutes, 60);
  assert.equal(q.starts_at, "2026-12-19T03:30:00.000Z");
  assert.equal(q.ends_at, "2026-12-19T06:30:00.000Z");
  assert.throws(() => criteriaFor({ ...d, until: "09:59" }, +now), /fit/);
  assert.throws(() => criteriaFor({ ...d, until: "09:00" }, +now), /after/);
  assert.equal(
    criteriaFor({ ...d, until: "10:00" }, +now).duration_minutes,
    60,
  );
  assert.equal(
    criteriaFor({ ...d, endDate: "2026-12-20", until: "01:00" }, +now).ends_at,
    "2026-12-19T19:30:00.000Z",
  );
  assert.equal(
    criteriaFor({ ...d, flexible: false }, +now).duration_minutes,
    undefined,
  );
  assert.match(missing({ ...d, until: "" }), /finish/);
});
