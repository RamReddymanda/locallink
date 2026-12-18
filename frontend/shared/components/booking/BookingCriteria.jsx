import React from "react";
import { Input, Select, DateTimePicker } from "../ui";

export function AvailabilityPicker({ start, end, opening = false }) {
  return (
    <>
      <DateTimePicker
        name="start"
        label={opening ? "Opening start (IST)" : "Start (IST)"}
        defaultValue={start}
        required
      />
      <DateTimePicker
        name="end"
        label={opening ? "Opening end (IST)" : "End (IST)"}
        defaultValue={end}
        required
      />
    </>
  );
}
export function BudgetSelector({ bind }) {
  return (
    <>
      <Input
        type="number"
        label="Budget in INR (optional)"
        min="0.01"
        step="0.01"
        {...bind("budget", "")}
      />
      <Select label="Budget unit" {...bind("budget_unit", "total")}>
        <option value="total">Total</option>
        <option value="hour">Per hour</option>
      </Select>
      <Select label="Budget covers" {...bind("budget_scope", "whole_job")}>
        <option value="whole_job">Whole job</option>
        <option value="labour">Labour only</option>
      </Select>
    </>
  );
}
// Chat controls a draft. Manual search reads named fields through FormData.
export function BookingCriteria({ values, onEdit }) {
  function bind(name, fallback) {
    const value = values[name] ?? fallback;
    return onEdit
      ? {
          value,
          onChange: (e) =>
            onEdit({
              [name]:
                name === "experience" ? Number(e.target.value) : e.target.value,
            }),
        }
      : { name, defaultValue: value };
  }
  return (
    <>
      <BudgetSelector bind={bind} />
      <Input
        label="Minimum experience"
        type="number"
        min="0"
        max="80"
        {...bind("experience", 0)}
      />
    </>
  );
}
