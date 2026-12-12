import React, { useEffect, useState } from "react";
import { api, setCsrf } from "./api";
import { Professional } from "./Professional";
import { Admin } from "./Admin";
import { CustomerBooking, LocalityAdmin } from "./Booking";
import { RatingSummary, WorkerProfile } from "./Reviews";

export function Field({ label, ...props }) {
  return (
    <label>
      {label}
      <input {...props} />
    </label>
  );
}

export function ListingCard({ listing, children }) {
  return (
    <article className="card">
      <div className="card-top">
        <span className="tag">{listing.status.replaceAll("_", " ")}</span>
        <span>
          {listing.localities?.length
            ? listing.localities.join(", ")
            : listing.area}
        </span>
      </div>
      <h3>{listing.title}</h3>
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
      {listing.portfolio?.map((id) => (
        <img
          className="portfolio"
          key={id}
          src={`/api/portfolio/${id}`}
          alt={`Portfolio example for ${listing.title}`}
        />
      ))}
      {listing.proofs?.map((p) => (
        <p key={p.id}>
          <a href={`/api/proofs/${p.id}`}>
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
    </article>
  );
}

function Auth({ role, onSignedIn }) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const values = Object.fromEntries(new FormData(event.target));
    if (register) values.role = role;
    try {
      const { data } = await api.post(
        `/auth/${register ? "register" : "login"}`,
        values,
      );
      onSignedIn(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel auth">
      <h2>{register ? "Create your account" : "Welcome back"}</h2>
      <p>
        {register
          ? `Join as a ${role}. You can enroll in the other role later.`
          : "Sign in to your Local Link account."}
      </p>
      <form onSubmit={submit}>
        {register && (
          <Field
            label="Your name"
            name="name"
            required
            maxLength={120}
            autoComplete="name"
          />
        )}
        <Field
          label="Email"
          name="email"
          type="email"
          required
          autoComplete="email"
        />
        <Field
          label="Password"
          name="password"
          type="password"
          required
          minLength={12}
          maxLength={128}
          autoComplete={register ? "new-password" : "current-password"}
        />
        <small>Use at least 12 characters.</small>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button disabled={busy}>
          {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
        </button>
      </form>
      <button
        className="text-button"
        onClick={() => {
          setRegister(!register);
          setError("");
        }}
      >
        {register
          ? "Already have an account? Sign in"
          : "New here? Create an account"}
      </button>
    </section>
  );
}

export default function App({ site }) {
  const workspace = site === "workspace";
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState([]);
  const [listings, setListings] = useState([]);
  const [profileListing, setProfileListing] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState(
    new URLSearchParams(location.search).get("q") || "",
  );
  const [adminView, setAdminView] = useState(true);
  const [busy, setBusy] = useState(false);
  const signedIn = (data) => {
    setCsrf(data.csrf);
    setSession(data.user);
  };
  async function loadCatalog() {
    setCatalog((await api.get("/catalog")).data);
  }
  async function loadListings() {
    setListings((await api.get("/listings")).data);
  }
  useEffect(() => {
    const expired = () => setSession(null);
    window.addEventListener("session-expired", expired);
    api
      .get("/auth/me")
      .then((r) => signedIn(r.data))
      .catch((e) => {
        if (e.response?.status !== 401) setError(e.message);
      })
      .finally(() => setLoading(false));
    loadCatalog().catch((e) => setError(e.message));
    if (!workspace) loadListings().catch((e) => setError(e.message));
    return () => window.removeEventListener("session-expired", expired);
  }, [workspace]);
  async function enroll(role) {
    setBusy(true);
    setError("");
    try {
      setSession((await api.post("/auth/enroll", { role })).data);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    try {
      await api.post("/auth/logout");
      setSession(null);
      setCsrf("");
    } catch (e) {
      setError(e.message);
    }
  }
  const canProfessional = session?.roles.includes("professional");
  const canAdmin = session?.roles.includes("admin");
  return (
    <>
      <header>
        <a className="brand" href={workspace ? "/workspace/" : "/customer/"}>
          local<span>link</span>
          <i />
        </a>
        <nav>
          <a href={workspace ? "/customer/" : "/workspace/"}>
            {workspace ? "Find a professional ↗" : "Professional workspace ↗"}
          </a>
          {session && (
            <button className="quiet" onClick={logout}>
              Sign out
            </button>
          )}
        </nav>
      </header>
      <main>
        <section className="hero">
          <p className="eyebrow">
            {workspace
              ? "YOUR PROFESSIONAL WORKSPACE"
              : "GOOD PEOPLE. LOCAL EXPERTISE."}
          </p>
          <h1>
            {workspace
              ? "Your skills.\nMore possibilities."
              : "Find the right\nprofessional nearby."}
          </h1>
          <p>
            {workspace
              ? "Share what you do, submit your services and follow every review."
              : "Explore local expertise, from everyday repairs to the next lesson."}
          </p>
        </section>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {loading ? (
          <p role="status">Loading your account…</p>
        ) : !session ? (
          <Auth
            role={workspace ? "professional" : "customer"}
            onSignedIn={signedIn}
          />
        ) : (
          <>
            <div className="welcome">
              <h2>Hello, {session.name}</h2>
              <span>{session.roles.join(" · ")}</span>
            </div>
            {workspace && canAdmin && (
              <div className="tabs">
                <button onClick={() => setAdminView(true)}>Admin review</button>
                <button onClick={() => setAdminView(false)}>
                  My professional profile
                </button>
              </div>
            )}
            {workspace && canAdmin && adminView ? (
              <>
                <Admin catalog={catalog} reloadCatalog={loadCatalog} />
                <LocalityAdmin />
              </>
            ) : workspace && canProfessional ? (
              <Professional catalog={catalog} />
            ) : workspace ? (
              <section className="panel">
                <h2>Offer your skills</h2>
                <p>Add professional enrollment to your account.</p>
                <button disabled={busy} onClick={() => enroll("professional")}>
                  Become a professional
                </button>
              </section>
            ) : session.roles.includes("customer") ? (
              <CustomerBooking
                catalog={catalog}
                ratings={Object.fromEntries(
                  listings.map((l) => [l.id, l.rating_summary]),
                )}
                onReviewSaved={loadListings}
                openProfile={setProfileListing}
              />
            ) : (
              <button disabled={busy} onClick={() => enroll("customer")}>
                Enroll as a customer
              </button>
            )}
          </>
        )}
        {!workspace && (
          <section className="discovery">
            <div className="section-heading">
              <div>
                <p className="eyebrow">EXPLORE YOUR NEIGHBOURHOOD</p>
                <h2>Services for your everyday</h2>
              </div>
              <span>{listings.length} approved listings</span>
            </div>
            <div className="category-grid">
              {catalog.map((c) => (
                <button
                  className="category"
                  key={c.id}
                  onClick={() => {
                    setFilter(c.name);
                    history.replaceState(
                      null,
                      "",
                      `?q=${encodeURIComponent(c.name)}`,
                    );
                  }}
                >
                  <h3>{c.name}</h3>
                  <p>{c.services.map((s) => s.name).join(" · ")}</p>
                  <span>Explore services ↗</span>
                </button>
              ))}
            </div>
            <Field
              label="Search approved listings"
              value={filter}
              placeholder="Try tutoring or plumbing"
              onChange={(e) => {
                setFilter(e.target.value);
                history.replaceState(
                  null,
                  "",
                  `?q=${encodeURIComponent(e.target.value)}`,
                );
              }}
            />
            <div className="listing-grid">
              {listings
                .filter((l) =>
                  `${l.title} ${l.description} ${l.area} ${catalog.find((c) => c.id === l.category_id)?.name} ${l.services.map((s) => s.name).join(" ")}`
                    .toLowerCase()
                    .includes(filter.toLowerCase()),
                )
                .map((l) => (
                  <ListingCard key={l.id} listing={l}>
                    <p>
                      <RatingSummary summary={l.rating_summary} />
                    </p>
                    <button
                      className="quiet"
                      onClick={() => setProfileListing(l.id)}
                    >
                      View worker profile
                    </button>
                  </ListingCard>
                ))}
            </div>
            {!listings.length && (
              <div className="empty">
                <h3>Local expertise is on its way</h3>
                <p>Approved professional listings will appear here.</p>
              </div>
            )}
          </section>
        )}
      </main>
      {profileListing !== null && (
        <WorkerProfile
          key={profileListing}
          listingId={profileListing}
          onClose={() => setProfileListing(null)}
        />
      )}
      <footer>
        <span className="brand">locallink</span>
        <p>Built around your neighbourhood.</p>
      </footer>
    </>
  );
}
