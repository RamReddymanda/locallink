import React from "react";
import { Input, Select } from "../ui";
import { preferences } from "./BookingSummary";

export function VisitSettings({
  values,
  onEdit,
  manual = false,
  nearby = false,
}) {
  const { asap, date, clock, minutes, preference, flexible, until, endDate } =
    values;
  return (
    <fieldset>
      <legend>Visit settings</legend>
      <label>
        <input
          type="checkbox"
          checked={!!asap}
          onChange={(e) =>
            onEdit({
              asap: e.target.checked,
              flexible: false,
              preference: e.target.checked
                ? "earliest"
                : preference === "earliest"
                  ? ""
                  : preference,
            })
          }
        />{" "}
        As soon as possible
      </label>
      {!asap && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={!!flexible}
            onChange={(e) =>
              onEdit({
                flexible: e.target.checked,
                preference:
                  !e.target.checked && preference === "earliest"
                    ? ""
                    : preference,
              })
            }
          />{" "}
          Flexible time window
        </label>
      )}
      {flexible && !asap && (
        <small>
          Choose the earliest start and latest finish. We’ll find a continuous
          visit within that window.
        </small>
      )}
      {asap && (
        <small>Search the next 14 days, starting 15 minutes from now.</small>
      )}
      <div className="form-row">
        {!asap && (
          <>
            <Input
              label="Date (IST)"
              type="date"
              name="date"
              required
              value={date || ""}
              onChange={(e) => onEdit({ date: e.target.value })}
            />
            <Input
              label={flexible ? "Earliest start (IST)" : "Start time (IST)"}
              type="time"
              name="clock"
              required
              value={clock || ""}
              onChange={(e) => onEdit({ clock: e.target.value })}
            />
            {flexible && (
              <>
                <Input
                  label="Finish date (IST)"
                  type="date"
                  required
                  min={date}
                  value={endDate || date || ""}
                  onChange={(e) => onEdit({ endDate: e.target.value })}
                />
                <Input
                  label="Latest finish (IST)"
                  type="time"
                  required
                  value={until || ""}
                  onChange={(e) => onEdit({ until: e.target.value })}
                />
              </>
            )}
          </>
        )}
        <Input
          label="Duration (minutes)"
          name="minutes"
          type="number"
          required
          min="1"
          max="1440"
          value={minutes ?? 60}
          onChange={(e) =>
            onEdit({
              minutes: e.target.value === "" ? "" : Number(e.target.value),
            })
          }
        />
        <Select
          label="Auto-match preference"
          name="preference"
          value={preference || ""}
          onChange={(e) => onEdit({ preference: e.target.value })}
        >
          <option value="" disabled={!manual}>
            {manual
              ? nearby
                ? "Manual search · nearest work area first"
                : "Manual search · lowest price first"
              : "Choose preference"}
          </option>
          {Object.entries(preferences)
            .filter(([id]) => id !== "nearest" || nearby)
            .filter(([id]) => asap || flexible || id !== "earliest")
            .map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
        </Select>
      </div>
    </fieldset>
  );
}
