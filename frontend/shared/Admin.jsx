import { Button, Alert } from "./components/ui";
import React, { useEffect, useState } from "react";
import { api } from "./api";
import { Input as Field } from "./components/ui";
import { ListingCard } from "./components/booking/ListingCard";

function ReviewForm({ listing, catalog, refresh, reloadCatalog }) {
  const [resolutions, setResolutions] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const category = catalog.find((c) => c.id === listing.category_id);
  async function createService(name) {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/admin/services", {
        category_id: listing.category_id,
        name,
      });
      await reloadCatalog();
      setResolutions((prev) => ({ ...prev, [name]: data.id }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function decide(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const values = Object.fromEntries(new FormData(event.target));
    try {
      await api.post(`/admin/listings/${listing.id}/review`, {
        ...values,
        resolutions,
      });
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div>
        {listing.custom_services.map((name) => (
          <div className="resolution" key={name}>
            <label>
              Resolve “{name}”
              <select
                value={resolutions[name] || ""}
                onChange={(e) =>
                  setResolutions({
                    ...resolutions,
                    [name]: Number(e.target.value),
                  })
                }
              >
                <option value="">Link to a catalog service</option>
                {category?.services.map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <Button
              className="quiet"
              disabled={busy}
              onClick={() => createService(name)}
            >
              Add “{name}” to catalog
            </Button>
          </div>
        ))}
      </div>
      <form onSubmit={decide}>
        <label>
          Decision
          <select name="decision">
            <option value="approved">Approve</option>
            <option value="changes_requested">Request changes</option>
            <option value="rejected">Reject</option>
            <option value="hidden">Hide</option>
          </select>
        </label>
        <label>
          Reason
          <textarea name="reason" maxLength={3000} />
        </label>
        <Button disabled={busy}>Save decision</Button>
      </form>
      {error && <Alert error>{error}</Alert>}
    </>
  );
}

export function Admin({ catalog, reloadCatalog }) {
  const [listings, setListings] = useState([]);
  const [showAll, setShowAll] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh() {
    setListings((await api.get("/admin/listings")).data);
    setSuggestions((await api.get("/admin/category-suggestions")).data);
  }
  useEffect(() => {
    refresh().catch((e) => setError(e.message));
  }, []);
  async function addCatalog(event, type) {
    event.preventDefault();
    const form = event.target;
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(form));
    if (data.category_id) data.category_id = Number(data.category_id);
    try {
      await api.post(`/admin/${type}`, data);
      await reloadCatalog();
      form.reset();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const pendingListings = listings.filter(
    (listing) => listing.status === "pending",
  );
  const displayedListings = showAll ? listings : pendingListings;
  return (
    <>
      <div className="section-heading">
        <h2 id="review">Listing review</h2>
        <span>{pendingListings.length} pending</span>
      </div>
      {error && <Alert error>{error}</Alert>}
      <div className="workspace-grid">
        <section>
          {!listings.length && (
            <p className="empty">No listings to review yet.</p>
          )}
          {listings.length > 0 && (
            <Button
              className="quiet mb-3"
              type="button"
              aria-pressed={showAll}
              onClick={() => setShowAll(!showAll)}
            >
              {showAll ? "Show pending only" : "Show all listings"}
            </Button>
          )}
          {!showAll && listings.length > 0 && !pendingListings.length && (
            <p className="empty" role="status">
              No listings awaiting review.
            </p>
          )}
          {displayedListings.map((l) => (
            <ListingCard key={l.id + l.status + l.reviews.length} listing={l}>
              <ReviewForm
                listing={l}
                catalog={catalog}
                refresh={refresh}
                reloadCatalog={reloadCatalog}
              />
            </ListingCard>
          ))}
        </section>
        <aside className="panel">
          <h2 id="catalog">Service catalog</h2>
          <h3>Add a category</h3>
          <form onSubmit={(e) => addCatalog(e, "categories")}>
            <Field
              label="Category name"
              name="name"
              required
              minLength={2}
              maxLength={120}
            />
            <Button disabled={busy}>Add category</Button>
          </form>
          <h3>Add a service</h3>
          <form onSubmit={(e) => addCatalog(e, "services")}>
            <label>
              Category
              <select name="category_id" required>
                <option value="">Choose category</option>
                {catalog.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <Field
              label="Service name"
              name="name"
              required
              minLength={2}
              maxLength={120}
            />
            <Button disabled={busy}>Add service</Button>
          </form>
          <h3>Category suggestions</h3>
          {suggestions.length ? (
            suggestions.map((s) => (
              <p key={s.id}>
                {s.name} · {s.status}
              </p>
            ))
          ) : (
            <p>No suggestions yet.</p>
          )}
        </aside>
      </div>
    </>
  );
}
