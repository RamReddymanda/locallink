import { Link, useNavigate, useParams } from "react-router-dom";
import { Skeleton, toast } from "./Shell";
import { Section } from "./components/layout";
import { Button, Alert } from "./components/ui";
import React, { useEffect, useState } from "react";
import { api } from "./api";
import { Input as Field } from "./components/ui";
import { ListingCard } from "./components/booking/ListingCard";
import { ListingBookingFields, ProfessionalBooking } from "./Booking";

export function Professional({ catalog, mode }) {
  const { id } = useParams(),
    navigate = useNavigate();
  const [listings, setListings] = useState(null),
    [error, setError] = useState("");
  async function refresh() {
    setListings((await api.get("/professional/listings")).data);
  }
  useEffect(() => {
    refresh().catch((e) => setError(e.message));
  }, []);
  if (error) return <Alert error>{error}</Alert>;
  if (!listings) return <Skeleton />;
  if (mode === "calendar") return <ProfessionalBooking listings={listings} />;
  const listing = listings.find((l) => String(l.id) === id);
  if (id && !listing) return <Alert error>Listing unavailable</Alert>;
  if (mode === "proofs")
    return (
      <ListingCard listing={listing}>
        <ProofUpload listingId={listing.id} refresh={refresh} />
      </ListingCard>
    );
  if (mode === "form")
    return (
      <SkillForm
        key={id || "new"}
        listing={listing}
        catalog={catalog}
        saved={() => {
          toast("Submitted for review");
          navigate("/professional/skills", { replace: true });
          refresh().catch((e) => setError(e.message));
        }}
      />
    );
  return (
    <>
      <Link className="cta" to="/professional/skills/new">
        + Add skill
      </Link>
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
            <div className="flex flex-wrap gap-2">
              <Link className="nav-link" to={l.id + "/edit"}>
                Edit and resubmit
              </Link>
              <Link className="nav-link" to={l.id + "/proofs"}>
                Photos & certificates
              </Link>
            </div>
          </ListingCard>
        ))}
      </section>
    </>
  );
}
function SkillForm({ listing, catalog, saved }) {
  const editing = listing?.id;
  const [categoryId, setCategoryId] = useState(
    String(listing?.category_id || ""),
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [areas, setAreas] = useState([]);
  const [areaIds, setAreaIds] = useState(listing?.service_area_ids || []);
  const [prices, setPrices] = useState(listing?.price_options || []);
  const category = catalog.find((c) => c.id === Number(categoryId));
  useEffect(() => {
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
      base_area_id: Number(values.base_area_id) || null,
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
      saved();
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
    <Section>
      <h2>{editing ? "Edit skill listing" : "Submit a skill listing"}</h2>
      <p className="text-sm">
        Add the details customers need to choose your service.
      </p>
      <form id="listing-form" onSubmit={submit}>
        <Field
          label="Listing title"
          name="title"
          defaultValue={listing?.title}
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
                <input
                  type="checkbox"
                  name="service_ids"
                  defaultChecked={listing?.services.some(
                    (item) => item.id === s.id,
                  )}
                  value={s.id}
                />
                {s.name}
              </label>
            ))}
          </fieldset>
        )}
        <Field
          label="Missing a service? Add custom names, separated by commas"
          name="custom_services"
          defaultValue={listing?.custom_services.join(", ")}
          placeholder="Advanced algebra, Exam preparation"
        />
        <label>
          Description
          <textarea
            name="description"
            defaultValue={listing?.description}
            required
            minLength={10}
            maxLength={5000}
          />
        </label>
        <div className="form-row">
          <Field
            label="Years of experience"
            name="experience"
            defaultValue={listing?.experience}
            type="number"
            min="0"
            max="80"
            required
          />
          <Field
            label="Public area label (optional)"
            name="area"
            defaultValue={listing?.area}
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
          Usual work base for nearby searches
          <select
            name="base_area_id"
            key={areas.length}
            defaultValue={listing?.base_area_id || ""}
          >
            <option value="">Select a covered locality (optional)</option>
            {areas
              .filter((a) => areaIds.includes(a.id) && a.centre)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.locality}
                </option>
              ))}
          </select>
        </label>
        <label>
          What is included and other service details
          <textarea
            name="details"
            defaultValue={listing?.details}
            maxLength={3000}
            placeholder="For example, parts are charged separately."
          />
        </label>
        <Button disabled={busy}>
          {busy ? "Please wait…" : "Submit for review →"}
        </Button>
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
          <Button disabled={busy}>Send suggestion</Button>
        </form>
      </details>
      {error && <Alert error>{error}</Alert>}
      {notice && <Alert>{notice}</Alert>}
    </Section>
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
        <Button disabled={busy}>Upload for review</Button>
      </form>
      {status && <p role="status">{status}</p>}
      {error && <Alert error>{error}</Alert>}
    </details>
  );
}
