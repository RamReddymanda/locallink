import React, { useEffect, useRef, useState } from "react";
import { Star, X } from "lucide-react";
import { api } from "./api";

export function RatingSummary({ summary }) {
  if (!summary?.count) return <span>No reviews yet</span>;
  return (
    <span className="inline-flex items-center gap-1.5 font-bold text-ink">
      <Star
        size={16}
        className="fill-amber-300 text-amber-700"
        aria-hidden="true"
      />
      {summary.average.toFixed(1)}/5 · {summary.count}{" "}
      {summary.count === 1 ? "review" : "reviews"}
    </span>
  );
}

export function WorkerProfile({ listingId, onClose }) {
  const dialog = useRef(null);
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    dialog.current.showModal();
    api
      .get(`/listings/${listingId}/worker`, { signal: controller.signal })
      .then(({ data }) => setProfile(data))
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [listingId]);
  return (
    <dialog
      className="worker-profile"
      ref={dialog}
      onClose={onClose}
      aria-labelledby="worker-name"
    >
      <div className="card-top">
        <h2 id="worker-name">{profile?.name || "Worker profile"}</h2>
        <form method="dialog">
          <button className="quiet" aria-label="Close worker profile">
            <X size={18} aria-hidden="true" /> Close
          </button>
        </form>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!profile && !error && <p role="status">Loading reviews…</p>}
      {profile?.listings.map((listing) => (
        <section className="booking-fields" key={listing.id}>
          <h3>{listing.title}</h3>
          {!listing.customer_reviews.length && <p>No reviews yet</p>}
          {listing.customer_reviews.map((review, index) => (
            <div className="customer-review" key={index}>
              <strong>{review.rating}/5</strong>
              {" · "}
              <time dateTime={review.created_at}>
                {new Date(review.created_at).toLocaleDateString("en-IN", {
                  timeZone: "Asia/Kolkata",
                  dateStyle: "medium",
                })}
              </time>
              {review.updated_at && " · Edited"}
              <p>{review.comment}</p>
            </div>
          ))}
        </section>
      ))}
    </dialog>
  );
}

export function BookingReview({ bookingId, review, onSaved, refresh }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await api.request({
        method: review ? "put" : "post",
        url: `/bookings/${bookingId}/review`,
        data: {
          rating: Number(data.get("rating")),
          comment: data.get("comment"),
        },
      });
      setEditing(false);
      await onSaved(response.data);
    } catch (e) {
      setError(e.message);
      if (e.response?.status === 409) await refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="booking-fields">
      <h4>Your review</h4>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {review && !editing ? (
        <>
          <strong>{review.rating}/5</strong>
          <p className="review-comment">{review.comment}</p>
          <button
            className="quiet"
            onClick={() => {
              setError("");
              setEditing(true);
            }}
          >
            Edit review
          </button>
        </>
      ) : (
        <form onSubmit={submit}>
          <label>
            Rating
            <select name="rating" required defaultValue={review?.rating ?? ""}>
              <option value="" disabled>
                Choose a rating
              </option>
              {[1, 2, 3, 4, 5].map((rating) => (
                <option key={rating} value={rating}>
                  {rating}/5
                </option>
              ))}
            </select>
          </label>
          <label>
            Comment
            <textarea
              name="comment"
              required
              maxLength={3000}
              defaultValue={review?.comment}
            />
          </label>
          <div>
            <button disabled={busy}>
              {editing ? "Save changes" : "Post review"}
            </button>
            {editing && (
              <button
                type="button"
                disabled={busy}
                className="quiet"
                onClick={() => {
                  setEditing(false);
                  setError("");
                }}
              >
                Cancel edit
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
