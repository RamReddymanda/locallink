import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, CalendarDays, Search } from "lucide-react";
import { api } from "./api";
import { PortfolioPhotos } from "./PortfolioPhotos";
import { BookingReview, RatingSummary } from "./Reviews";

const estimateNotice =
  "The final amount may vary if the work or materials change. The professional must send a revised amount for your approval.";
const pending = ["requested", "awaiting_customer_approval"];
const labels = {
  awaiting_customer_approval: "Awaiting customer approval",
  slot_taken: "Slot taken",
  listing_under_review: "Listing awaiting reapproval",
  stale_quote: "The quote changed. Review the latest version.",
  terms_changed: "The offer changed. Review the updated terms.",
  offer_unavailable: "This offer is no longer available.",
};
const label = (value) => labels[value] || value?.replaceAll("_", " ");
const errorText = (error) =>
  label(error.response?.data?.detail?.code) ||
  (typeof error.message === "string"
    ? error.message
    : "Could not save your changes.");
const time = (value) =>
  new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " IST";
const toInstant = (value) => new Date(value + ":00+05:30").toISOString();
const localInput = (value) =>
  new Date(new Date(value).getTime() + 19800000).toISOString().slice(0, 16);
const actionKey = () => globalThis.crypto.randomUUID();

function useAreas(includeInactive = false) {
  const [areas, setAreas] = useState([]);
  const [error, setError] = useState("");
  const refresh = () =>
    api
      .get("/service-areas", { params: { include_inactive: includeInactive } })
      .then(({ data }) => setAreas(data))
      .catch((e) => setError(errorText(e)));
  useEffect(() => {
    refresh();
  }, []);
  return { areas, error, refresh };
}

export function LocalityAdmin() {
  const { areas, error, refresh } = useAreas(true);
  const [message, setMessage] = useState("");
  async function save(event, area) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setMessage("");
    try {
      const data = {
        locality: values.get("locality"),
        active: area ? values.has("active") : true,
      };
      if (area) await api.patch(`/admin/service-areas/${area.id}`, data);
      else {
        await api.post("/admin/service-areas", data);
        form.reset();
      }
      await refresh();
    } catch (e) {
      setMessage(errorText(e));
    }
  }
  return (
    <section className="panel">
      <h2>Warangal localities</h2>
      <form onSubmit={save}>
        <label>
          New locality
          <input name="locality" required maxLength={120} />
        </label>
        <button>Add locality</button>
      </form>
      {areas.map((area) => (
        <form
          key={area.id}
          onSubmit={(e) => save(e, area)}
          className="form-row"
        >
          <label>
            Locality
            <input
              name="locality"
              defaultValue={area.locality}
              required
              maxLength={120}
            />
          </label>
          <label>
            <input name="active" type="checkbox" defaultChecked={area.active} />{" "}
            Active
          </label>
          <button>Save locality</button>
        </form>
      ))}
      {(error || message) && (
        <p role="alert" className="error">
          {error || message}
        </p>
      )}
    </section>
  );
}

