import React, { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  CalendarCheck,
  Clock3,
  MapPin,
  UserRound,
  History as HistoryIcon,
  ReceiptText,
  ChevronDown,
  ChevronRight,
  FileText,
} from "lucide-react";
import { api } from "./api";
import { Alert, Button, Badge } from "./components/ui";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { Skeleton, toast } from "./Shell";
import { label, errorText, actionKey } from "./bookingUtils";
import { BookingReview } from "./Reviews";
import { time, estimateNotice } from "./components/booking/ProfessionalCard";
const dateFormat = (options) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", ...options });
const month = dateFormat({ month: "short" });
const dayOfMonth = dateFormat({ day: "numeric" });
const year = dateFormat({ year: "numeric" });
const day = dateFormat({ dateStyle: "medium" });
const clock = dateFormat({ timeStyle: "short" });
const pending = ["requested", "awaiting_customer_approval"];
export default function History(props) {
  const { id } = useParams();
  if (id && !/^\d+$/.test(id)) return <Alert error>Booking unavailable</Alert>;
  return <View key={id || String(props.notes)} {...props} focused={id} />;
}
function View({ role, notes, focused }) {
  const navigate = useNavigate(),
    [query, update] = useSearchParams();
  const group = query.get("group") || "all",
    offset = Math.max(0, Number(query.get("offset")) || 0),
    unreadOnly = query.get("unread") === "true";
  const setOffset = (n) => update({ ...Object.fromEntries(query), offset: n });
  const setUnreadOnly = (value) => update({ unread: value });
  const openBooking = (id) =>
    navigate((role === "customer" ? "/bookings/" : "/professional/jobs/") + id);
  const sequence = useRef(0),
    [detail, setDetail] = useState(null);
  const [rows, setRows] = useState([]);
  const [loadingRows, setLoadingRows] = useState(true);
  const [unread, setUnread] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [error, setError] = useState("");

  async function refresh() {
    const request = ++sequence.current;
    const response = focused
      ? await api.get("/bookings/" + focused)
      : notes
        ? await api.get("/notifications", {
            params: { offset, unread_only: unreadOnly },
          })
        : await api.get("/bookings", { params: { role, group, offset } });
    if (request !== sequence.current) return;
    setLoadingRows(false);
    setError("");
    if (focused) {
      setDetail(response.data);
      return;
    }
    if (offset && !response.data.length) setOffset(0);
    if (!notes) {
      setRows(response.data);
      return;
    }
    const count = Number(response.headers["x-unread-count"] || 0);
    setNotifications(response.data);
    setUnread(count);
    window.dispatchEvent(new CustomEvent("unread", { detail: count }));
  }
  useEffect(() => {
    const update = () => {
      if (!document.hidden) refresh().catch((e) => setError(errorText(e)));
    };
    update();
    const timer = setInterval(update, 15000);
    document.addEventListener("visibilitychange", update);
    return () => {
      sequence.current++;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [role, notes, offset, focused, group, unreadOnly]);
  return (
    <section
      className={focused ? "booking-screen" : notes ? "panel" : "booking-list"}
      id="bookings"
      aria-label="Activity"
      tabIndex={-1}
    >
      {error && <Alert error>{error}</Alert>}
      {loadingRows && !error && (notes || focused) && <Skeleton />}
      {!notes && !focused && (
        <>
          <h2 id="bookings-title">
            {role === "customer"
              ? "Your bookings"
              : "Incoming requests and jobs"}
          </h2>
          <div
            className="booking-filters"
            role="group"
            aria-label="Booking status"
          >
            {["all", "upcoming", "pending", "completed", "closed"].map(
              (value) => (
                <Button
                  className="capitalize"
                  key={value}
                  aria-pressed={group === value}
                  onClick={() => {
                    if (value === group && offset === 0) return;
                    update({ group: value });
                    setLoadingRows(true);
                    setRows([]);
                  }}
                >
                  {value}
                </Button>
              ),
            )}
          </div>
          {loadingRows && !error && <Skeleton />}
          {!error && !loadingRows && !rows.length && (
            <div className="empty text-center">
              <CalendarDays
                className="mx-auto mb-3 text-brand"
                aria-hidden="true"
              />
              <strong className="block text-ink">
                {group === "all"
                  ? "No bookings yet"
                  : "No " + group + " bookings"}
              </strong>
              {group !== "all" ? (
                <Button
                  quiet
                  className="mt-3"
                  onClick={() => update({ group: "all" })}
                >
                  Show all bookings
                </Button>
              ) : role === "customer" ? (
                <Link className="cta mt-4" to="/book">
                  Book a service
                </Link>
              ) : (
                <p className="mt-1">New requests will appear here.</p>
              )}
            </div>
          )}
          <div className="grid gap-3">
            {rows.map((row) => {
              const start = new Date(row.starts_at);
              return (
                <Button
                  className="booking-row"
                  key={row.id}
                  onClick={() => openBooking(row.id)}
                >
                  <time dateTime={row.starts_at}>
                    <span>{month.format(start)}</span>
                    <strong>{dayOfMonth.format(start)}</strong>
                    <span>{year.format(start)}</span>
                  </time>
                  <span className="booking-info">
                    <strong>{row.terms.listing_title}</strong>
                    {row.direct_payment && (
                      <small>
                        {row.direct_payment.status === "confirmed"
                          ? "Receipt confirmed"
                          : "Payment awaiting confirmation"}
                      </small>
                    )}
                    <small>
                      {role === "professional"
                        ? row.customer
                        : row.terms.professional}
                    </small>
                    <small>
                      {clock.format(start)} IST · #{row.id}
                    </small>
                  </span>
                  <Badge status={row.status}>{label(row.status)}</Badge>
                  <ChevronRight size={18} aria-hidden="true" />
                </Button>
              );
            })}
          </div>
          <nav aria-label="Booking pages">
            {offset > 0 && (
              <Button className="quiet" onClick={() => setOffset(offset - 25)}>
                Previous bookings
              </Button>
            )}
            {rows.length === 25 && (
              <Button className="quiet" onClick={() => setOffset(offset + 25)}>
                Next bookings
              </Button>
            )}
          </nav>
        </>
      )}
      {detail && (
        <BookingDetail
          key={detail.id}
          row={detail}
          onReviewSaved={(review) =>
            setDetail({ ...detail, customer_review: review })
          }
          refresh={refresh}
        />
      )}
      {notes && !loadingRows && (
        <>
          {" "}
          <div
            className="flex flex-wrap items-center justify-between gap-2"
            id="notifications"
          >
            <h3>
              Notifications{" "}
              <span role="status" className="tag">
                {unread} unread
              </span>
            </h3>
            <Button
              quiet
              aria-pressed={unreadOnly}
              onClick={() => setUnreadOnly(!unreadOnly)}
            >
              {unreadOnly ? "Show all" : "Unread only"}
            </Button>
          </div>
          {!notifications.length && <p>No notifications on this page.</p>}
          {notifications.map((note) => (
            <article
              className={
                "booking-fields " +
                (!note.read ? "border-l-4 border-l-brand bg-brand-soft" : "")
              }
              key={note.id}
            >
              <small>
                {!note.read && (
                  <strong className="text-brand">Unread · </strong>
                )}
                {time(note.created_at)}
              </small>
              <p>
                Booking #{note.booking_id} · {label(note.kind)}{" "}
                {note.detail.reason ? `· ${label(note.detail.reason)}` : ""}
              </p>
              <Button
                className="quiet"
                onClick={() => openBooking(note.booking_id)}
              >
                View booking
              </Button>{" "}
              {!note.read && (
                <Button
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
                </Button>
              )}
            </article>
          ))}
          <nav aria-label="Notification pages">
            {offset > 0 && (
              <Button className="quiet" onClick={() => setOffset(offset - 25)}>
                Previous notifications
              </Button>
            )}
            {notifications.length === 25 && (
              <Button className="quiet" onClick={() => setOffset(offset + 25)}>
                Next notifications
              </Button>
            )}
          </nav>
        </>
      )}{" "}
    </section>
  );
}

function VisitOverview({ row, customer, accepted, proposal, blocked }) {
  const { terms } = row;
  const start = new Date(row.starts_at),
    end = new Date(row.ends_at);
  const changedDay = day.format(start) !== day.format(end);
  const amount = accepted?.total ?? terms.total;
  const isInitial =
    !accepted || (terms.total != null && accepted.revision === 1);
  const waiting = pending.includes(row.status);
  const next =
    row.status === "requested"
      ? customer
        ? "Waiting for the professional to respond"
        : "Review the request"
      : customer
        ? "Review the proposed price"
        : "Waiting for customer approval";
  return (
    <section className="visit-overview panel">
      <div className="card-top">
        <span className="booking-reference">
          <CalendarCheck size={17} /> Booking #{row.id}
        </span>
        <Badge role="status" status={row.status}>
          {label(row.status)}
        </Badge>
      </div>
      <h2>{terms.listing_title}</h2>
      {row.reason && <p className="notice">{label(row.reason)}</p>}
      <div className="visit-facts">
        <p>
          <UserRound />
          {customer ? terms.professional : row.customer}
        </p>
        <p>
          <MapPin />
          {terms.location.locality}
        </p>
        <p>
          <CalendarDays />
          {day.format(start)}
          {changedDay && " – " + day.format(end)}
        </p>
        <p>
          <Clock3 />
          {clock.format(start)} – {clock.format(end)} IST ·{" "}
          {(end - start) / 60000} min
        </p>
      </div>
      <div className="job-note">
        {row.visit_address && (
          <p className="break-words">
            <strong>Visit address</strong> · {row.visit_address},{" "}
            {terms.location.locality}, {terms.location.city}
          </p>
        )}
        <h3>Job description</h3>
        <p>{terms.job_description}</p>
      </div>
      <div className="visit-price">
        <div className="card-top">
          <strong>
            {row.final_status === "approved"
              ? "Final amount"
              : isInitial
                ? terms.amount_kind === "estimate"
                  ? "Submitted estimate"
                  : "Submitted price"
                : "Approved amount"}
          </strong>
          <strong>{amount != null ? "₹" + amount : "Quote needed"}</strong>
        </div>
        {!isInitial && terms.total != null && (
          <small>Originally submitted · ₹{terms.total}</small>
        )}
        {terms.criteria.budget && (
          <small>
            Customer budget ₹{terms.criteria.budget}{" "}
            {terms.criteria.budget_unit === "hour" ? "per hour" : "total"} ·{" "}
            {label(terms.criteria.budget_scope)}
          </small>
        )}
      </div>
      {waiting && (
        <div className="next-step">
          <Clock3 size={17} />
          <div>
            <strong>
              {blocked ? "Confirmation paused for listing review" : next}
            </strong>
            <p>Response deadline · {time(row.expires_at)}</p>
          </div>
        </div>
      )}
      {row.final_status && <p>Final amount · {label(row.final_status)}</p>}
      {row.work_summary && (
        <div className="job-note">
          <h3>Work completed</h3>
          <p>{row.work_summary}</p>
        </div>
      )}
      {accepted && (
        <details className="terms">
          <summary>
            <FileText size={17} />
            {proposal ? "Earlier price breakdown" : "Price breakdown"}
            <ChevronDown />
          </summary>
          <Quote
            quote={accepted}
            heading={isInitial ? "Submitted terms" : "Approved terms"}
          />
        </details>
      )}
    </section>
  );
}

function DirectPayment({ row, accepted, customer, busy, send }) {
  const payment = row.direct_payment;
  const confirmed = payment?.status === "confirmed";
  const [reviewing, setReviewing] = useState(false);
  const canAct = customer ? !payment : payment && !confirmed;
  const amount = payment?.amount ?? accepted?.total;
  return (
    <section className="booking-fields" aria-label="Direct payment">
      <h3 className="flex items-center gap-2">
        <ReceiptText size={18} />
        Direct payment
      </h3>
      {row.final_status !== "approved" || !accepted ? (
        <p>Payment can be recorded after the final amount is approved.</p>
      ) : Number(amount) === 0 ? (
        <p>No payment due.</p>
      ) : (
        <>
          <p>
            <strong>₹{amount}</strong> ·{" "}
            {confirmed
              ? "Receipt confirmed"
              : payment
                ? "Waiting for professional confirmation"
                : "Payment not reported"}
          </p>
          {payment && (
            <p>Customer reported payment · {time(payment.reported_at)}</p>
          )}
          {confirmed && (
            <p>Professional confirmed receipt · {time(payment.confirmed_at)}</p>
          )}
          {!payment && !customer && (
            <p>The customer needs to report payment first.</p>
          )}
          <small>
            {customer &&
              !payment &&
              "Pay the professional directly by cash or UPI. "}
            {!customer &&
              payment &&
              !confirmed &&
              "Check that you received the full amount before confirming. "}
            Local Link records these confirmations and cannot verify transfers.
          </small>
          {canAct &&
            (reviewing ? (
              <div className="grid gap-2">
                <p>
                  {customer ? "Have you already paid" : "Have you received"} ₹
                  {amount}{" "}
                  {customer
                    ? "to " + row.terms.professional
                    : "from " + row.customer}
                  ? Only confirm the full amount.
                </p>
                <Button
                  disabled={busy}
                  onClick={() =>
                    send(
                      "direct-payment/" +
                        accepted.revision +
                        "/" +
                        (customer ? "report" : "confirm"),
                    )
                  }
                >
                  {customer ? "Yes, I paid" : "Yes, I received"} ₹{amount}
                </Button>
                <Button
                  quiet
                  disabled={busy}
                  onClick={() => setReviewing(false)}
                >
                  Go back
                </Button>
              </div>
            ) : (
              <Button disabled={busy} onClick={() => setReviewing(true)}>
                {customer ? "I have paid" : "Confirm receipt"}
              </Button>
            ))}
        </>
      )}
    </section>
  );
}

function BookingDetail({ row, refresh, onReviewSaved }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [budget, setBudget] = useState(false);
  const retries = useRef(new Map());
  const { action } = useParams(),
    navigate = useNavigate();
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
      toast("Booking updated");
      await refresh();
      if (action) navigate("/professional/jobs/" + row.id, { replace: true });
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
    <article className="booking-detail">
      <VisitOverview {...{ row, customer, accepted, proposal, blocked }} />
      {row.status === "completed" && (
        <DirectPayment
          key={row.accepted_revision}
          {...{ row, accepted, customer, busy, send }}
        />
      )}
      {customer && row.status === "completed" && (
        <BookingReview
          bookingId={row.id}
          review={row.customer_review}
          onSaved={onReviewSaved}
          refresh={refresh}
        />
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
          <Button
            disabled={busy || blocked || (confirmBudget && !budget)}
            onClick={() =>
              send(`quotes/${proposal.revision}/approve`, {
                acknowledge_budget_change: budget,
              })
            }
          >
            Approve quote
          </Button>{" "}
          <Button
            className="quiet"
            disabled={busy}
            onClick={() => send(`quotes/${proposal.revision}/reject`)}
          >
            Decline quote
          </Button>
        </>
      )}
      {!customer && unconfirmed && (
        <>
          {row.status === "requested" && accepted && (
            <Button disabled={busy || blocked} onClick={() => send("accept")}>
              Accept at submitted price
            </Button>
          )}{" "}
          <Button
            className="quiet"
            disabled={busy}
            onClick={() => send("decline")}
          >
            Decline request
          </Button>
        </>
      )}
      {!customer &&
        (unconfirmed ||
          row.status === "confirmed" ||
          (row.status === "completed" && row.final_status !== "approved")) &&
        (action === "quote" ? (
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
        ) : (
          <Link className="cta" to={"/professional/jobs/" + row.id + "/quote"}>
            Prepare quote
          </Link>
        ))}
      {!customer &&
        row.status === "confirmed" &&
        !beforeStart &&
        (action === "complete" ? (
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
            <Button disabled={busy}>Record completion</Button>
          </form>
        ) : (
          <Link
            className="cta"
            to={"/professional/jobs/" + row.id + "/complete"}
          >
            Complete work
          </Link>
        ))}
      {action === "complete" &&
        !customer &&
        row.status === "confirmed" &&
        !beforeStart && (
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
      {error && <Alert error>{error}</Alert>}
      <div className="booking-records">
        {row.quotes.length > 0 && (
          <details>
            <summary>
              <ReceiptText size={17} />
              Price history
              <ChevronDown />
            </summary>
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
            <summary>
              <HistoryIcon size={17} />
              Booking history
              <ChevronDown />
            </summary>
            <ul className="event-list">
              {row.history.map((event, i) => (
                <li key={i}>
                  <strong>{label(event.kind)}</strong>
                  {event.detail.reason && ` · ${label(event.detail.reason)}`}
                  <small>{time(event.created_at)}</small>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      {beforeStart && (unconfirmed || row.status === "confirmed") && (
        <Button
          className="cancel-action"
          disabled={busy}
          onClick={() => send("cancel")}
        >
          Cancel {unconfirmed ? "request" : "booking"}
        </Button>
      )}
    </article>
  );
}

function Quote({ quote, heading }) {
  return (
    <section className="quote-summary">
      <h4 className="card-top">
        {heading} <strong>₹{quote.total}</strong>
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
    <details open={!completion}>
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
        <Button
          type="button"
          className="quiet"
          disabled={count >= 50}
          onClick={() => setCount(count + 1)}
        >
          Add line
        </Button>{" "}
        {count > 1 && (
          <Button
            type="button"
            className="quiet"
            onClick={() => setCount(count - 1)}
          >
            Remove last line
          </Button>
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
        <Button disabled={busy}>
          {completion
            ? "Complete and propose final price"
            : "Send estimate for approval"}
        </Button>
      </form>
    </details>
  );
}
