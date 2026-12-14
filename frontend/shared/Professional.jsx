import React, { useEffect, useState } from "react";
import { api } from "./api";
import { Field, ListingCard } from "./App";
import { ListingBookingFields, ProfessionalBooking } from "./Booking";

export function Professional({ catalog }) {
  const [listings, setListings] = useState([]);
  const [categoryId, setCategoryId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [areas, setAreas] = useState([]);
  const [areaIds, setAreaIds] = useState([]);
  const [prices, setPrices] = useState([]);
  const category = catalog.find((c) => c.id === Number(categoryId));
  async function refresh() {
    setListings((await api.get("/professional/listings")).data);
  }
  useEffect(() => {
    refresh().catch((e) => setError(e.message));
    api
      .get("/service-areas")
      .then(({ data }) => setAreas(data))
      .catch((e) => setError(e.message));
  }, []);
  async function submit(event) {
    event.preventDefault();
    const form = event.target;
    const values = Object.fromEntries(new FormData(form));
    const data = {
      ...values,
      area: values.area.trim() || "Warangal",
      service_area_ids: areaIds,
      category_id: Number(categoryId),
      experience: Number(values.experience),
      service_ids: new FormData(form).getAll("service_ids").map(Number),
      custom_services: values.custom_services
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    };
    if (prices.length)
      data.price_options = prices.map((option) => ({
        ...option,
        amount: option.kind === "quote_required" ? null : option.amount,
        visit_fee:
          option.kind === "quote_required" ? option.visit_fee || null : null,
        service_ids: option.service_ids.filter((id) =>
          data.service_ids.includes(id),
        ),
      }));
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.request({
        method: editing ? "put" : "post",
        url: editing
          ? `/professional/listings/${editing}`
          : "/professional/listings",
        data,
      });
      form.reset();
      setEditing(null);
      setCategoryId("");
      setAreaIds([]);
      setPrices([]);
      setNotice("Your listing was submitted for review.");
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function suggest(event) {
    event.preventDefault();
    const form = event.target;
    setBusy(true);
    try {
      await api.post("/professional/category-suggestions", {
        name: new FormData(form).get("name"),
      });
      setNotice("Category suggestion sent for admin review.");
      form.reset();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="workspace-grid">
      <section className="panel">
        <h2>{editing ? "Edit skill listing" : "Submit a skill listing"}</h2>
        <p className="text-sm">
          Add the details customers need to choose your service.
        </p>
        <form id="listing-form" onSubmit={submit}>
          <Field
            label="Listing title"
            name="title"
            placeholder="Maths tutoring for school students"
            required
            minLength={2}
            maxLength={120}
          />
          <label>
            Category
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              required
            >
              <option value="">Choose a category</option>
              {catalog.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {category && (
            <fieldset key={category.id}>
              <legend>Services you offer</legend>
              {category.services.map((s) => (
                <label className="checkbox" key={s.id}>
                  <input type="checkbox" name="service_ids" value={s.id} />
                  {s.name}
                </label>
              ))}
            </fieldset>
          )}
          <Field
            label="Missing a service? Add custom names, separated by commas"
            name="custom_services"
            placeholder="Advanced algebra, Exam preparation"
          />
          <label>
            Description
            <textarea
              name="description"
              required
              minLength={10}
              maxLength={5000}
            />
          </label>
          <div className="form-row">
            <Field
              label="Years of experience"
              name="experience"
              type="number"
              min="0"
              max="80"
              required
            />
            <Field
              label="Public area label (optional)"
              name="area"
              placeholder="Warangal"
              maxLength={120}
            />
          </div>
          <ListingBookingFields
            areas={areas}
            areaIds={areaIds}
            setAreaIds={setAreaIds}
            prices={prices}
            setPrices={setPrices}
            services={category?.services ?? []}
          />
          <label>
            What is included and other service details
            <textarea
              name="details"
              maxLength={3000}
              placeholder="For example, parts are charged separately."
            />
          </label>
          <button disabled={busy}>
            {busy ? "Please wait…" : "Submit for review →"}
          </button>
        </form>
        <details>
          <summary>Suggest a missing category</summary>
          <form onSubmit={suggest}>
            <Field
              label="Category name"
              name="name"
              minLength={2}
              maxLength={120}
              required
            />
            <button disabled={busy}>Send suggestion</button>
          </form>
        </details>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="notice">
            {notice}
          </p>
        )}
      </section>
      <section
        id="my-listings"
        tabIndex={-1}
        aria-labelledby="my-listings-title"
        className="space-y-3"
      >
        <h2 id="my-listings-title">Your listings</h2>
        <p>
          Each skill is reviewed independently. Changes return a listing to
          review.
        </p>
        {!listings.length && (
          <p className="empty">Your first listing starts here.</p>
        )}
        {listings.map((l) => (
          <ListingCard key={l.id} listing={l}>
            <button
              className="quiet"
              onClick={() => {
                const form = document.getElementById("listing-form");
                for (const name of [
                  "title",
                  "description",
                  "experience",
                  "area",
                  "details",
                ])
                  form.elements[name].value = l[name];
                form.elements.custom_services.value =
                  l.custom_services.join(", ");
                setCategoryId(String(l.category_id));
                setEditing(l.id);
                setAreaIds(l.service_area_ids);
                setPrices(l.price_options);
                setTimeout(
                  () =>
                    form
                      .querySelectorAll("[name=service_ids]")
                      .forEach((input) => {
                        input.checked = l.services.some(
                          (s) => s.id === Number(input.value),
                        );
                      }),
                  0,
                );
                form.scrollIntoView({ behavior: "smooth" });
              }}
            >
              Edit and resubmit
            </button>
            <ProofUpload listingId={l.id} refresh={refresh} />
          </ListingCard>
        ))}
      </section>
      <ProfessionalBooking listings={listings} />
    </div>
  );
}

function ProofUpload({ listingId, refresh }) {
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState("certificate");
  async function submit(event) {
    event.preventDefault();
    setError("");
    setStatus("");
    setBusy(true);
    const form = event.target;
    const values = new FormData(form);
    const file = values.get("file");
    try {
      if (file.size > 2 * 1024 * 1024)
        throw new Error("Choose a file under 2 MB");
      const content = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(new Error("Could not read this file"));
        reader.readAsDataURL(file);
      });
      await api.post(`/professional/listings/${listingId}/proofs`, {
        filename: file.name,
        kind: values.get("kind"),
        content_type: file.type,
        content,
        public_requested: values.get("public_requested") === "on",
      });
      form.reset();
      setKind("certificate");
      setStatus("Upload received. This listing is awaiting review.");
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>Upload a photo or document</summary>
      <form onSubmit={submit}>
        <label>
          File type
          <select
            name="kind"
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="certificate">Private document</option>
            <option value="photo">Portfolio photo</option>
          </select>
        </label>
        <Field
          key={kind}
          label={
            kind === "photo"
              ? "PNG or JPEG, up to 2 MB"
              : "PDF, PNG or JPEG, up to 2 MB"
          }
          name="file"
          type="file"
          accept={
            kind === "photo"
              ? "image/png,image/jpeg"
              : "application/pdf,image/png,image/jpeg"
          }
          required
        />
        {kind === "photo" ? (
          <label className="checkbox">
            <input type="checkbox" name="public_requested" />
            Show this photo on my customer card after approval
          </label>
        ) : (
          <p>Only you and authorized reviewers can see this document.</p>
        )}
        <button disabled={busy}>Upload for review</button>
      </form>
      {status && <p role="status">{status}</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </details>
  );
}
