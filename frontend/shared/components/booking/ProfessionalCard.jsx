import { Button } from "../ui";
import React from "react";
import { PortfolioPhotos } from "../../PortfolioPhotos";
import { RatingSummary } from "../../Reviews";
export const estimateNotice =
  "The final amount may vary if the work or materials change. The professional must send a revised amount for your approval.";
export const time = (value) =>
  new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " IST";
import { Distance } from "../../VisitLocation";
export function ProfessionalCard({ row, select, rating, openProfile }) {
  return (
    <article className="booking-fields">
      <h4>
        {row.professional} · {row.title}
      </h4>
      <Distance row={row} />
      <PortfolioPhotos photos={row.portfolio} title={row.listing_title} />
      {openProfile && (
        <p>
          <RatingSummary summary={rating ?? row.rating_summary} />{" "}
          <Button
            className="quiet"
            type="button"
            onClick={() => openProfile(row.listing_id)}
          >
            View worker profile
          </Button>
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
        <Button type="button" onClick={select}>
          {row.quote_reason ? "Request estimate" : "Review appointment"}
        </Button>
      )}
    </article>
  );
}
