// Local nearest-neighbour classifier over character bigrams. Only active
// catalogue services can be selected. Ambiguous jobs need a customer choice.
const examples = {
  Plumbing:
    "plumber plumbing tap faucet pipe drain sink toilet leakage leaking shower",
  Tutoring: "tutor tutoring tuition teacher lessons maths homework",
  "Electrical repairs":
    "electrician electrical wiring switch socket fuse power",
  "Computer repair": "computer laptop desktop printer keyboard",
  "Furniture assembly": "furniture wardrobe cupboard bookshelf assembly",
};
function similarity(a, b) {
  if (a === b) return 1;
  if (Math.min(a.length, b.length) < 4) return 0;
  const pairs = (s) => new Set([...s.slice(1)].map((ch, i) => s[i] + ch));
  const x = pairs(a),
    y = pairs(b);
  return (2 * [...x].filter((pair) => y.has(pair)).length) / (x.size + y.size);
}
function mentioned(text, name) {
  return (" " + text.replace(/[^\p{L}\d]+/gu, " ") + " ").includes(
    " " +
      name
        .toLowerCase()
        .replace(/[^\p{L}\d]+/gu, " ")
        .trim() +
      " ",
  );
}
// Only exact consent to an already displayed proposal can send a request.
export function approvesOffer(text) {
  return /^(?:yes[ ,]+)?(?:book it|send (?:the )?(?:booking )?request|confirm booking)[.!]?$/i.test(
    text.trim(),
  );
}

