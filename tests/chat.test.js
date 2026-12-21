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
test("AC-01 speech in three language styles keeps hours and hourly cap", () => {
  for (const line of [
    "Cheapest tutor Demo North Saturday nine a.m. to noon up to five hundred rupees per hour",
    "శనివారం డెమో నార్త్ లో ఉదయం తొమ్మిది నుండి మధ్యాహ్నం పన్నెండు వరకు ట్యూటర్ కావాలి గంటకు ఐదు వందలు తక్కువ ధర",
    "Sanivaram Demo North morning tommidi nunchi madhyanam pannendu varaku tutor kavali gantaku aidu vandalu takkuva price",
  ]) {
    const d = parse(line);
    assert.equal(missing(d), "", line);
    assert.deepEqual(d.service_ids, [2]);
    assert.equal(d.date, "2026-12-19");
    assert.equal(d.clock, "09:00");
    assert.equal(d.minutes, 180);
    assert.equal(d.budget, "500");
    assert.equal(d.budget_unit, "hour");
    assert.equal(d.preference, "price");
  }
});
test("Speech and short answers preserve constraints on corrections", () => {
  let d = {
    minutes: 60,
    ...parse("Repu morning plumber kavali budget five hundred"),
  };
  assert.equal(d.budget, "500");
  assert.equal(d.date, "2026-12-19");
  assert.ok(!d.clock);
  const next = (s) => {
    d = { ...d, ...interpret(s, services, areas, now, d) };
  };
  next("Demo North");
  next("10 ki");
  next("cheapest");
  assert.match(missing(d), /hour/);
  next("total");
  assert.equal(missing(d), "");
  assert.equal(d.clock, "10:00");
  next("make it 11 instead");
  assert.equal(d.clock, "11:00");
  assert.equal(d.budget, "500");
  assert.equal(d.area_id, 8);
  next("రేపు ఉదయం పది గంటల నుండి మధ్యాహ్నం పన్నెండు వరకు");
  assert.equal(d.minutes, 120);
  assert.equal(d.clock, "10:00");
});
test("Service aliases and exact consent in Telugu", () => {
  for (const [s, id] of [
    ["కుళాయి లీక్ అవుతోంది", 1],
    ["నా ఇంట్లో కరెంట్ రావడం లేదు", 4],
    ["Laptop on avatledu", 3],
    ["ఫర్నిచర్ అసెంబ్లీ", 5],
  ])
    assert.deepEqual(parse(s).service_ids, [id]);
  for (const s of ["బుక్ చేయండి", "Book cheyyi", "బుక్ చెయ్యి."])
    assert.ok(approvesOffer(s));
  for (const s of [
    "బుక్ చేయొద్దు",
    "book cheyyi if under 500",
    "బుక్ చేయండి?",
    "వద్దు",
    "yes",
    "book it later",
  ])
    assert.ok(!approvesOffer(s));
});
test("Ambiguous spoken details must not turn into an unrestricted offer", () => {
  const ready = parse(
    "cheapest tutor in Demo North tomorrow at 9 am for two hours",
  );
  assert.match(
    missing({ ...ready, ...parse("budget around several hundred") }),
    /budget/i,
  );
  assert.match(missing({ ...ready, ...parse("9 to 12 pm") }), /When/);
  assert.equal(parse("రేపు ఉదయం ౧౦ గంటలకు బడ్జెట్ ₹౫౦౦").budget, "500");
  assert.equal(parse("ఇప్పుడే ప్లంబర్ కావాలి").asap, true);
});

test("An explicit finish stays fixed across a spoken correction", () => {
  const draft = parse(
    "cheapest tutor tomorrow Demo North 9 am to noon up to five hundred rupees per hour",
  );
  const next = {
    ...draft,
    ...interpret(
      "Actually start at 10, still finish at noon.",
      services,
      areas,
      now,
      draft,
    ),
  };
  assert.deepEqual(
    [next.clock, next.minutes, next.budget],
    ["10:00", 120, "500"],
  );
  assert.equal(parse("repu morning 10:30 ki plumber").clock, "10:30");
  assert.equal(
    parse("రేపు ఉదయం పది గంటలకు ప్లంబర్ కావాలి ఐదు వందల లోపు").budget,
    "500",
  );
  assert.equal(parse("ఉదయం పది గంటలకు").minutes, undefined);
  assert.equal(parse("Repu 10 ki plumber kavali").clock, undefined);
  assert.equal(parse("9 am to 12").clock, "");
  assert.equal(parse("Plumber today 20:30 IST").clock, "20:30");
});
test("MAT-02, AC-11 flexible windows and spoken prices across languages", () => {
  for (const phrase of [
    "Tutor Demo North tomorrow between nine am and noon for one hour cheapest 500 per hour",
    "రేపు డెమో నార్త్ ట్యూటర్ ఉదయం తొమ్మిది నుండి మధ్యాహ్నం పన్నెండు మధ్య ఒక గంట తక్కువ ధర గంటకు ఐదు వందలు",
    "Repu Demo North tutor morning 9 nundi madhyanam 12 madhya oka ganta takkuva price gantaku 500",
  ]) {
    const d = parse(phrase);
    assert.equal(missing(d), "", phrase);
    assert.equal(d.clock, "09:00");
    assert.equal(d.until, "12:00");
    assert.equal(d.minutes, 60);
    assert.equal(d.budget_unit, "hour");
    assert.equal(d.budget, "500");
    assert.ok(d.flexible);
  }
});
test("Budget and experience follow-ups do not change a selected time", () => {
  const draft = parse(
    "Cheapest tutor Demo North tomorrow at 9 am for two hours up to ₹500/hour",
  );
  for (const phrase of [
    "change my budget to six hundred",
    "budget 600",
    "ఆరు వందలు రూపాయలు",
  ]) {
    const next = interpret(phrase, services, areas, now, draft);
    assert.equal(next.budget, "600", phrase);
    assert.equal(next.budget_unit, "hour");
    assert.equal(next.clock, undefined);
  }
  assert.equal(parse("మూడు సంవత్సరాలు ఎక్కువ అనుభవం").experience, 3);
  assert.equal(parse("అయిదు వందలు యాభై రూపాయలు").budget, "550");
  assert.equal(parse("₹500 మొత్తం").budget_unit, "total");
  assert.equal(parse("రేపు ఉదయం 9 కి").date, "2026-12-19");
  assert.equal(
    interpret("tomorrow", services, areas, new Date("2026-12-18T18:31:00Z"))
      .date,
    "2026-12-20",
  );
});
