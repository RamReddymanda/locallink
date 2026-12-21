import { normalize, promptFor } from "./chatLanguage.js";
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
  return (" " + text.replace(/[^\p{L}\p{M}\d]+/gu, " ") + " ").includes(
    " " +
      name
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\d]+/gu, " ")
        .trim() +
      " ",
  );
}
// Only exact consent to an already displayed proposal can send a request.
export function approvesOffer(text) {
  return /^(?:yes[ ,]+)?(?:book it|send (?:the )?(?:booking )?request|confirm booking|book (?:cheyyi|cheyi|cheyandi|cheyyandi)|బుక్ (?:చేయండి|చెయ్యండి|చెయ్యి|చేయి))[.!।]?$/i.test(
    text.trim(),
  );
}

export function interpret(
  message,
  services,
  areas,
  now = new Date(),
  draft = {},
) {
  const text = normalize(message);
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
    mentioned(text, normalize(a.locality.replace(/ \(fictional\)$/i, ""))),
  );
  if (places.length) patch.area_id = places.length === 1 ? places[0].id : null;
  if (
    /\b(asap|as so+n as possible|urgent(?:ly)?|right now|earliest|soonest|immediately|as soon as you can)\b/.test(
      text,
    )
  ) {
    patch.asap = true;
    patch.flexible = false;
    patch.period = "";
    patch.preference = "earliest";
    patch.date = "";
    patch.clock = "";
  }
  if (/nearest|closest|near me/.test(text)) patch.preference = "nearest";
  if (/cheapest|lowest (price|cost)|least expensive/.test(text))
    patch.preference = "price";
  if (/most experience|highly experienced/.test(text))
    patch.preference = "experience";
  const years = text.match(/(\d+)\+?\s*(years?|yrs?)\b/);
  if (years) patch.experience = Number(years[1]);
  const hourly = /\b(?:per |an |\/\s*)(?:hour|hr)\b|\/\s*(hour|hr)\b/.test(
    text,
  );
  const total = /\b(total|whole job|whole visit|overall)\b/.test(text);
  const amounts = text.replace(/(\d),(?=\d{3}\b)/g, "$1");
  const cap =
    amounts.match(
      /(?:₹|\brs\.?|\binr|budget(?: is| of| to)?|up to|under|max(?:imum)?|at most|per hour|total)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:rupees|inr|rs\b|per hour|total|\/hr|\/hour)/,
    ) ||
    (draft.needAmount && amounts.match(/^(\d+(?:\.\d+)?)$/));
  if (cap) {
    patch.budget = cap[1] || cap[2];
    patch.needAmount = false;
    patch.budget_scope = /labou?r/.test(text)
      ? "labour"
      : draft.budget_scope || "whole_job";
    patch.budget_unit = hourly
      ? "hour"
      : total || /labou?r/.test(text)
        ? "total"
        : draft.budget_unit || "";
  } else if (/no budget|remove (the )?budget/.test(text)) {
    patch.budget = null;
    patch.needAmount = false;
    patch.budget_unit = "";
    patch.budget_scope = "whole_job";
  } else if (/budget|rupees|₹|under|up to/.test(text)) {
    patch.needAmount = true;
  } else if (draft.budget && (hourly || total))
    patch.budget_unit = hourly ? "hour" : "total";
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
  const period = text.match(/\b(morning|afternoon|evening|night)\b/)?.[1];
  if (period) patch.period = period;
  const withPeriod = (n, p) => n + (p === "morning" ? "am" : "pm");
  let source = text.replace(
    /\b(morning|afternoon|evening|night)\s+(?:at )?(\d{1,2}(?::[0-5]\d)?)(?![\d:]|\s*(?:am|pm|a\.m|p\.m|hours?|minutes?))/g,
    (_, p, n) => withPeriod(n, p),
  );
  source = source.replace(
    /\b(\d{1,2})\s+(morning|afternoon|evening|night)\b/g,
    (_, n, p) => withPeriod(n, p),
  );
  const short = text.match(
    /^(?:(?:make it|change (?:it )?to|at|start at) )?(\d{1,2})(?: at| instead| గంటలకు)?[.!]?$/,
  );
  if (draft.period && !cap) {
    if (short) source = withPeriod(short[1], draft.period);
    else
      source = source.replace(
        /\b(start at|make it|change it to) (\d{1,2})(?=,|$)/,
        (_, prefix, n) => prefix + " " + withPeriod(n, draft.period),
      );
  }
  // An explicit 24-hour clock needs no AM/PM. Don't guess an unqualified hour.
  source = source.replace(
    /\b(00|1[3-9]|2[0-3]):([0-5]\d)\b(?!\s*(?:am|pm))/g,
    (_, h, m) => (Number(h) % 12 || 12) + ":" + m + (h === "00" ? "am" : "pm"),
  );
  const normalized = source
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
    (/\b\d{1,2}\s*(?:-|–|to)\s*\d{1,2}\s*(?:am|pm)\b/.test(normalized) ||
      /(?:am|pm)\s*(?:-|–|to)\s*\d{1,2}\b/.test(normalized))
  ) {
    // "9 to 12 pm" has an ambiguous start. Don't silently book at noon.
    patch.asap = false;
    patch.clock = "";
  } else if (
    times.length > 2 ||
    times.some((t) => +t[1] < 1 || +t[1] > 12) ||
    (period && !times.length) ||
    (!times.length && short && !cap)
  ) {
    patch.clock = "";
    patch.asap = false;
  } else if (times.length) {
    const start = clock(times[0]);
    patch.period = times[0][3] === "am" ? "morning" : "afternoon";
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
  if (patch.asap === false && draft.asap && !patch.preference)
    patch.preference = "";
  return patch;
}

export function nextQuestion(d) {
  if (!d.service_ids?.length) return "service";
  if (!d.area_id) return "area";
  if (!d.asap && (!d.date || !d.clock)) return "time";
  if (!d.asap && d.flexible && !d.until) return "end";
  if (d.needAmount) return "budget";
  if (d.budget && !d.budget_unit) return "unit";
  if (!d.preference) return "preference";
  if (!Number.isInteger(d.minutes) || d.minutes < 1 || d.minutes > 1440)
    return "duration";
  return "";
}
export function missing(d) {
  return promptFor(nextQuestion(d));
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
