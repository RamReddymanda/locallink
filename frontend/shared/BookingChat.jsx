import React, { useState, useRef, useEffect } from "react";
import { Link } from "react-router-dom";
import { VoiceControls } from "./VoiceControls";
import { useSpeech } from "./useSpeech";
import { promptFor, readOffer } from "./chatLanguage";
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
import { Address, Locate, validAddress, Distance } from "./VisitLocation";
import { VisitSettings } from "./components/booking/VisitSettings";
import { BookingCriteria } from "./components/booking/BookingCriteria";
import { preferences } from "./components/booking/BookingSummary";
import { PortfolioPhotos } from "./PortfolioPhotos";
import { time, estimateNotice } from "./components/booking/ProfessionalCard";
import { api } from "./api";
import { approvesOffer, interpret, nextQuestion, criteriaFor } from "./chat";
import "./chat.css";

function Match({
  address,
  setAddress,
  proposal,
  services,
  areas,
  busy,
  editing,
  submit,
  te,
}) {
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
        {c.preference === "nearest" && row.distance_km == null
          ? "Distance unavailable. Ranked by price."
          : te
            ? {
                price: "తక్కువ ధర",
                experience: "ఎక్కువ అనుభవం",
                nearest: "సమీప ప్రాంతం",
                earliest: "తొలి ఖాళీ సమయం",
              }[c.preference]
            : preferences[c.preference] + " among priced matches"}
        {c.budget && (te ? " · బడ్జెట్‌లో" : " · Within budget")}
        {row.price_scope === "labour" &&
          (te ? " · కూలి మాత్రమే" : " · Labour only")}
      </p>
      {te && <p lang="te">{readOffer(proposal, true)}</p>}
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
      <Distance row={row} />
      <Address
        value={address}
        onChange={setAddress}
        area={areas.find((a) => a.id === c.area_id)}
        busy={busy}
      />
      <button
        disabled={busy || editing || !validAddress(address)}
        onClick={submit}
      >
        {busy ? "Sending…" : "Send booking request"}
        <ArrowRight size={17} />
      </button>
      <small>Confirmed only after professional acceptance.</small>
      {!!proposal.alternatives.length && (
        <details>
          <summary>Compare other options</summary>
          {proposal.alternatives.map((option) => (
            <p key={option.id}>
              {option.professional} · {option.title} · {option.experience} yrs ·{" "}
              {time(option.starts_at)} · ₹{option.total} {option.amount_kind} (
              {option.price_scope.replaceAll("_", " ")})
            </p>
          ))}
          <Link to="/book/appointment">
            Choose a professional in manual search
          </Link>
        </details>
      )}
    </article>
  );
}
export function BookingChat({ services, areas, onBooked }) {
  const [address, setAddress] = useState("");
  const [draft, setDraft] = useState({ minutes: 60 });
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [proposal, setProposal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [expanded, expand] = useState(false);
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);
  const [lang, setLang] = useState("en-IN");
  const te = lang === "te-IN";
  const speech = useSpeech();
  const sending = useRef(false);
  const [lastSpoken, setLastSpoken] = useState(null);

  const composer = useRef(null);
  const log = useRef(null),
    editor = useRef(null);
  const questionKey =
    nextQuestion(draft) ||
    (!draft.job_description?.trim() ? "description" : "");
  const question = promptFor(questionKey, te);
  const reply = (inTelugu) => {
    if (error) return promptFor(error, inTelugu) || error;
    if (proposal) return readOffer(proposal, inTelugu);
    return promptFor(
      !messages.length && !draft.service_ids ? "welcome" : questionKey,
      inTelugu,
    );
  };
  const response = reply(te);
  // Speak once per completed turn. Changing playback controls must not
  // restart the microphone or replay the recommendation.
  useEffect(() => {
    if (
      speech.enabled &&
      !speech.muted &&
      !expanded &&
      !busy &&
      !input &&
      response
    )
      speech.speak(response, lang);
  }, [draft, proposal, error, lang, expanded]);
  const service = services.find((s) => s.id === draft.service_ids?.[0]);
  const area = areas.find((a) => a.id === draft.area_id);
  function say(text) {
    setMessages((old) => [
      ...old,
      ...(old.length && question && !error
        ? [{ text: question, user: false }]
        : []),
      { text, user: true },
    ]);
  }
  function edit(fields, text, spoken = false) {
    speech.stop();
    speech.setNotice("");
    setLastSpoken(spoken ? { draft, messageCount: messages.length } : null);
    if (fields.area_id && fields.area_id !== draft.area_id) setAddress("");
    const next = { ...draft, ...fields, needsReview: false };
    if (
      fields.area_id &&
      next.preference === "nearest" &&
      !areas.find((a) => a.id === fields.area_id)?.centre
    )
      next.preference = "";
    if ("clock" in fields && !("period" in fields))
      next.period = next.clock
        ? Number(next.clock.slice(0, 2)) < 12
          ? "morning"
          : "afternoon"
        : "";
    if ("budget" in fields && !("needAmount" in fields)) {
      next.needAmount = false;
      if (!next.budget_unit) next.budget_unit = "total";
    }
    if (
      fields.service_ids?.length &&
      draft.service_ids?.length &&
      draft.service_ids[0] !== fields.service_ids[0]
    ) {
      next.job_description = text || "";
    }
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
    if (text) say(text);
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
        const { data } = await api.post(
          "/matches",
          { ...search, explain: true },
          { signal },
        );
        if (signal.aborted) return;
        expand(false);
        const row = data.priced_matches[0];
        if (!row) {
          setError(
            data.reason || (data.quote_required.length ? "quote" : "none"),
          );
          return;
        }
        const { duration_minutes, ...criteria } = search;
        setProposal({
          row,
          alternatives: data.priced_matches.slice(1, 3),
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
    if (card && !error) {
      const submit = card.querySelector("button");
      const bottom =
        submit.getBoundingClientRect().bottom -
        box.getBoundingClientRect().top +
        box.scrollTop;
      box.scrollTop = Math.max(
        card.offsetTop - 8,
        bottom - box.clientHeight + 8,
      );
    } else box.scrollTop = box.scrollHeight;
  }, [messages, expanded, proposal, searching, error]);
  async function submit() {
    if (!proposal || sending.current) return;
    if (!validAddress(address)) {
      speech.setNotice("Enter your visit address before sending the request.");
      return;
    }
    sending.current = true;
    speech.stop();
    setBusy(true);
    setError("");
    const { row, criteria, action_key } = proposal;
    try {
      const { data } = await api.post("/bookings", {
        ...criteria,
        action_key,
        visit_address: address.trim(),
        option_id: row.id,
        offer_token: row.offer_token,
        method: "chat",
      });

      onBooked(data.id);
    } catch (e) {
      if ([409, 422, 404].includes(e.response?.status)) {
        setProposal(null);
        setError("changed");
      } else setError("retry");
      sending.current = false;
    } finally {
      setBusy(false);
    }
  }

  const choices = !draft.service_ids?.length
    ? services.map((s) => [s.name, { service_ids: [s.id] }])
    : !draft.area_id
      ? areas.map((a) => [a.locality, { area_id: a.id }])
      : questionKey === "unit"
        ? [
            ["Per hour", { budget_unit: "hour" }],
            ["Total", { budget_unit: "total" }],
          ]
        : !draft.asap && (!draft.date || !draft.clock)
          ? [["As soon as possible", { asap: true, preference: "earliest" }]]
          : questionKey === "preference"
            ? Object.entries(preferences)
                .filter(([id]) => id !== "nearest" || area?.centre)
                .filter(
                  ([id]) => id !== "earliest" || draft.flexible || draft.asap,
                )
                .map(([id, name]) => [name, { preference: id }])
            : [];
  function message(text, spoken = false) {
    if (!text || busy || sending.current) return;
    speech.stop();
    speech.setNotice("");
    setInput("");
    setLastSpoken(null);
    if (/[\u0c00-\u0c7f]/.test(text)) setLang("te-IN");
    if (approvesOffer(text)) {
      if (!proposal) {
        say(text);
        speech.setNotice("Review a current offer before sending a request.");
        return;
      }
      say(text);
      submit();
      return;
    }
    const fields = interpret(text, services, areas, new Date(), draft);
    if (draft.job_description && !Object.keys(fields).length) {
      if (spoken) setLastSpoken({ draft, messageCount: messages.length });
      say(text);
      setDraft({ ...draft, needsReview: true });
      setSearching(false);
      setProposal(null);
      setError("review");
      return;
    }
    edit(fields, text, spoken);
  }
  function reset() {
    speech.stop();
    speech.setEnabled(false);
    setLang("en-IN");
    speech.setNotice("");
    setLastSpoken(null);
    setAddress("");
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
          onClick={() => {
            speech.stop();
            expand(!expanded);
          }}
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
          <VisitSettings nearby={!!area?.centre} values={draft} onEdit={edit} />
        </div>
        <div className="editor-action">
          {expanded && (error || question) ? (
            <p role="status">{response}</p>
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
        <p className="reply">{promptFor("welcome", te)}</p>
        {messages.map(({ text, user }, i) => (
          <React.Fragment key={i}>
            <p className={user ? "sent" : "reply"}>{text}</p>
            {user && lastSpoken && i === messages.length - 1 && (
              <button
                className="edit-transcript"
                disabled={busy}
                onClick={() => {
                  speech.stop();
                  // Reinterpret the replacement from before this turn. A
                  // misheard amount must not survive a transcript edit.
                  setMessages(messages.slice(0, lastSpoken.messageCount));
                  setDraft({ ...lastSpoken.draft, needsReview: true });
                  setProposal(null);
                  setSearching(false);
                  setError(nextQuestion(lastSpoken.draft) ? "" : "review");
                  setInput(text);
                  setLastSpoken(null);
                  composer.current?.focus();
                }}
              >
                Edit transcript
              </button>
            )}
          </React.Fragment>
        ))}
        {question && !error && (messages.length > 0 || service) && (
          <p className="reply" lang={te ? "te" : "en"}>
            {question}
          </p>
        )}
        {question && (
          <div className="chat-choices">
            {!area && (
              <Locate
                areas={areas}
                onPick={(id) =>
                  edit({
                    area_id: id,
                    preference: draft.preference || "nearest",
                  })
                }
              />
            )}
            {choices.map(([name, fields]) => (
              <button key={name} onClick={() => edit(fields, name)}>
                {name}
              </button>
            ))}
            {service && area && (
              <button
                onClick={() => {
                  speech.stop();
                  expand(true);
                }}
              >
                <Clock3 size={16} />{" "}
                {draft.clock ? "Edit visit" : "Choose date & time"}
              </button>
            )}
          </div>
        )}
        {!question && !proposal && !error && !draft.needsReview && (
          <p className="reply" role="status">
            Checking available professionals…
          </p>
        )}
        {proposal && (
          <Match
            {...{
              proposal,
              services,
              areas,
              busy,
              address,
              setAddress,
              editing: !!input.trim(),
              submit,
              te,
            }}
          />
        )}
        {error && (
          <div role="alert" className="error">
            {response}
            {error === "retry" && (
              <Link to="/bookings">Check booking history</Link>
            )}
            {error === "quote" && (
              <Link to="/book/appointment">Open manual search</Link>
            )}
            {!proposal && !question && (
              <button
                onClick={() => {
                  speech.stop();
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
        <div className="chat-footer">
          <VoiceControls
            speech={speech}
            lang={lang}
            busy={busy}
            voiceReady={!!response && !searching}
            hasInput={!!input.trim()}
            onLanguage={(value) => {
              speech.stop();
              speech.setNotice("");
              setLang(value);
            }}
            replay={() => {
              const fallback = te && !speech.hasTelugu;
              speech.speak(reply(te && !fallback), fallback ? "en-IN" : lang);
            }}
            onListen={() => speech.listen(lang, (text) => message(text, true))}
          />
          <form
            className="composer"
            onSubmit={(event) => {
              event.preventDefault();
              message(input.trim());
            }}
          >
            <input
              ref={composer}
              aria-label="Message the booking assistant"
              placeholder={
                messages.length
                  ? "Add a detail or ask for a change…"
                  : "Try “I need a tutor tomorrow at 9 am”"
              }
              value={input}
              maxLength={3000}
              disabled={busy}
              onChange={(e) => {
                speech.stop();
                speech.setNotice("");
                setInput(e.target.value);
              }}
            />
            <button aria-label="Send message" disabled={busy || !input.trim()}>
              <Send size={18} />
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
