import React, { useState, useRef, useEffect } from "react";
import {
  CalendarDays,
  ChevronDown,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Clock3,
  MapPin,
  ArrowRight,
} from "lucide-react";
import { VisitSettings } from "./components/booking/VisitSettings";
import { BookingCriteria } from "./components/booking/BookingCriteria";
import { preferences } from "./components/booking/BookingSummary";
import { PortfolioPhotos } from "./PortfolioPhotos";
import { time, estimateNotice } from "./components/booking/ProfessionalCard";
import { api } from "./api";
import { approvesOffer, interpret, missing, criteriaFor } from "./chat";
import "./chat.css";

function Match({ proposal, services, areas, busy, submit }) {
  const { row, criteria: c } = proposal;
  const service = services.find((s) => s.id === c.service_ids[0])?.name;
  const minutes = (Date.parse(c.ends_at) - Date.parse(c.starts_at)) / 60000;
  return (
    <article className="chat-match" aria-label="My recommendation">
      <div className="match-title">
        <Sparkles size={16} />
        <h3>My recommendation</h3>
      </div>
      <div className="match-price">
        <strong>{row.professional}</strong>
        <strong>₹{row.total}</strong>
      </div>
      <div className="match-price">
        <span>
          {service} · {row.experience} years of experience
        </span>
        <span>{row.amount_kind === "estimate" ? "Estimate" : "Total"}</span>
      </div>
      <p>
        <CalendarDays size={16} />
        {time(c.starts_at)} · {minutes} min
      </p>
      <p>
        <MapPin size={16} />
        {areas.find((a) => a.id === c.area_id)?.locality}
      </p>
      <p>
        <SlidersHorizontal size={16} />
        {preferences[c.preference]} among priced matches
      </p>
      {row.visit_fee && <p>Assessment fee ₹{row.visit_fee}</p>}
      <details>
        <summary>Job and price details</summary>
        <p>{c.job_description}</p>
        <p>
          {row.title} ·{" "}
          {row.kind === "hourly"
            ? "₹" + row.amount + "/hour"
            : "₹" + row.amount + " × " + row.quantity}{" "}
          · {row.price_scope.replaceAll("_", " ")}
        </p>
        <p>
          {time(c.starts_at)} – {time(c.ends_at)}
        </p>
        <p>
          {c.budget
            ? "Up to ₹" +
              c.budget +
              (c.budget_unit === "hour" ? "/hour" : " total") +
              " · " +
              c.budget_scope.replaceAll("_", " ")
            : "No budget limit"}{" "}
          · {c.experience}+ years requested
        </p>
        {row.included_scope && <p>Includes {row.included_scope}</p>}
        {row.exclusions && <p>Excludes {row.exclusions}</p>}
        {!row.included_scope && !row.exclusions && (
          <p>Check material costs with the professional.</p>
        )}
        {row.amount_kind === "estimate" && <p>{estimateNotice}</p>}
        <PortfolioPhotos photos={row.portfolio} title={row.listing_title} />
      </details>
      <button disabled={busy} onClick={submit}>
        {busy ? "Sending…" : "Send booking request"}
        <ArrowRight size={17} />
      </button>
      <small>Confirmed only after professional acceptance.</small>
    </article>
  );
}
export function BookingChat({ services, areas, onBooked }) {
  const [draft, setDraft] = useState({ minutes: 60 });
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [proposal, setProposal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [expanded, expand] = useState(false);
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);

  const log = useRef(null),
    editor = useRef(null);
  const question =
    missing(draft) ||
    (!draft.job_description?.trim() ? "Describe the work you need." : "");
  const service = services.find((s) => s.id === draft.service_ids?.[0]);
  const area = areas.find((a) => a.id === draft.area_id);
  const say = (text, user = false) =>
    setMessages((old) => [...old, { text, user }]);
  function edit(fields, text) {
    const next = { ...draft, ...fields, needsReview: false };
    if (
      (!next.job_description?.trim() && text) ||
      (fields.service_ids?.length &&
        (!next.job_description?.trim() ||
          draft.job_description === service?.name))
    )
      next.job_description =
        text || services.find((s) => s.id === fields.service_ids[0])?.name;
    setDraft(next);
    setProposal(null);
    setError("");
    setSearching(false);
    if (text) say(text, true);
  }
  useEffect(() => {
    if (question || draft.needsReview) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        if (editor.current && !editor.current.checkValidity()) {
          const invalid = editor.current.querySelector(":invalid");
          const details = invalid?.closest("details");
          if (details) details.open = true;
          setError(invalid?.validationMessage || "Check your visit details.");
          return;
        }
        const search = criteriaFor(draft);
        setSearching(true);
        const { data } = await api.post("/matches", search, { signal });
        if (signal.aborted) return;
        expand(false);
        const row = data.priced_matches[0];
        if (!row) {
          setError(
            "No priced matches for this visit. Try another time, locality or budget." +
              (data.quote_required.length
                ? " Manual search also shows options requiring a quote."
                : ""),
          );
          return;
        }
        const { duration_minutes, ...criteria } = search;
        setProposal({
          row,
          criteria: {
            ...criteria,
            starts_at: row.starts_at,
            ends_at: row.ends_at,
          },
          action_key: crypto.randomUUID(),
        });
      } catch (e) {
        if (!signal.aborted)
          setError(
            typeof e.message === "string"
              ? e.message
              : "Could not check openings.",
          );
      } finally {
        if (!signal.aborted) setSearching(false);
      }
    }, 650);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [draft, question]);
  useEffect(() => {
    if (expanded || !log.current) return;
    const box = log.current,
      card = box.querySelector(".chat-match");
    box.scrollTop = card && !error ? card.offsetTop - 8 : box.scrollHeight;
  }, [messages, expanded, proposal, searching, error]);
  async function submit() {
    setBusy(true);
    setError("");
    const { row, criteria, action_key } = proposal;
    try {
      const { data } = await api.post("/bookings", {
        ...criteria,
        action_key,
        option_id: row.id,
        offer_token: row.offer_token,
        method: "chat",
      });

      onBooked(data.id);
    } catch (e) {
      if ([409, 422, 404].includes(e.response?.status)) {
        setProposal(null);
        setError(
          "This offer changed or expired. Check availability and review the new terms before sending.",
        );
      } else
        setError(
          "Could not verify submission. Retry this same request or check booking history.",
        );
    } finally {
      setBusy(false);
    }
  }

  const choices = !draft.service_ids?.length
    ? services.map((s) => [s.name, { service_ids: [s.id] }])
    : !draft.area_id
      ? areas.map((a) => [a.locality, { area_id: a.id }])
      : !draft.asap && (!draft.date || !draft.clock)
        ? [["As soon as possible", { asap: true, preference: "earliest" }]]
        : !draft.preference
          ? Object.entries(preferences)
              .filter(
                ([id]) => id !== "earliest" || draft.flexible || draft.asap,
              )
              .map(([id, name]) => [name, { preference: id }])
          : [];
  function message(event) {
    event.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    if (proposal && approvesOffer(text)) {
      say(text, true);
      submit();
      return;
    }
    const fields = interpret(text, services, areas);
    if (draft.job_description && !Object.keys(fields).length) {
      say(text, true);
      setDraft({ ...draft, needsReview: true });
      setSearching(false);
      setProposal(null);
      setError(
        "I couldn’t tell what changed. Review your visit settings or check again with the current details.",
      );
      return;
    }
    edit(fields, text);
  }
  function reset() {
    setDraft({ minutes: 60 });
    setMessages([]);
    setInput("");
    setError("");
    setSearching(false);
    setProposal(null);
    expand(false);
  }
  return (
    <section id="booking-chat" aria-label="Booking assistant">
      <div className="chat-toolbar">
        <button
          className="visit-toggle"
          disabled={busy}
          aria-expanded={expanded}
          aria-controls="visit-editor"
          onClick={() => expand(!expanded)}
        >
          <SlidersHorizontal size={18} />
          <span>
            Visit settings
            <small>
              {[service?.name, area?.locality, draft.minutes + " min"]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </span>
          <ChevronDown size={18} />
        </button>
        <button
          aria-label="Start over"
          title="Start over"
          disabled={busy}
          onClick={reset}
        >
          <RotateCcw size={17} />
        </button>
      </div>
      <form
        id="visit-editor"
        ref={editor}
        hidden={!expanded}
        onSubmit={(e) => {
          e.preventDefault();
          if (!question) {
            expand(false);
            if (!proposal && !searching) {
              setError("");
              setDraft((current) => ({ ...current, needsReview: false }));
            }
          }
        }}
      >
        <div className="editor-body">
          <div className="form-row">
            <label>
              Service
              <select
                required
                value={draft.service_ids?.[0] || ""}
                onChange={(e) => edit({ service_ids: [+e.target.value] })}
              >
                <option disabled value="">
                  Choose service
                </option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Locality
              <select
                required
                value={draft.area_id || ""}
                onChange={(e) => edit({ area_id: +e.target.value })}
              >
                <option disabled value="">
                  Choose locality
                </option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.locality}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <details>
            <summary>Job description, budget and experience</summary>
            <label>
              Job description
              <textarea
                maxLength={3000}
                value={draft.job_description || ""}
                onChange={(e) => edit({ job_description: e.target.value })}
              />
            </label>
            <div className="form-row">
              <BookingCriteria values={draft} onEdit={edit} />
            </div>
          </details>
          <VisitSettings values={draft} onEdit={edit} />
        </div>
        <div className="editor-action">
          {expanded && (error || question) ? (
            <p role="status">{error || question}</p>
          ) : null}
          <button disabled={!!question || searching}>
            {searching
              ? "Finding matches…"
              : proposal
                ? "View recommendation"
                : "Find matches"}
          </button>
        </div>
      </form>
      <div
        className="chat-thread"
        role="log"
        aria-label="Booking conversation"
        ref={log}
        hidden={expanded}
      >
        <div className="assistant-label">
          <Sparkles size={17} /> Booking assistant
        </div>
        <p className="reply">
          What can I help you book? Pick a service or describe the job in your
          own words.
        </p>
        {messages.map(({ text, user }, i) => (
          <p key={i} className={user ? "sent" : "reply"}>
            {text}
          </p>
        ))}
        {question && (messages.length > 0 || service) && (
          <p className="reply">{question}</p>
        )}
        {question && (
          <div className="chat-choices">
            {choices.map(([name, fields]) => (
              <button key={name} onClick={() => edit(fields, name)}>
                {name}
              </button>
            ))}
            {service && area && (
              <button onClick={() => expand(true)}>
                <Clock3 size={16} />{" "}
                {draft.clock ? "Edit visit" : "Choose date & time"}
              </button>
            )}
          </div>
        )}
        {!question && !proposal && !error && (
          <p className="reply" role="status">
            Checking available professionals…
          </p>
        )}
        {proposal && <Match {...{ proposal, services, areas, busy, submit }} />}
        {error && (
          <div role="alert" className="error">
            {error}
            {!proposal && !question && (
              <button
                onClick={() => {
                  setError("");
                  setDraft((current) => ({ ...current, needsReview: false }));
                }}
              >
                Check again
              </button>
            )}
          </div>
        )}
      </div>
      {!expanded && (
        <form className="composer" onSubmit={message}>
          <input
            aria-label="Message the booking assistant"
            placeholder={
              messages.length
                ? "Add a detail or ask for a change…"
                : "Try “I need a tutor tomorrow at 9 am”"
            }
            value={input}
            maxLength={3000}
            disabled={busy}
            onChange={(e) => setInput(e.target.value)}
          />
          <button aria-label="Send message" disabled={busy || !input.trim()}>
            <Send size={18} />
          </button>
        </form>
      )}
    </section>
  );
}
