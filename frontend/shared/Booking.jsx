import React, { useEffect, useState } from "react";
import { api } from "./api";
import { Alert, Button } from "./components/ui";
import { Section } from "./components/layout";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Skeleton, toast } from "./Shell";
import { errorText, useAreas } from "./bookingUtils";
import { WorkCalendar } from "./components/booking/WorkCalendar";
import { AvailabilityPicker } from "./components/booking/BookingCriteria";

const toInstant = (value) => new Date(value + ":00+05:30").toISOString();
const localInput = (value) =>
  new Date(new Date(value).getTime() + 19800000).toISOString().slice(0, 16);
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
      toast("Locality saved");
    } catch (e) {
      setMessage(errorText(e));
    }
  }
  return (
    <Section id="localities">
      <h2>Warangal localities</h2>
      <form onSubmit={save}>
        <label>
          New locality
          <input name="locality" required maxLength={120} />
        </label>
        <Button>Add locality</Button>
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
          <Button>Save locality</Button>
        </form>
      ))}
      {(error || message) && (
        <p role="alert" className="error">
          {error || message}
        </p>
      )}
    </Section>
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
            <Button
              type="button"
              className="quiet"
              onClick={() => setPrices(prices.filter((_, i) => i !== index))}
            >
              Remove option
            </Button>
          </div>
        ))}
        <Button
          type="button"
          className="quiet"
          onClick={() => setPrices([...prices, { ...emptyPrice }])}
        >
          Add pricing option
        </Button>
      </fieldset>
    </>
  );
}

export function ProfessionalBooking({ listings }) {
  const [calendar, setCalendar] = useState({ openings: [], reservations: [] });
  const { id } = useParams(),
    navigate = useNavigate(),
    { pathname } = useLocation();
  const editing = calendar.openings.find((o) => String(o.id) === id);
  const list = "/professional/calendar";
  const [ready, setReady] = useState(false);
  const [published, setPublished] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const refresh = () =>
    api
      .get("/professional/availability")
      .then(({ data }) => {
        setCalendar(data);
        setReady(true);
      })
      .catch((e) => setError(errorText(e)));
  useEffect(() => {
    refresh();
    const update = () => {
      if (!document.hidden) refresh();
    };
    const timer = setInterval(update, 15000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  async function change(data, id) {
    setBusy(true);
    setError("");
    try {
      if (id) await api.patch(`/professional/availability/${id}`, data);
      else await api.post("/professional/availability", data);
      toast("Availability updated");
      if (pathname !== list) navigate(list, { replace: true });
      setPublished(localInput(data.starts_at).slice(0, 10));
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
      <Section
        id="availability"
        tabIndex={-1}
        aria-labelledby="availability-title"
      >
        <h2 id="availability-title">Availability</h2>
        {pathname === list ? (
          <>
            <Link className="cta" to="new">
              Add opening
            </Link>{" "}
            <WorkCalendar
              key={version}
              initialDay={published}
              {...{ calendar, listings, busy, change }}
              edit={(o) => navigate(list + "/" + o.id + "/edit")}
            />
          </>
        ) : !ready ? (
          <Skeleton />
        ) : id && !editing ? (
          <Alert error>Opening unavailable</Alert>
        ) : (
          <>
            {" "}
            <h3 id="opening-form">
              {editing ? "Edit opening" : "Add an opening"}
            </h3>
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
                <AvailabilityPicker
                  opening
                  start={editing ? localInput(editing.starts_at) : ""}
                  end={editing ? localInput(editing.ends_at) : ""}
                />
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
              <Button disabled={busy || !listings.length}>
                {editing ? "Save and publish opening" : "Publish opening"}
              </Button>
              {editing && (
                <Button
                  type="button"
                  className="quiet"
                  onClick={() => navigate(list)}
                >
                  Cancel edit
                </Button>
              )}
            </form>
          </>
        )}{" "}
        {error && <Alert error>{error}</Alert>}
      </Section>
    </>
  );
}
