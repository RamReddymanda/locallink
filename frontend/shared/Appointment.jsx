import React, { useEffect, useRef, useState } from "react";
import { Address, Locate, validAddress } from "./VisitLocation";
import { api } from "./api";
import { Alert, Button } from "./components/ui";
import { Section } from "./components/layout";
import {
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { toast } from "./Shell";
import { errorText, actionKey, useAreas } from "./bookingUtils";
import { VisitSettings } from "./components/booking/VisitSettings";
import { criteriaFor } from "./chat";
import { ArrowRight, CalendarDays, Search } from "lucide-react";
import { BookingChat } from "./BookingChat";
import { BookingSummary } from "./components/booking/BookingSummary";
import {
  ProfessionalCard as Offer,
  time,
} from "./components/booking/ProfessionalCard";
import { BookingCriteria } from "./components/booking/BookingCriteria";
import { WorkerProfile } from "./Reviews";
export default function Appointment({ catalog, ratings }) {
  const navigate = useNavigate(),
    { step, "*": profile } = useParams(),
    { search } = useLocation();
  const openProfile = (id) => navigate("/book/results/" + id + search);
  const booked = (id) => {
    toast("Request sent");
    navigate("/bookings/" + id, { replace: true });
  };
  const choose = (row) => {
    setSelected({ ...row, action_key: actionKey() });
    navigate("/book/review" + search);
  };
  const { areas, error: areaError } = useAreas();
  const [error, setError] = useState("");
  const [serviceError, setServiceError] = useState("");
  const [hasJob, setHasJob] = useState(false);
  const schedule = step === "schedule";
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState(null);
  const [criteria, setCriteria] = useState(null);
  const [autoKey, setAutoKey] = useState(null);
  const services = catalog.flatMap((category) => category.services);
  const [selected, setSelected] = useState(null);

  const [initial] = useState(() => new URLSearchParams(location.search));
  const [areaId, setAreaId] = useState(initial.get("area_id") || "");
  const [address, setAddress] = useState("");
  function pickArea(id) {
    setAreaId(id);
    if (
      visit.preference === "nearest" &&
      !areas.find((a) => a.id === Number(id))?.centre
    )
      setVisit({ ...visit, preference: "" });
    setAddress("");
  }
  const visitArea = areas.find((a) => a.id === Number(areaId));
  const addressField = (
    <Address
      value={address}
      onChange={setAddress}
      area={visitArea}
      busy={busy}
    />
  );
  const [visit, setVisit] = useState(() => {
    const start = initial.get("start") || "";
    const length =
      start && initial.get("end")
        ? (Date.parse(initial.get("end") + "+05:30") -
            Date.parse(start + "+05:30")) /
          60000
        : 60;
    return {
      date: initial.get("date") || start.slice(0, 10),
      clock: initial.get("clock") || start.slice(11, 16),
      flexible: initial.get("flexible") === "true",
      until: initial.get("until") || "",
      endDate: initial.get("endDate") || "",
      asap: initial.get("asap") === "true",
      minutes: Number(initial.get("minutes")) || length || 60,
      preference: initial.get("preference") || "",
    };
  });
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
    if (!schedule) {
      setHasJob(true);
      navigate("/book/schedule" + search);
      return;
    }
    let data;
    try {
      data = {
        ...criteriaFor({
          ...visit,
          service_ids: values.getAll("service_ids").map(Number),
          area_id: Number(values.get("area_id")),
          job_description: values.get("job_description"),
          budget: values.get("budget"),
          budget_unit: values.get("budget_unit"),
          budget_scope: values.get("budget_scope"),
          experience: Number(values.get("experience")),
          preference:
            visit.preference || (visitArea?.centre ? "nearest" : "price"),
        }),
        quantity: Number(values.get("quantity")),
      };
    } catch (e) {
      setError(e.message);
      return;
    }
    const url = new URL(location.href);
    for (const name of [
      "area_id",
      "minutes",
      "quantity",
      "budget",
      "budget_unit",
      "budget_scope",
      "experience",
      "preference",
    ])
      url.searchParams.set(name, values.get(name));
    for (const name of ["start", "end"]) url.searchParams.delete(name);
    for (const name of [
      "date",
      "clock",
      "asap",
      "flexible",
      "until",
      "endDate",
    ])
      url.searchParams.set(name, visit[name] || "");
    url.searchParams.delete("service_ids");
    for (const sid of data.service_ids)
      url.searchParams.append("service_ids", sid);

    setBusy(true);
    setError("");
    setResults(null);
    setSelected(null);
    try {
      setResults((await api.post("/matches", data)).data);
      navigate("/book/results" + url.search);
      setCriteria(data);
      setAutoKey(values.get("preference") ? actionKey() : null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function request(choice = selected, method = "manual") {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/bookings", {
        ...criteria,
        visit_address: address.trim(),
        duration_minutes: undefined,
        starts_at: choice.starts_at,
        ends_at: choice.ends_at,
        option_id: choice.id,
        offer_token: choice.offer_token || null,
        action_key: choice.action_key,
        method,
      });
      booked(data.id);
    } catch (e) {
      const updated = e.response?.data?.detail?.offer;
      if (updated && method === "manual")
        setSelected({ ...updated, action_key: actionKey() });
      else if (e.response?.status === 409) {
        setSelected(null);
        try {
          setResults((await api.post("/matches", criteria)).data);
          if (autoKey) setAutoKey(actionKey());
          navigate("/book/results" + search, { replace: true });
        } catch {
          setResults(null);
        }
      }
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (step === "chat")
    return (
      <>
        <Alert error>{areaError}</Alert>
        <BookingChat services={services} areas={areas} onBooked={booked} />
      </>
    );
  if (
    step !== "appointment" &&
    !(schedule && hasJob) &&
    !(step === "results" && results) &&
    !(step === "review" && selected)
  )
    return <Navigate replace to={"/book/appointment" + search} />;
  return (
    <>
      {" "}
      <Section id="appointment" aria-label="Appointment" tabIndex={-1}>
        <div hidden={step !== "appointment" && !schedule}>
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
              <CalendarDays size={21} aria-hidden="true" />
            </span>
            <div>
              <h2 id="appointment-title">
                {schedule ? "Schedule your visit" : "What do you need?"}
              </h2>
              <p className="text-sm">
                {schedule
                  ? "2 of 2 · Choose a time and set your preferences."
                  : "1 of 2 · Select services and describe the job."}
              </p>
            </div>
          </div>
          <form
            onSubmit={find}
            onChange={() => {
              setError("");
              setSelected(null);
              setResults(null);
            }}
          >
            <div hidden={schedule}>
              <div className="grid gap-4">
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
                          className="rounded-lg px-2 hover:bg-brand-soft has-checked:bg-brand-soft"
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
                    <p
                      id="appointment-service-error"
                      className="error"
                      role="alert"
                    >
                      {serviceError}
                    </p>
                  )}
                </fieldset>
                {!schedule && step === "appointment" && (
                  <Locate key={areaId} areas={areas} onPick={pickArea} />
                )}
                <label>
                  Warangal locality
                  <select
                    key={areas.length}
                    name="area_id"
                    required
                    value={areaId}
                    onChange={(e) => pickArea(e.target.value)}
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
              </div>
            </div>
            <fieldset
              disabled={!schedule}
              hidden={!schedule}
              className="border-0 p-0"
            >
              <VisitSettings
                values={visit}
                manual
                nearby={!!visitArea?.centre}
                onEdit={(patch) => setVisit({ ...visit, ...patch })}
              />
              <div className="form-row">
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
                  <BookingCriteria values={Object.fromEntries(initial)} />
                </div>
              </details>
            </fieldset>
            <Button
              className="sticky-action"
              disabled={busy || !catalog.length}
            >
              <Search size={17} aria-hidden="true" />
              {!schedule
                ? "Continue to scheduling"
                : busy && !selected
                  ? "Searching…"
                  : "Find available professionals"}
            </Button>
          </form>
        </div>
        <Alert error>{areaError || error}</Alert>
        {step === "results" && profile && (
          <WorkerProfile key={profile} listingId={profile} />
        )}
        {step === "results" && !profile && results && (
          <>
            <Button quiet onClick={() => navigate(-1)}>
              Edit appointment
            </Button>
            <h3 ref={matchHeading} tabIndex={-1}>
              Priced matches ({results.priced_matches.length})
            </h3>
            <p>
              {visitArea?.locality} ·{" "}
              {criteria.preference === "nearest"
                ? "Nearest work areas first. Unknown distances follow known distances."
                : "Only professionals covering this locality."}
            </p>
            {criteria?.duration_minutes && (
              <p className="text-sm">
                Showing {criteria.duration_minutes}-minute visits between{" "}
                {time(criteria.starts_at)} and {time(criteria.ends_at)}.
              </p>
            )}
            {autoKey &&
              results.priced_matches.length > 0 &&
              step === "results" && (
                <BookingSummary
                  {...{ services, areas, criteria, busy, addressField }}
                  invalidAddress={!validAddress(address)}
                  row={results.priced_matches[0]}
                  send={() =>
                    request(
                      { ...results.priced_matches[0], action_key: autoKey },
                      "auto",
                    )
                  }
                />
              )}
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
                select={() => choose(row)}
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
                  row.quote_reason === "custom_quote" ? () => choose(row) : null
                }
              />
            ))}
          </>
        )}
        {step === "review" && selected && (
          <section className="booking-fields">
            <h3 ref={requestHeading} tabIndex={-1}>
              Review your request
            </h3>
            <Offer row={selected} />
            <p>{criteria.job_description}</p>
            <p>
              The time is confirmed after the required approvals, subject to
              availability.
            </p>
            {addressField}
            <Button
              onClick={() => request()}
              disabled={busy || !validAddress(address)}
            >
              {busy
                ? "Sending…"
                : selected.quote_reason
                  ? "Send estimate request"
                  : "Send booking request"}
              <ArrowRight size={16} aria-hidden="true" />
            </Button>{" "}
            <Button
              className="quiet"
              disabled={busy}
              onClick={() => navigate(-1)}
            >
              Back to results
            </Button>
          </section>
        )}
      </Section>
    </>
  );
}
