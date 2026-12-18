import React, { useState } from "react";
import { Button } from "../ui";
import { time } from "./ProfessionalCard";

const dateInIndia = (value) =>
  new Date(new Date(value).getTime() + 19800000).toISOString().slice(0, 10);
function shift(day, n) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const dayLabel = (day, options) =>
  new Date(day + "T00:00:00Z").toLocaleDateString("en-IN", {
    ...options,
    timeZone: "UTC",
  });
function onDay(row, day) {
  return (
    row.starts_at &&
    Date.parse(row.starts_at) < Date.parse(shift(day, 1) + "T00:00:00+05:30") &&
    Date.parse(row.ends_at) > Date.parse(day + "T00:00:00+05:30")
  );
}

export function WorkCalendar({
  initialDay,
  calendar,
  listings,
  busy,
  edit,
  change,
}) {
  const today = dateInIndia(Date.now());
  const [selected, select] = useState(initialDay || today);
  const monday = shift(selected, -((new Date(selected).getUTCDay() + 6) % 7));
  const openings = calendar.openings.filter((o) => onDay(o, selected));
  const booked = calendar.reservations.filter((o) => onDay(o, selected));
  return (
    <section className="space-y-4" aria-label="Work calendar">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3>Work calendar</h3>
        <input
          className="max-w-44"
          type="date"
          aria-label="Calendar date (IST)"
          value={selected}
          onChange={(e) => {
            if (e.target.value) select(e.target.value);
          }}
        />
      </div>
      <div className="flex items-center justify-between gap-1">
        <Button
          quiet
          onClick={() => select(shift(selected, -7))}
          aria-label="Previous week"
        >
          ←
        </Button>
        <Button quiet onClick={() => select(today)}>
          Today
        </Button>
        <Button
          quiet
          onClick={() => select(shift(selected, 7))}
          aria-label="Next week"
        >
          →
        </Button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 7 }, (_, i) => {
          const day = shift(monday, i);
          const free = calendar.openings.some(
            (o) => onDay(o, day) && o.free_slots.length,
          );
          const reserved = calendar.reservations.some((o) => onDay(o, day));
          return (
            <button
              type="button"
              key={day}
              aria-pressed={selected === day}
              aria-label={[day, free && "Available", reserved && "Booked"]
                .filter(Boolean)
                .join(", ")}
              className="calendar-day"
              onClick={() => select(day)}
            >
              <span>{dayLabel(day, { weekday: "short" })}</span>
              <strong>{Number(day.slice(-2))}</strong>
              <span className="flex h-2 gap-1">
                {free && <i className="size-2 rounded-full bg-emerald-400" />}
                {reserved && (
                  <i className="size-2 rounded-full bg-orange-400" />
                )}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2 text-xs font-bold">
        <span className="size-2 rounded-full bg-emerald-400" /> Available{" "}
        <span className="ml-3 size-2 rounded-full bg-orange-400" /> Booked
      </div>
      <h4 aria-live="polite">
        {dayLabel(selected, { dateStyle: "full" })} · IST
      </h4>
      {booked.map((r) => (
        <p className="rounded-xl bg-orange-50 p-3 text-sm" key={r.booking_id}>
          <strong>Booked · #{r.booking_id}</strong>
          <br />
          {time(r.starts_at)} – {time(r.ends_at)}
        </p>
      ))}
      {!openings.length && !booked.length && (
        <p className="empty">No openings or reservations for this day.</p>
      )}
      {openings.map((o) => (
        <article key={o.id} className="booking-fields">
          <strong>
            {o.active ? "Published" : "Paused"} ·{" "}
            {listings
              .filter((l) => o.listing_ids.includes(l.id))
              .map((l) => l.title)
              .join(", ")}
          </strong>
          <p>
            {time(o.starts_at)} – {time(o.ends_at)}
          </p>
          {o.active &&
            (o.free_slots.length ? (
              o.free_slots.map((f) => (
                <p
                  key={f.starts_at}
                  className="rounded-lg bg-mint p-2 text-pine"
                >
                  Available · {time(f.starts_at)} – {time(f.ends_at)}
                </p>
              ))
            ) : (
              <p>No remaining time</p>
            ))}
          <div className="flex flex-wrap gap-2">
            <Button quiet disabled={busy} onClick={() => edit(o)}>
              Edit opening
            </Button>
            <Button
              quiet
              disabled={busy}
              onClick={() =>
                change(
                  {
                    starts_at: o.starts_at,
                    ends_at: o.ends_at,
                    listing_ids: o.listing_ids,
                    active: !o.active,
                  },
                  o.id,
                )
              }
            >
              {o.active ? "Pause" : "Resume"}
            </Button>
          </div>
        </article>
      ))}
    </section>
  );
}