const emptyPrice = {
  title: "",
  kind: "quote_required",
  amount: "",
  visit_fee: "",
  price_scope: "whole_job",
  included_scope: "",
  exclusions: "",
  service_ids: [],
};
export function ListingBookingFields({
  areas,
  areaIds,
  setAreaIds,
  prices,
  setPrices,
  services,
}) {
  const update = (index, patch) =>
    setPrices(
      prices.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  return (
    <>
      <fieldset>
        <legend>Localities you serve</legend>
        {!areas.length && (
          <p>Ask an admin to add the Warangal localities you serve.</p>
        )}
        {areas.map((area) => (
          <label key={area.id}>
            <input
              type="checkbox"
              checked={areaIds.includes(area.id)}
              onChange={(e) =>
                setAreaIds(
                  e.target.checked
                    ? [...areaIds, area.id]
                    : areaIds.filter((id) => id !== area.id),
                )
              }
            />{" "}
            {area.locality}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Pricing options</legend>
        {!prices.length && <p>New requests will use custom estimates.</p>}
        {prices.map((price, index) => (
          <div key={index} className="booking-fields">
            <label>
              Option name
              <input
                required
                maxLength={120}
                value={price.title}
                onChange={(e) => update(index, { title: e.target.value })}
              />
            </label>
            <div className="form-row">
              <label>
                Pricing type
                <select
                  value={price.kind}
                  onChange={(e) => update(index, { kind: e.target.value })}
                >
                  <option value="hourly">Hourly</option>
                  <option value="fixed">Fixed service or package</option>
                  <option value="quote_required">Custom estimate</option>
                </select>
              </label>
              {price.kind === "quote_required" ? (
                <label>
                  Assessment fee in INR (optional)
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={price.visit_fee ?? ""}
                    onChange={(e) =>
                      update(index, { visit_fee: e.target.value })
                    }
                  />
                </label>
              ) : (
                <label>
                  Price in INR
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={price.amount ?? ""}
                    onChange={(e) => update(index, { amount: e.target.value })}
                  />
                </label>
              )}
              <label>
                Price covers
                <select
                  value={price.price_scope}
                  onChange={(e) =>
                    update(index, { price_scope: e.target.value })
                  }
                >
                  <option value="whole_job">Selected service</option>
                  <option value="labour">Labour only</option>
                  <option value="assessment">Assessment</option>
                  <option value="unspecified">Scope to be agreed</option>
                </select>
              </label>
            </div>
            {services.length > 0 && (
              <fieldset>
                <legend>
                  Applicable services (empty means all selected listing
                  services)
                </legend>
                {services.map((service) => (
                  <label key={service.id}>
                    <input
                      type="checkbox"
                      checked={price.service_ids.includes(service.id)}
                      onChange={(e) =>
                        update(index, {
                          service_ids: e.target.checked
                            ? [...price.service_ids, service.id]
                            : price.service_ids.filter(
                                (id) => id !== service.id,
                              ),
                        })
                      }
                    />{" "}
                    {service.name}
                  </label>
                ))}
              </fieldset>
            )}
            <label>
              Included work
              <textarea
                value={price.included_scope}
                maxLength={3000}
                onChange={(e) =>
                  update(index, { included_scope: e.target.value })
                }
              />
            </label>
            <label>
              Exclusions
              <textarea
                value={price.exclusions}
                maxLength={3000}
                onChange={(e) => update(index, { exclusions: e.target.value })}
              />
            </label>
            <button
              type="button"
              className="quiet"
              onClick={() => setPrices(prices.filter((_, i) => i !== index))}
            >
              Remove option
            </button>
          </div>
        ))}
        <button
          type="button"
          className="quiet"
          onClick={() => setPrices([...prices, { ...emptyPrice }])}
        >
          Add pricing option
        </button>
      </fieldset>
    </>
  );
}

export function CustomerBooking({
  catalog,
  ratings,
  onReviewSaved,
  openProfile,
}) {
  const { areas, error: areaError } = useAreas();
  const [error, setError] = useState("");
  const [serviceError, setServiceError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState(null);
  const [criteria, setCriteria] = useState(null);
  const [selected, setSelected] = useState(null);
  const [version, setVersion] = useState(0);
  const [initial] = useState(() => new URLSearchParams(location.search));
  const matchHeading = useRef(null);
  const requestHeading = useRef(null);
  useEffect(() => {
    if (selected) requestHeading.current?.focus();
    else if (results) matchHeading.current?.focus();
  }, [results, selected]);
  async function find(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (!values.getAll("service_ids").length) {
      setServiceError("Choose at least one service.");
      event.currentTarget.querySelector("[name=service_ids]")?.focus();
      return;
    }
    setServiceError("");
    const data = {
      service_ids: values.getAll("service_ids").map(Number),
      area_id: Number(values.get("area_id")),
      starts_at: toInstant(values.get("start")),
      ends_at: toInstant(values.get("end")),
      job_description: values.get("job_description"),
      quantity: Number(values.get("quantity")),
      budget: values.get("budget") || null,
      budget_unit: values.get("budget_unit"),
      budget_scope: values.get("budget_scope"),
      experience: Number(values.get("experience")),
      preference: values.get("preference"),
    };
    const url = new URL(location.href);
    for (const name of [
      "area_id",
      "start",
      "end",
      "quantity",
      "budget",
      "budget_unit",
      "budget_scope",
      "experience",
      "preference",
    ])
      url.searchParams.set(name, values.get(name));
    url.searchParams.delete("service_ids");
    for (const sid of data.service_ids)
      url.searchParams.append("service_ids", sid);
    history.replaceState(null, "", url);
    setBusy(true);
    setError("");
    setNotice("");
    setResults(null);
    setSelected(null);
    try {
      setResults((await api.post("/matches", data)).data);
      setCriteria(data);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function request() {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/bookings", {
        ...criteria,
        option_id: selected.id,
        offer_token: selected.offer_token || null,
        action_key: selected.action_key,
      });
      setNotice(`Request #${data.id} sent. Waiting for the professional.`);
      setSelected(null);
      setResults(null);
      setVersion(version + 1);
    } catch (e) {
      const updated = e.response?.data?.detail?.offer;
      if (updated) setSelected({ ...updated, action_key: actionKey() });
      else if (e.response?.status === 409) {
        setSelected(null);
        try {
          setResults((await api.post("/matches", criteria)).data);
        } catch {
          setResults(null);
        }
      }
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section
        className="panel"
        id="appointment"
        aria-labelledby="appointment-title"
        tabIndex={-1}
      >
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-mint text-pine">
            <CalendarDays size={21} aria-hidden="true" />
          </span>
          <div>
            <h2 id="appointment-title">Find an appointment</h2>
            <p className="text-sm">
              Choose your services, locality, and appointment time.
            </p>
          </div>
        </div>
        <form onSubmit={find}>
          <fieldset
            aria-describedby={
              serviceError ? "appointment-service-error" : undefined
            }
          >
            <legend>Services</legend>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-1.5">
              {catalog
                .flatMap((category) => category.services)
                .map((service) => (
                  <label
                    className="rounded-lg px-2 hover:bg-mint has-checked:bg-mint"
                    key={service.id}
                  >
                    <input
                      type="checkbox"
                      name="service_ids"
                      value={service.id}
                      defaultChecked={initial
                        .getAll("service_ids")
                        .includes(String(service.id))}
                      onChange={() => setServiceError("")}
                    />
                    {service.name}
                  </label>
                ))}
            </div>
            {!catalog.length && (
              <p className="text-sm">No services available.</p>
            )}
            {serviceError && (
              <p id="appointment-service-error" className="error" role="alert">
                {serviceError}
              </p>
            )}
          </fieldset>
          <label>
            Warangal locality
            <select
              name="area_id"
              required
              defaultValue={initial.get("area_id") || ""}
            >
              <option value="">Select locality</option>
              {areas.map((area) => (
                <option key={area.id} value={area.id}>
                  {area.locality}
                </option>
              ))}
            </select>
          </label>
          <label>
            Describe the work
            <textarea name="job_description" required maxLength={3000} />
          </label>
          <div className="form-row lg:grid-cols-3">
            <label>
              Start (IST)
              <input
                type="datetime-local"
                name="start"
                required
                defaultValue={initial.get("start") || ""}
              />
            </label>
            <label>
              End (IST)
              <input
                type="datetime-local"
                name="end"
                required
                defaultValue={initial.get("end") || ""}
              />
            </label>
            <label>
              Fixed service quantity
              <input
                name="quantity"
                type="number"
                min="1"
                max="100"
                defaultValue={initial.get("quantity") || 1}
                required
              />
            </label>
          </div>
          <details className="rounded-xl border border-line px-3">
            <summary>Budget, experience, and sorting</summary>
            <div className="form-row pb-3 lg:grid-cols-3">
              <label>
                Budget in INR (optional)
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  name="budget"
                  defaultValue={initial.get("budget") || ""}
                />
              </label>
              <label>
                Budget unit
                <select
                  name="budget_unit"
                  defaultValue={initial.get("budget_unit") || "total"}
                >
                  <option value="total">Total</option>
                  <option value="hour">Per hour</option>
                </select>
              </label>
              <label>
                Budget covers
                <select
                  name="budget_scope"
                  defaultValue={initial.get("budget_scope") || "whole_job"}
                >
                  <option value="whole_job">Whole job</option>
                  <option value="labour">Labour only</option>
                </select>
              </label>
              <label>
                Minimum experience
                <input
                  type="number"
                  name="experience"
                  min="0"
                  max="80"
                  defaultValue={initial.get("experience") || 0}
                />
              </label>
              <label>
                Sort by
                <select
                  name="preference"
                  defaultValue={initial.get("preference") || "price"}
                >
                  <option value="price">Lowest price</option>
                  <option value="experience">Most experience</option>
                </select>
              </label>
            </div>
          </details>
          <button
            className="sm:justify-self-start"
            disabled={busy || !catalog.length}
          >
            <Search size={17} aria-hidden="true" />
            {busy && !selected ? "Searching…" : "Find available professionals"}
          </button>
        </form>
        {(areaError || error) && (
          <p role="alert" className="error">
            {areaError || error}
          </p>
        )}
        {notice && (
          <p role="status" className="notice">
            {notice}
          </p>
        )}
        {results && (
          <>
            <h3 ref={matchHeading} tabIndex={-1}>
              Priced matches
            </h3>
            {!results.priced_matches.length && (
              <p>
                No priced matches meet these criteria. Try a different time,
                locality, or budget.
              </p>
            )}
            {results.priced_matches.map((row) => (
              <Offer
                key={row.id}
                row={row}
                rating={ratings[row.listing_id]}
                openProfile={openProfile}
                select={() => setSelected({ ...row, action_key: actionKey() })}
              />
            ))}
            {results.quote_required.length > 0 && (
              <h3>Price to be confirmed</h3>
            )}
            {results.quote_required.map((row) => (
              <Offer
                key={row.id}
                row={row}
                rating={ratings[row.listing_id]}
                openProfile={openProfile}
                select={
                  row.quote_reason === "custom_quote"
                    ? () => setSelected({ ...row, action_key: actionKey() })
                    : null
                }
              />
            ))}
          </>
        )}
        {selected && (
          <section className="booking-fields">
            <h3 ref={requestHeading} tabIndex={-1}>
              Review your request
            </h3>
            <Offer row={selected} />
            <p>
              The time is confirmed after the required approvals, subject to
              availability.
            </p>
            <button onClick={request} disabled={busy}>
              {busy
                ? "Sending…"
                : selected.quote_reason
                  ? "Send estimate request"
                  : "Send booking request"}
              <ArrowRight size={16} aria-hidden="true" />
            </button>{" "}
            <button
              className="quiet"
              disabled={busy}
              onClick={() => setSelected(null)}
            >
              Back to results
            </button>
          </section>
        )}
      </section>
      <BookingHistory
        role="customer"
        version={version}
        onReviewSaved={onReviewSaved}
      />
    </>
  );
}

function Offer({ row, select, rating, openProfile }) {
  return (
    <article className="booking-fields">
      <h4>
        {row.professional} · {row.title}
      </h4>
      <PortfolioPhotos photos={row.portfolio} title={row.listing_title} />
      {openProfile && (
        <p>
          <RatingSummary summary={rating ?? row.rating_summary} />{" "}
          <button
            className="quiet"
            type="button"
            onClick={() => openProfile(row.listing_id)}
          >
            View worker profile
          </button>
        </p>
      )}
      <p>
        {row.experience} years of experience · {time(row.starts_at)} –{" "}
        {time(row.ends_at)}
      </p>
      <p>
        {row.total !== null
          ? `₹${row.total}${row.amount_kind === "estimate" ? " estimated" : " total"}`
          : "Price to be quoted"}
        {row.kind === "hourly"
          ? ` · ₹${row.amount}/hour`
          : row.kind === "fixed"
            ? ` · ₹${row.amount} × ${row.quantity}`
            : ""}
      </p>
      {row.visit_fee && <p>Disclosed assessment fee ₹{row.visit_fee}</p>}
      {row.included_scope && <p>Includes {row.included_scope}</p>}
      {row.exclusions && <p>Excludes {row.exclusions}</p>}
      {row.amount_kind === "estimate" && row.total !== null && (
        <p>{estimateNotice}</p>
      )}
      {row.quote_reason === "incomparable_budget" && (
        <p>
          This price uses a different budget basis. Change your budget to
          compare it.
        </p>
      )}
      {row.quote_reason === "custom_quote" && (
        <p>Budget eligibility is unknown until the professional responds.</p>
      )}
      {select && (
        <button type="button" onClick={select}>
          {row.quote_reason ? "Request estimate" : "Review appointment"}
        </button>
      )}
    </article>
  );
}

export function ProfessionalBooking({ listings }) {
  const [calendar, setCalendar] = useState({ openings: [], reservations: [] });
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const refresh = () =>
    api
      .get("/professional/availability")
      .then(({ data }) => setCalendar(data))
      .catch((e) => setError(errorText(e)));
  useEffect(() => {
    refresh();
  }, []);
  async function change(data, id) {
    setBusy(true);
    setError("");
    try {
      if (id) await api.patch(`/professional/availability/${id}`, data);
      else await api.post("/professional/availability", data);
      setEditing(null);
      setVersion(version + 1);
      await refresh();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section
        className="panel"
        id="availability"
        tabIndex={-1}
        aria-labelledby="availability-title"
      >
        <h2 id="availability-title">Availability</h2>
        <form
          key={editing?.id || "new"}
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget,
              values = new FormData(form);
            if (
              await change(
                {
                  starts_at: toInstant(values.get("start")),
                  ends_at: toInstant(values.get("end")),
                  listing_ids: values.getAll("listing_ids").map(Number),
                  active: true,
                },
                editing?.id,
              )
            )
              form.reset();
          }}
        >
          <div className="form-row">
            <label>
              Opening start (IST)
              <input
                name="start"
                type="datetime-local"
                required
                defaultValue={editing ? localInput(editing.starts_at) : ""}
              />
            </label>
            <label>
              Opening end (IST)
              <input
                name="end"
                type="datetime-local"
                required
                defaultValue={editing ? localInput(editing.ends_at) : ""}
              />
            </label>
          </div>
          <fieldset>
            <legend>Skills for this opening</legend>
            {listings.map((listing) => (
              <label key={listing.id}>
                <input
                  type="checkbox"
                  name="listing_ids"
                  value={listing.id}
                  defaultChecked={editing?.listing_ids.includes(listing.id)}
                />{" "}
                {listing.title}
              </label>
            ))}
          </fieldset>
          <button disabled={busy || !listings.length}>
            {editing ? "Save and publish opening" : "Publish opening"}
          </button>
          {editing && (
            <button
              type="button"
              className="quiet"
              onClick={() => setEditing(null)}
            >
              Cancel edit
            </button>
          )}
        </form>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <h3>Published and paused openings</h3>
        {calendar.openings.map((window) => (
          <article className="booking-fields" key={window.id}>
            <p>
              {time(window.starts_at)} – {time(window.ends_at)} ·{" "}
              {window.active ? "Published" : "Paused"}
            </p>
            <p>
              {listings
                .filter((item) => window.listing_ids.includes(item.id))
                .map((item) => item.title)
                .join(", ")}
            </p>
            <button
              className="quiet"
              onClick={() => setEditing(window)}
              disabled={busy}
            >
              Edit opening
            </button>{" "}
            <button
              className="quiet"
              onClick={() =>
                change({ ...window, active: !window.active }, window.id)
              }
              disabled={busy}
            >
              {window.active ? "Pause" : "Resume"}
            </button>
          </article>
        ))}
        <h3>Reserved appointments</h3>
        {!calendar.reservations.length && <p>No upcoming reservations.</p>}
        {calendar.reservations.map((row) => (
          <p key={row.booking_id}>
            #{row.booking_id} · {time(row.starts_at)} – {time(row.ends_at)}
          </p>
        ))}
      </section>
      <BookingHistory
        role="professional"
        version={version}
        onChange={refresh}
      />
    </>
  );
}

function BookingHistory({ role, version, onChange, onReviewSaved }) {
  const [rows, setRows] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  const [noteOffset, setNoteOffset] = useState(0);
  const [detail, setDetail] = useState(null);
  const [focused, setFocused] = useState(null);
  async function refresh() {
    const [bookings, notes, booking] = await Promise.all([
      api.get("/bookings", { params: { role, offset } }),
      api.get("/notifications", { params: { offset: noteOffset } }),
      focused ? api.get(`/bookings/${focused}`) : null,
    ]);
    setRows(bookings.data);
    setNotifications(notes.data);
    setDetail(booking?.data || null);
  }
  useEffect(() => {
    const update = () => {
      if (!document.hidden) refresh().catch((e) => setError(errorText(e)));
    };
    update();
    const timer = setInterval(update, 15000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [role, version, offset, noteOffset, focused]);
  return (
    <section
      className="panel"
      id="bookings"
      aria-labelledby="bookings-title"
      tabIndex={-1}
    >
      <h2 id="bookings-title">
        {role === "customer" ? "Your bookings" : "Incoming requests and jobs"}
      </h2>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!rows.length && <p className="empty">No bookings on this page.</p>}
      <div className="flex flex-wrap gap-2">
        {rows.map((row) => (
          <button
            className="quiet"
            key={row.id}
            onClick={() => setFocused(row.id)}
          >
            #{row.id} · {row.terms.listing_title} · {label(row.status)}
          </button>
        ))}
      </div>
      <nav aria-label="Booking pages">
        {offset > 0 && (
          <button className="quiet" onClick={() => setOffset(offset - 25)}>
            Previous bookings
          </button>
        )}
        {rows.length === 25 && (
          <button className="quiet" onClick={() => setOffset(offset + 25)}>
            Next bookings
          </button>
        )}
      </nav>
      {detail && (
        <BookingDetail
          key={detail.id}
          row={detail}
          onReviewSaved={async (review) => {
            setDetail((current) =>
              current?.id === detail.id
                ? { ...current, customer_review: review }
                : current,
            );
            await onReviewSaved?.();
          }}
          refresh={async () => {
            await refresh();
            await onChange?.();
          }}
        />
      )}
      <h3>Notifications</h3>
      {!notifications.length && <p>No notifications on this page.</p>}
      {notifications.map((note) => (
        <article className="booking-fields" key={note.id}>
          <p>
            Booking #{note.booking_id} · {label(note.kind)}{" "}
            {note.detail.reason ? `· ${label(note.detail.reason)}` : ""}
          </p>
          <button className="quiet" onClick={() => setFocused(note.booking_id)}>
            View booking
          </button>{" "}
          {!note.read && (
            <button
              className="quiet"
              onClick={async () => {
                try {
                  await api.post(`/notifications/${note.id}/read`);
                  await refresh();
                } catch (e) {
                  setError(errorText(e));
                }
              }}
            >
              Mark read
            </button>
          )}
        </article>
      ))}
      <nav aria-label="Notification pages">
        {noteOffset > 0 && (
          <button
            className="quiet"
            onClick={() => setNoteOffset(noteOffset - 25)}
          >
            Previous notifications
          </button>
        )}
        {notifications.length === 25 && (
          <button
            className="quiet"
            onClick={() => setNoteOffset(noteOffset + 25)}
          >
            Next notifications
          </button>
        )}
      </nav>
    </section>
  );
}

function BookingDetail({ row, refresh, onReviewSaved }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [budget, setBudget] = useState(false);
  const retries = useRef(new Map());
  const customer = row.view_as === "customer";
  const unconfirmed = pending.includes(row.status);
  const blocked = unconfirmed && row.listing_status !== "approved";
  const proposal = row.quotes.find(
    (quote) => quote.revision === row.proposed_revision,
  );
  const accepted = row.quotes.find(
    (quote) => quote.revision === row.accepted_revision,
  );
  const criteria = row.terms.criteria;
  const hourlyLine =
    proposal?.lines.length === 1 && proposal.lines[0].unit === "hour"
      ? proposal.lines[0]
      : null;
  const comparison =
    proposal?.terms.price_scope === criteria.budget_scope
      ? criteria.budget_unit === "hour"
        ? hourlyLine?.unit_price
        : proposal?.total
      : null;
  const confirmBudget =
    proposal &&
    criteria.budget &&
    (comparison == null || Number(comparison) > Number(criteria.budget));
  useEffect(() => {
    setBudget(false);
  }, [proposal?.revision]);
  async function send(path, data = {}) {
    setBusy(true);
    setError("");
    const signature = JSON.stringify([path, data]);
    const key = retries.current.get(signature) || actionKey();
    retries.current.set(signature, key);
    try {
      await api.post(`/bookings/${row.id}/${path}`, {
        ...data,
        action_key: key,
      });
      retries.current.delete(signature);
      await refresh();
    } catch (e) {
      if (e.response && e.response.status < 500)
        retries.current.delete(signature);
      setError(errorText(e));
      if (e.response?.status === 409) await refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  const beforeStart = Date.now() < Date.parse(row.starts_at);
  return (
    <article className="booking-fields">
      <h3>
        Booking #{row.id} · {row.terms.listing_title}
      </h3>
      <p className="tag" role="status" data-status={row.status}>
        {label(row.status)}
        {row.reason && ` · ${label(row.reason)}`}
      </p>
      <p>
        {customer ? row.terms.professional : row.customer} ·{" "}
        {row.terms.location.locality}
      </p>
      <p>
        {time(row.starts_at)} – {time(row.ends_at)}
      </p>
      <p>{row.terms.job_description}</p>
      {row.terms.total != null && (
        <p>
          Submitted{" "}
          {row.terms.amount_kind === "estimate" ? "estimate" : "price"} ₹
          {row.terms.total}
        </p>
      )}
      {criteria.budget && (
        <p>
          Customer budget ₹{criteria.budget}{" "}
          {criteria.budget_unit === "hour" ? "per hour" : "total"} ·{" "}
          {label(criteria.budget_scope)}
        </p>
      )}
      {unconfirmed && (
        <p>
          Respond by {time(row.expires_at)}. Confirmation depends on
          availability.
        </p>
      )}
      {blocked && (
        <p>The listing is awaiting approval. Confirmation is paused.</p>
      )}
      {row.final_status && <p>Final amount {label(row.final_status)}</p>}
      {row.work_summary && <p>{row.work_summary}</p>}
      {customer && row.status === "completed" && (
        <BookingReview
          bookingId={row.id}
          review={row.customer_review}
          onSaved={onReviewSaved}
          refresh={refresh}
        />
      )}
      {accepted && (
        <Quote quote={accepted} heading="Previously approved terms" />
      )}
      {proposal && <Quote quote={proposal} heading="Current proposal" />}
      {proposal && customer && (
        <>
          {confirmBudget && (
            <label>
              <input
                type="checkbox"
                checked={budget}
                onChange={(e) => setBudget(e.target.checked)}
              />{" "}
              I approve this amount and the change to my budget or pricing
              basis.
            </label>
          )}
          <button
            disabled={busy || blocked || (confirmBudget && !budget)}
            onClick={() =>
              send(`quotes/${proposal.revision}/approve`, {
                acknowledge_budget_change: budget,
              })
            }
          >
            Approve quote
          </button>{" "}
          <button
            className="quiet"
            disabled={busy}
            onClick={() => send(`quotes/${proposal.revision}/reject`)}
          >
            Decline quote
          </button>
        </>
      )}
      {!customer && unconfirmed && (
        <>
          {row.status === "requested" && accepted && (
            <button disabled={busy || blocked} onClick={() => send("accept")}>
              Accept at submitted price
            </button>
          )}{" "}
          <button
            className="quiet"
            disabled={busy}
            onClick={() => send("decline")}
          >
            Decline request
          </button>
        </>
      )}
      {!customer &&
        (unconfirmed ||
          row.status === "confirmed" ||
          (row.status === "completed" && row.final_status !== "approved")) && (
          <QuoteForm
            key={`${row.status}-${proposal?.revision || ""}`}
            busy={busy}
            visitFee={unconfirmed ? row.terms.visit_fee : null}
            onSubmit={(draft) =>
              send("quotes", {
                ...draft,
                purpose: unconfirmed
                  ? "initial"
                  : row.status === "confirmed"
                    ? "adjustment"
                    : "final",
              })
            }
          />
        )}
      {!customer && row.status === "confirmed" && !beforeStart && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send("complete", {
              work_summary: new FormData(event.currentTarget).get("summary"),
              accepted_revision: row.accepted_revision,
            });
          }}
        >
          <label>
            Work completed
            <textarea name="summary" required maxLength={3000} />
          </label>
          <button disabled={busy}>Record completion</button>
        </form>
      )}
      {!customer && row.status === "confirmed" && !beforeStart && (
        <QuoteForm
          completion
          busy={busy}
          onSubmit={(draft, work_summary) =>
            send("complete", {
              work_summary,
              accepted_revision: row.accepted_revision,
              final_quote: draft,
            })
          }
        />
      )}
      {beforeStart && (unconfirmed || row.status === "confirmed") && (
        <button
          className="quiet"
          disabled={busy}
          onClick={() => send("cancel")}
        >
          Cancel {unconfirmed ? "request" : "booking"}
        </button>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {row.quotes.length > 0 && (
        <details>
          <summary>Price history</summary>
          {row.quotes.map((quote) => (
            <Quote
              key={quote.revision}
              quote={quote}
              heading={label(quote.purpose)}
            />
          ))}
        </details>
      )}
      {row.history?.length > 0 && (
        <details>
          <summary>Booking history</summary>
          <ul>
            {row.history.map((event, i) => (
              <li key={i}>
                {time(event.created_at)} · {label(event.kind)}
                {event.detail.reason && ` · ${label(event.detail.reason)}`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

function Quote({ quote, heading }) {
  return (
    <section className="booking-fields">
      <h4>
        {heading} · ₹{quote.total}
      </h4>
      <p>
        Revision {quote.revision} · {label(quote.status)} ·{" "}
        {label(quote.terms.price_scope)}
      </p>
      {quote.terms.included_scope && (
        <p>Includes {quote.terms.included_scope}</p>
      )}
      {quote.terms.exclusions && <p>Excludes {quote.terms.exclusions}</p>}
      <ul>
        {quote.lines.map((line, i) => (
          <li key={i}>
            {line.description} · {line.quantity}{" "}
            {line.unit === "hour" ? "minutes" : label(line.unit)} · ₹
            {line.total}
          </li>
        ))}
      </ul>
      {quote.terms.amount_kind === "estimate" && <p>{estimateNotice}</p>}
    </section>
  );
}

export function QuoteForm({ busy, onSubmit, visitFee, completion = false }) {
  const [count, setCount] = useState(1);
  return (
    <details>
      <summary>
        {completion
          ? "Record completion with a changed amount"
          : "Send an estimate"}
      </summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          const lines = Array.from({ length: count }, (_, i) => ({
            description: values.get(`description-${i}`),
            unit: values.get(`unit-${i}`),
            quantity: Number(values.get(`quantity-${i}`)),
            unit_price: values.get(`price-${i}`),
          }));
          const draft = {
            lines,
            price_scope: values.get("scope"),
            included_scope: values.get("includes"),
            exclusions: values.get("excludes"),
            visit_fee_included: visitFee
              ? values.get("fee") === "included"
              : null,
          };
          onSubmit(draft, values.get("summary"));
        }}
      >
        {completion && (
          <label>
            Work completed
            <textarea name="summary" required maxLength={3000} />
          </label>
        )}
        {Array.from({ length: count }, (_, i) => (
          <fieldset key={i}>
            <legend>Line {i + 1}</legend>
            <label>
              Work or material
              <input name={`description-${i}`} required maxLength={300} />
            </label>
            <div className="form-row">
              <label>
                Unit
                <select name={`unit-${i}`}>
                  <option value="item">Item</option>
                  <option value="hour">Hour (quantity in minutes)</option>
                  <option value="fee">Fee</option>
                </select>
              </label>
              <label>
                Quantity
                <input
                  name={`quantity-${i}`}
                  required
                  type="number"
                  min="1"
                  max="10000"
                  defaultValue="1"
                />
              </label>
              <label>
                Unit price in INR
                <input
                  name={`price-${i}`}
                  required
                  type="number"
                  min="0"
                  max="99999999"
                  step="0.01"
                />
              </label>
            </div>
          </fieldset>
        ))}
        <button
          type="button"
          className="quiet"
          disabled={count >= 50}
          onClick={() => setCount(count + 1)}
        >
          Add line
        </button>{" "}
        {count > 1 && (
          <button
            type="button"
            className="quiet"
            onClick={() => setCount(count - 1)}
          >
            Remove last line
          </button>
        )}
        <label>
          Price covers
          <select name="scope">
            <option value="whole_job">Whole job</option>
            <option value="labour">Labour only</option>
          </select>
        </label>
        <label>
          Included work
          <textarea name="includes" required maxLength={3000} />
        </label>
        <label>
          Exclusions
          <textarea name="excludes" maxLength={3000} />
        </label>
        {visitFee && (
          <label>
            Assessment fee ₹{visitFee}
            <select name="fee">
              <option value="included">Already included in lines</option>
              <option value="add">Add to estimate</option>
            </select>
          </label>
        )}
        <button disabled={busy}>
          {completion
            ? "Complete and propose final price"
            : "Send estimate for approval"}
        </button>
      </form>
    </details>
  );
}
