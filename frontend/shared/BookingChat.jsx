import { Button } from "./components/ui";
import { VisitSettings } from "./components/booking/VisitSettings";
import { BookingCriteria } from "./components/booking/BookingCriteria";
import {
  BookingSummary,
  preferences,
} from "./components/booking/BookingSummary";
import React, { useState, useRef, useEffect } from "react";
import { MessagesSquare, Send } from "lucide-react";
import { api } from "./api";
import { approvesOffer, interpret, missing, criteriaFor } from "./chat";

export function BookingChat({ services, areas, onBooked }) {
  const [draft, setDraft] = useState({ minutes: 60 });
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [proposal, setProposal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const log = useRef(null);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);
  const say = (text, user = false) =>
    setMessages((old) => [...old, { text, user }]);
  const question = missing(draft);
  function edit(fields) {
    setDraft({ ...draft, ...fields });
    setProposal(null);
    setError("");
  }
  async function update(fields, text) {
    const next = { ...draft, ...fields };
    if (!next.job_description && text) next.job_description = text;
    setDraft(next);
    setProposal(null);
    setError("");
    if (text) say(text, true);
    const ask = missing(next);
    if (ask) {
      say(ask);
      return;
    }
    setBusy(true);
    try {
      const search = criteriaFor(next);
      const { data } = await api.post("/matches", search);
      const row = data.priced_matches[0];
      if (!row) {
        say(
          "No priced match fits this time, locality and budget." +
            (data.quote_required.length
              ? " Some professionals need a quote. Use manual search to review them."
              : " Try changing a detail."),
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
      say(
        (next.asap
          ? "I checked the next 14 days, starting 15 minutes from now."
          : "I found a match.") +
          " Review the offer below. Type “book it” or use the button to send your request.",
      );
    } catch (e) {
      setError(
        typeof e.message === "string" ? e.message : "Could not check openings.",
      );
    } finally {
      setBusy(false);
    }
  }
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
      setDone(true);
      setProposal(null);
      onBooked();
      say(
        "Request #" +
          data.id +
          " · " +
          row.professional +
          " · " +
          (data.status === "requested"
            ? "Waiting for professional acceptance."
            : data.status.replaceAll("_", " ")),
      );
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
              .slice(0, 2)
              .map(([label, name]) => [name, { preference: label }])
          : [];
  return (
    <section
      id="booking-chat"
      className="panel space-y-4 scroll-mt-24"
      aria-label="Booking assistant"
    >
      <div className="flex items-center gap-3">
        <span className="rounded-xl p-3 bg-mint text-pine">
          <MessagesSquare />
        </span>
        <div>
          <h2>Chat to book</h2>
          <p className="text-sm">
            Describe the problem and when you need help.
          </p>
        </div>
      </div>
      <div role="log" ref={log} className="space-y-2 max-h-60 overflow-y-auto">
        <p className="bg-mint rounded-2xl p-3 w-fit">
          What needs fixing or arranging? Try “My tap broke. I need a plumber
          ASAP.”
        </p>
        {messages.map(({ text, user }, i) => (
          <p
            key={i}
            className={
              "rounded-2xl p-3 w-fit max-w-[90%] break-words " +
              (user ? "ml-auto bg-pine text-white" : "bg-mint")
            }
          >
            {text}
          </p>
        ))}
      </div>
      {!done && (
        <>
          {messages.length > 0 && (
            <fieldset disabled={busy} className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {choices.map(([name, fields]) => (
                  <Button
                    key={name}
                    className="quiet"
                    onClick={() => update(fields, name)}
                  >
                    {name}
                  </Button>
                ))}
              </div>
              {draft.area_id && draft.service_ids?.length > 0 && (
                <VisitSettings values={draft} onEdit={edit} />
              )}
              <details>
                <summary>
                  Edit visit · {draft.minutes} min {draft.asap ? "· ASAP" : ""}
                </summary>
                <div className="form-row">
                  <label>
                    Service
                    <select
                      value={draft.service_ids?.[0] || ""}
                      onChange={(e) => edit({ service_ids: [+e.target.value] })}
                    >
                      <option disabled value="">
                        Choose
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
                      value={draft.area_id || ""}
                      onChange={(e) => edit({ area_id: +e.target.value })}
                    >
                      <option disabled value="">
                        Choose
                      </option>
                      {areas.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.locality}
                        </option>
                      ))}
                    </select>
                  </label>
                  <BookingCriteria values={draft} onEdit={edit} />
                </div>
                <label>
                  Job description
                  <textarea
                    maxLength={3000}
                    value={draft.job_description}
                    onChange={(e) => edit({ job_description: e.target.value })}
                  />
                </label>
              </details>
              {!proposal && !question && (
                <Button type="button" onClick={() => update({})}>
                  Check availability
                </Button>
              )}
            </fieldset>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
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
                setProposal(null);
                say(
                  question ||
                    "I couldn't understand that change. Edit the visit details and check availability again.",
                );
                return;
              }
              update(fields, text);
            }}
          >
            <input
              aria-label="Message the booking assistant"
              placeholder="Describe your job…"
              value={input}
              maxLength={3000}
              disabled={busy}
              onChange={(e) => setInput(e.target.value)}
            />
            <Button aria-label="Send message" disabled={busy || !input.trim()}>
              <Send size={18} />
            </Button>
          </form>
          {proposal && (
            <BookingSummary
              {...proposal}
              {...{ services, areas, busy }}
              chat
              send={submit}
            />
          )}
          {busy && !proposal && <p role="status">Checking openings…</p>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
      {!!messages.length && (
        <Button
          className="quiet"
          disabled={busy}
          onClick={() => {
            setDraft({ minutes: 60 });
            setMessages([]);
            setInput("");
            setDone(false);
            setError("");
            setProposal(null);
          }}
        >
          Start over
        </Button>
      )}
    </section>
  );
}