export function interpret(message, services, areas, now = new Date()) {
  const text = message.trim().toLowerCase();
  const words = text.match(/[a-z]+/g) || [];
  const patch = {};
  const candidates = services.filter(
    (s) =>
      mentioned(text, s.name) ||
      examples[s.name]
        ?.split(" ")
        .some((sample) =>
          words.some((word) => similarity(sample, word) >= 0.78),
        ),
  );
  if (candidates.length)
    patch.service_ids = candidates.length === 1 ? [candidates[0].id] : [];
  const places = areas.filter((a) =>
    mentioned(text, a.locality.replace(/ \(fictional\)$/i, "")),
  );
  if (places.length) patch.area_id = places.length === 1 ? places[0].id : null;
  if (
    /\b(asap|as so+n as possible|urgent(?:ly)?|right now|earliest|soonest|immediately|as soon as you can)\b/.test(
      text,
    )
  ) {
    patch.asap = true;
    patch.preference = "earliest";
    patch.date = "";
    patch.clock = "";
  }
  if (/cheapest|lowest (price|cost)|least expensive/.test(text))
    patch.preference = "price";
  if (/most experience|highly experienced/.test(text))
    patch.preference = "experience";
  const years = text.match(/(\d+)\+?\s*(years?|yrs?)\b/);
  if (years) patch.experience = Number(years[1]);
  const cap = text
    .replace(/(\d),(?!\s)(?=\d{3})/g, "$1")
    .match(
      /(?:₹|\brs\.?|\binr|budget(?: is| of)?|up to|under|max(?:imum)?|at most)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:rupees|inr|rs\b)/,
    );
  if (cap) {
    patch.budget = cap[1] || cap[2];
    patch.budget_unit = /(?:per |\/\s*|an )(?:hour|hr)/.test(text)
      ? "hour"
      : "total";
    patch.budget_scope = /labou?r/.test(text) ? "labour" : "whole_job";
  }
  if (/no budget|remove (the )?budget/.test(text)) patch.budget = null;
  const duration = text.match(
    /(\d+(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?)\b/,
  );
  if (duration)
    patch.minutes = Number(duration[1]) * (duration[2][0] === "h" ? 60 : 1);
  const local = new Date(now.getTime() + 19800000);
  const days = "sunday monday tuesday wednesday thursday friday saturday".split(
    " ",
  );
  const weekday = days.findIndex((day) => words.includes(day));
  const date = text.match(/\b\d{4}-\d\d-\d\d\b/);
  if (date || weekday >= 0 || /\b(today|tomorrow)\b/.test(text)) {
    const offset =
      weekday >= 0
        ? (weekday - local.getUTCDay() + 7) % 7 || 7
        : words.includes("tomorrow")
          ? 1
          : 0;
    local.setUTCDate(local.getUTCDate() + offset);
    patch.date = date?.[0] || local.toISOString().slice(0, 10);
    patch.asap = false;
  }
  const normalized = text
    .replace(
      /\b(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\s*(am|pm)\b/g,
      (raw, a, b, unit) =>
        Number(a) < Number(b) && Number(b) < 12
          ? a + unit + " to " + b + unit
          : raw,
    )
    .replace(/\b([ap])\.m\./g, "$1m")
    .replace(/\bnoon\b/g, "12pm");
  const times = [
    ...normalized.matchAll(/\b(\d{1,2})(?::([0-5]\d))?\s*(am|pm)\b/g),
  ];
  const clock = (m) =>
    ((Number(m[1]) % 12) + (m[3] === "pm" ? 12 : 0)) * 60 + Number(m[2] || 0);
  if (
    times.length === 1 &&
    /\b\d{1,2}\s*(?:-|–|to)\s*\d{1,2}\s*(?:am|pm)\b/.test(normalized)
  ) {
    // "9 to 12 pm" has an ambiguous start. Don't silently book at noon.
    patch.asap = false;
    patch.clock = "";
  } else if (times.length && times.every((t) => +t[1] >= 1 && +t[1] <= 12)) {
    const start = clock(times[0]);
    patch.clock =
      String(Math.floor(start / 60)).padStart(2, "0") +
      ":" +
      String(start % 60).padStart(2, "0");
    patch.asap = false;
    patch.flexible = false;
    patch.endDate = "";
    if (times.length === 2) {
      const finish = clock(times[1]);
      if (duration || /\b(flexible|between|anytime)\b/.test(text)) {
        patch.flexible = true;
        patch.until =
          String(Math.floor(finish / 60)).padStart(2, "0") +
          ":" +
          String(finish % 60).padStart(2, "0");
        if (!duration) patch.minutes = "";
      } else patch.minutes = finish - start;
    }
  }
  return patch;
}

export function missing(d) {
  if (!d.service_ids?.length) return "Which service do you need?";
  if (!d.area_id) return "Which Warangal locality should I search?";
  if (!d.asap && (!d.date || !d.clock))
    return "When should the visit start? Choose a date and time in IST or say ASAP.";
  if (!d.asap && d.flexible && !d.until)
    return "What is the latest time the visit can finish?";
  if (!d.preference)
    return "Should I prioritize lowest price or most experience?";
  if (!Number.isInteger(d.minutes) || d.minutes < 1 || d.minutes > 1440)
    return "Choose a duration between 1 and 1,440 minutes.";
  return "";
}

export function criteriaFor(d, now = Date.now()) {
  const start = d.asap
    ? Math.ceil((now + 15 * 60000) / 60000) * 60000
    : Date.parse(d.date + "T" + d.clock + ":00+05:30");
  if (!Number.isFinite(start) || start <= now)
    throw new Error("Choose a future appointment in IST.");
  if (!Number.isInteger(d.minutes) || d.minutes < 1 || d.minutes > 1440)
    throw new Error("Choose a duration between 1 and 1,440 minutes.");
  const end = d.asap
    ? start + 14 * 1440 * 60000
    : d.flexible
      ? Date.parse((d.endDate || d.date) + "T" + d.until + ":00+05:30")
      : start + d.minutes * 60000;
  if (!Number.isFinite(end) || end <= start)
    throw new Error("Choose a finish after the earliest start.");
  if (end - start < d.minutes * 60000)
    throw new Error("The visit must fit inside your time window.");
  return {
    service_ids: d.service_ids,
    area_id: d.area_id,
    job_description: d.job_description,
    preference: d.preference,
    experience: d.experience || 0,
    budget: d.budget || null,
    budget_unit: d.budget_unit || "total",
    budget_scope: d.budget_scope || "whole_job",
    starts_at: new Date(start).toISOString(),
    ends_at: new Date(end).toISOString(),
    ...(d.asap || d.flexible ? { duration_minutes: d.minutes } : {}),
  };
}
