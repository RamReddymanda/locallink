import { Button } from "../ui";
import React from "react";
import { ProfessionalCard } from "./ProfessionalCard";
export const preferences = {
  price: "Lowest price",
  experience: "Most experience",
  earliest: "Earliest opening",
};
export function BookingSummary({
  criteria,
  row,
  services,
  areas,
  busy,
  send,
  chat = false,
}) {
  return (
    <div className="rounded-2xl bg-brand-soft p-4 space-y-2">
      <h3>{chat ? "My recommendation" : "Auto-match"}</h3>
      <p>
        {services
          .filter((s) => criteria.service_ids.includes(s.id))
          .map((s) => s.name)
          .join(", ")}{" "}
        · {areas.find((a) => a.id === criteria.area_id)?.locality} ·{" "}
        {preferences[criteria.preference]}
      </p>
      <p className="break-words">{criteria.job_description}</p>
      <p>
        {criteria.budget
          ? "Up to ₹" +
            criteria.budget +
            (criteria.budget_unit === "hour" ? "/hour" : " total") +
            " · " +
            criteria.budget_scope.replace("_", " ")
          : "No budget limit"}{" "}
        · {criteria.experience || 0}+ years
      </p>
      <ProfessionalCard row={row} />
      <p>
        {row.price_scope.replace("_", " ")} ·{" "}
        {row.exclusions || row.included_scope
          ? "See scope above."
          : "Inclusions unspecified. Check materials with the professional."}
      </p>
      <p>
        {row.professional} ranks first for{" "}
        {preferences[criteria.preference].toLowerCase()} among available priced
        matches. Confirmation requires their acceptance.
      </p>
      <Button type="button" disabled={busy} onClick={send}>
        {busy
          ? "Sending…"
          : chat
            ? "Send booking request"
            : "Auto-match and request"}
      </Button>
    </div>
  );
}
