import React from "react";
import { MapPin } from "lucide-react";
import { apiBase } from "../../api";
import { PortfolioPhotos } from "../../PortfolioPhotos";
import { Card, Badge } from "../ui";
export function ListingCard({ listing, children }) {
  return (
    <Card>
      <div className="card-top">
        <Badge status={listing.status} />
        <span className="inline-flex items-center gap-1.5">
          <MapPin size={14} aria-hidden="true" />
          {listing.localities?.length
            ? listing.localities.join(", ")
            : listing.area}
        </span>
      </div>
      <h3>{listing.title}</h3>
      {listing.professional &&
        !listing.title.includes(listing.professional) && (
          <p className="font-bold text-brand">{listing.professional}</p>
        )}
      <PortfolioPhotos photos={listing.portfolio} title={listing.title} />
      <p>{listing.description}</p>
      <div className="services">
        {listing.services.map((s) => (
          <span key={s.id}>{s.name}</span>
        ))}
        {listing.custom_services?.map((s) => (
          <span key={s}>{s} · proposed</span>
        ))}
      </div>
      <p>{listing.experience} years of experience</p>
      {(listing.price_options || []).map((option) => (
        <p key={option.id}>
          <strong>{option.title}</strong>
          {" · "}
          {option.amount
            ? `₹${option.amount}${option.kind === "hourly" ? " per hour" : ""}`
            : "Custom estimate"}
          {option.visit_fee && ` · ₹${option.visit_fee} assessment fee`}
          {option.included_scope && ` · Includes ${option.included_scope}`}
          {option.exclusions && ` · Excludes ${option.exclusions}`}
        </p>
      ))}
      {listing.details && <p>{listing.details}</p>}
      {listing.proofs?.map((p) => (
        <p key={p.id}>
          <a href={`${apiBase}/proofs/${p.id}`}>
            Download {p.kind} · {p.filename}
          </a>
        </p>
      ))}
      {listing.reviews?.map((r, i) => (
        <p key={i} className="review">
          {r.decision.replaceAll("_", " ")} · {r.reason || "Approved"} ·{" "}
          {new Date(r.date).toLocaleDateString()}
        </p>
      ))}
      {children}
    </Card>
  );
}
