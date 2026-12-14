import React from "react";

export function PortfolioPhotos({ photos, title }) {
  if (!photos?.length) return null;
  return (
    <div className="portfolio-photos">
      {photos.map((id, index) => (
        <a
          className="portfolio-photo"
          key={id}
          href={`/api/portfolio/${id}`}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open work photo ${index + 1} for ${title} in a new tab`}
        >
          <img
            src={`/api/portfolio/${id}`}
            alt={`Work photo ${index + 1} for ${title}`}
            loading="lazy"
            decoding="async"
          />
        </a>
      ))}
    </div>
  );
}
