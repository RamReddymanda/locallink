import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  Compass,
  GraduationCap,
  House,
  LogIn,
  LogOut,
  MapPin,
  Monitor,
  Search,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { api, apiBase, setCsrf } from "./api";
import { Professional } from "./Professional";
import { PortfolioPhotos } from "./PortfolioPhotos";
import { Admin } from "./Admin";
import { CustomerBooking, LocalityAdmin } from "./Booking";
import { RatingSummary, WorkerProfile } from "./Reviews";
import heroPhoto from "./neighborhood-hero.jpg";

const categoryIcons = {
  education: { Icon: GraduationCap, color: "bg-[#e9e6fc] text-[#4d3d94]" },
  labour: { Icon: Wrench, color: "bg-[#fbebd6] text-[#80511e]" },
  technical: { Icon: Monitor, color: "bg-[#dcefeb] text-[#155d51]" },
};

function Brand({ workspace }) {
  return (
    <a className="brand" href={workspace ? "/workspace/" : "/customer/"}>
      <span className="grid size-9 place-items-center rounded-xl bg-pine text-white">
        <House size={19} aria-hidden="true" />
      </span>
      Local Link
    </a>
  );
}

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
        <span className="tag" data-status={listing.status}>
          {listing.status.replaceAll("_", " ")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <MapPin size={14} aria-hidden="true" />
          {listing.localities?.length
            ? listing.localities.join(", ")
            : listing.area}
        </span>
      </div>
      <h3>{listing.title}</h3>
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
    </article>
  );
}

function Auth({ role, onSignedIn }) {
  const customer = role === "customer";
  const Heading = customer ? "h1" : "h2";
  const [register, setRegister] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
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
    <section
      className={customer ? "customer-account-form" : "panel auth"}
      id="account"
      aria-labelledby="account-title"
      tabIndex={-1}
    >
      <span
        className={`grid ${customer ? "size-12" : "size-11"} place-items-center rounded-xl bg-mint text-pine`}
      >
        {register && customer ? (
          <House size={22} aria-hidden="true" />
        ) : (
          <LogIn size={20} aria-hidden="true" />
        )}
      </span>
      <Heading
        id="account-title"
        className={customer ? "mt-4 text-3xl sm:text-4xl" : undefined}
      >
        {register
          ? "Create your account"
          : customer
            ? "Sign in"
            : "Sign in to Local Link"}
      </Heading>
      <p>
        {customer
          ? register
            ? "Create a customer account to request appointments."
            : "Find local professionals and manage your bookings."
          : register
            ? `Join as a ${role}. You can enroll in the other role later.`
            : "Manage your skills, availability, and service requests."}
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
          autoComplete={customer && !register ? "username" : "email"}
        />
        {customer ? (
          <div className="grid gap-1.5" key={register}>
            <label htmlFor="customer-password">Password</label>
            <div className="relative">
              <input
                className="pr-20"
                id="customer-password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                minLength={register ? 12 : undefined}
                maxLength={128}
                autoComplete={register ? "new-password" : "current-password"}
                aria-describedby={register ? "password-length" : undefined}
              />
              <button
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-1 bg-transparent px-2 text-pine hover:bg-mint"
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            {register && (
              <small id="password-length">Use at least 12 characters.</small>
            )}
          </div>
        ) : (
          <>
            <Field
              label="Password"
              name="password"
              type="password"
              required
              minLength={register ? 12 : undefined}
              maxLength={128}
              autoComplete={register ? "new-password" : "current-password"}
            />
            {register && <small>Use at least 12 characters.</small>}
          </>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button
          className={customer ? "mt-1 min-h-12" : undefined}
          disabled={busy}
        >
          {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
        </button>
      </form>
      <button
        type="button"
        className="text-button"
        disabled={busy}
        onClick={() => {
          setRegister(!register);
          setError("");
          setShowPassword(false);
        }}
      >
        {register
          ? "Already have an account? Sign in"
          : "New here? Create an account"}
      </button>
    </section>
  );
}

function CustomerAccount({ loading, error, onSignedIn }) {
  const main = useRef(null);
  useEffect(() => {
    const originalTitle = document.title;
    document.title = "Sign in · Local Link";
    main.current?.focus();
    return () => {
      document.title = originalTitle;
    };
  }, []);
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-white">
        <div className="page-width flex min-h-16 items-center justify-between gap-2">
          <Brand />
          <a className="nav-link" href="#explore">
            <ArrowLeft size={16} aria-hidden="true" />
            Browse services
          </a>
        </div>
      </header>
      <main
        ref={main}
        tabIndex={-1}
        className="page-width py-6 focus:outline-none sm:py-10 lg:py-14"
      >
        {error && (
          <p role="alert" className="error mb-4">
            {error}
          </p>
        )}
        <div className="customer-account">
          {loading ? (
            <p className="customer-account-form" role="status">
              Loading your account…
            </p>
          ) : (
            <Auth role="customer" onSignedIn={onSignedIn} />
          )}
          <div className="relative hidden min-h-96 bg-pine-deep md:block">
            <img
              className="hero-photo absolute inset-0"
              src={heroPhoto}
              alt=""
              loading="lazy"
            />
          </div>
        </div>
      </main>
    </div>
  );
}

export default function App({ site }) {
  const workspace = site === "workspace";
  const [hash, setHash] = useState(() => location.hash);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState([]);
  const [listings, setListings] = useState([]);
  const [listingsLoading, setListingsLoading] = useState(!workspace);
  const [listingsError, setListingsError] = useState("");
  const [profileListing, setProfileListing] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState(
    new URLSearchParams(location.search).get("q") || "",
  );
  const [adminView, setAdminView] = useState(true);
  const [busy, setBusy] = useState(false);
  const customerAccount = !workspace && hash === "#account" && !session;
  const signedIn = (data) => {
    setCsrf(data.csrf);
    setSession(data.user);
  };
  async function loadCatalog() {
    setCatalog((await api.get("/catalog")).data);
  }
  async function loadListings() {
    setListings((await api.get("/listings")).data);
    setListingsError("");
  }
  useEffect(() => {
    if (workspace) return;
    const syncHash = () => setHash(location.hash);
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, [workspace]);
  useEffect(() => {
    if (workspace || customerAccount) return;
    if (hash === "#explore" || (session && hash === "#appointment")) {
      document.getElementById(hash.slice(1))?.scrollIntoView();
    }
  }, [customerAccount, hash, session, workspace]);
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
    if (!workspace)
      loadListings()
        .catch((e) => setListingsError(e.message))
        .finally(() => setListingsLoading(false));
    return () => window.removeEventListener("session-expired", expired);
  }, [workspace]);
  useEffect(() => {
    if (workspace) return;
    function refreshListings() {
      if (document.visibilityState === "visible")
        loadListings().catch((e) => setListingsError(e.message));
    }
    window.addEventListener("focus", refreshListings);
    return () => window.removeEventListener("focus", refreshListings);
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
  const canBook = session?.roles.includes("customer");
  const appointmentHref = canBook ? "#appointment" : "#account";
  const visibleListings = listings.filter((listing) => {
    const category = catalog.find((c) => c.id === listing.category_id);
    return [
      listing.title,
      listing.description,
      listing.area,
      ...(listing.localities ?? []),
      category?.name,
      ...listing.services.map((service) => service.name),
    ]
      .join(" ")
      .toLowerCase()
      .includes(filter.trim().toLowerCase());
  });

  function updateFilter(value) {
    setFilter(value);
    const url = new URL(location.href);
    if (value) url.searchParams.set("q", value);
    else url.searchParams.delete("q");
    history.replaceState(null, "", url);
  }

  if (customerAccount) {
    return (
      <CustomerAccount
        loading={loading}
        error={error}
        onSignedIn={(data) => {
          signedIn(data);
          if (data.user.roles.includes("customer"))
            location.hash = "appointment";
        }}
      />
    );
  }

  return (
    <div className={workspace ? "min-h-dvh" : "min-h-dvh pb-20 sm:pb-0"}>
      <a
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3"
        href="#main"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 border-b border-line bg-white">
        <div className="page-width flex min-h-16 items-center justify-between gap-2">
          <Brand workspace={workspace} />
          {!workspace && (
            <nav
              aria-label="Customer navigation"
              className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-line bg-white px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] sm:static sm:justify-start sm:gap-1 sm:border-0 sm:bg-transparent sm:p-0"
            >
              <a
                className="nav-link flex-col gap-0 text-xs sm:flex-row sm:gap-1.5 sm:text-sm"
                href="#explore"
              >
                <Compass size={18} aria-hidden="true" />
                Explore
              </a>
              <a
                className="nav-link flex-col gap-0 text-xs sm:flex-row sm:gap-1.5 sm:text-sm"
                href={appointmentHref}
              >
                <CalendarDays size={18} aria-hidden="true" />
                Book
              </a>
              {canBook ? (
                <a
                  className="nav-link flex-col gap-0 text-xs sm:flex-row sm:gap-1.5 sm:text-sm"
                  href="#bookings"
                >
                  <BriefcaseBusiness size={18} aria-hidden="true" />
                  My bookings
                </a>
              ) : (
                !session && (
                  <a
                    className="nav-link flex-col gap-0 text-xs sm:flex-row sm:gap-1.5 sm:text-sm"
                    href="#account"
                  >
                    <LogIn size={18} aria-hidden="true" />
                    Sign in
                  </a>
                )
              )}
            </nav>
          )}
          <nav
            aria-label="Site and account"
            className="flex items-center gap-1"
          >
            <a
              className="nav-link"
              href={workspace ? "/customer/" : "/workspace/"}
            >
              {workspace ? (
                <Compass size={17} aria-hidden="true" />
              ) : (
                <BriefcaseBusiness size={17} aria-hidden="true" />
              )}
              <span className={session ? "hidden min-[390px]:inline" : ""}>
                {workspace ? "Customer site" : "Workspace"}
              </span>
              {session && (
                <span className="sr-only min-[390px]:hidden">
                  {workspace ? "Customer site" : "Workspace"}
                </span>
              )}
            </a>
            {session && (
              <button className="nav-link bg-transparent" onClick={logout}>
                <LogOut size={17} aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
                <span className="sr-only sm:hidden">Sign out</span>
              </button>
            )}
          </nav>
        </div>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className="page-width space-y-8 py-5 sm:space-y-10 sm:py-8"
      >
        {workspace ? (
          <section className="relative overflow-hidden rounded-3xl bg-pine-deep px-5 py-7 text-white sm:px-9 sm:py-9">
            <span
              className="absolute -top-24 -right-20 size-80 rounded-full border-[36px] border-white/5"
              aria-hidden="true"
            />
            <div className="relative">
              <BriefcaseBusiness
                className="mb-4 text-citrus"
                size={25}
                aria-hidden="true"
              />
              <h1 className="text-3xl sm:text-4xl">
                {session
                  ? `Welcome, ${session.name}`
                  : "Professional workspace"}
              </h1>
              <p className="mt-2 max-w-xl text-white/85">
                {canAdmin && adminView
                  ? "Review skill listings and manage the service catalog."
                  : "Manage your skill listings, publish availability, and respond to bookings."}
              </p>
            </div>
          </section>
        ) : (
          <>
            <section className="grid overflow-hidden rounded-3xl bg-pine-deep text-white shadow-panel md:grid-cols-[1fr_0.9fr]">
              <div className="flex flex-col items-start justify-center px-5 py-7 sm:px-9 sm:py-10 lg:px-12 lg:py-12">
                <span className="mb-3 inline-flex items-center gap-1.5 text-sm font-bold text-citrus">
                  <MapPin size={16} aria-hidden="true" />
                  Warangal
                </span>
                <h1 className="max-w-[12ch] text-[clamp(2.4rem,5vw,4rem)] leading-[1.03] tracking-[-0.045em]">
                  Find skilled help nearby
                </h1>
                <p className="mt-3 max-w-[35ch] text-sm text-white/85 sm:text-base">
                  Explore approved professionals for repairs, tutoring, and
                  more. Find someone available when you need them.
                </p>
                <a className="primary-link mt-5" href={appointmentHref}>
                  Find an appointment{" "}
                  <ArrowRight size={17} aria-hidden="true" />
                </a>
              </div>
              <div className="relative h-40 bg-mint sm:h-52 md:h-auto">
                <img
                  className="hero-photo absolute inset-0"
                  src={heroPhoto}
                  alt=""
                  width="1200"
                  height="800"
                  fetchPriority="high"
                />
              </div>
            </section>

            <section id="explore" tabIndex={-1} aria-labelledby="explore-title">
              <div className="section-heading">
                <h2 id="explore-title">Explore services</h2>
                {catalog.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-mint px-3 py-1 text-xs font-bold text-pine">
                    <ShieldCheck size={15} aria-hidden="true" />
                    Approved listings
                  </span>
                )}
              </div>
              {catalog.length > 0 && (
                <div className="mb-4 grid gap-2.5 sm:grid-cols-3 sm:gap-4">
                  {catalog.map((category) => {
                    const { Icon, color } = categoryIcons[
                      category.name.toLowerCase()
                    ] ?? {
                      Icon: BriefcaseBusiness,
                      color: "bg-mint text-pine",
                    };
                    const active =
                      category.name.toLowerCase() ===
                      filter.trim().toLowerCase();
                    return (
                      <button
                        className="group flex w-full items-center justify-start gap-3 rounded-2xl border border-line bg-white p-3 text-left text-ink shadow-panel hover:border-pine/40 hover:bg-mint/40 aria-pressed:border-pine aria-pressed:bg-mint sm:items-start sm:p-4"
                        type="button"
                        key={category.id}
                        aria-pressed={active}
                        onClick={() =>
                          updateFilter(active ? "" : category.name)
                        }
                      >
                        <span
                          className={`grid size-10 shrink-0 place-items-center rounded-xl ${color}`}
                        >
                          <Icon size={20} aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-display text-base font-extrabold capitalize">
                            {category.name}
                          </span>
                          <span className="mt-0.5 block text-xs leading-relaxed font-medium text-muted">
                            {category.services.map((s) => s.name).join(" · ")}
                          </span>
                        </span>
                        <ArrowRight
                          className="mt-1 shrink-0 text-pine"
                          size={16}
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
              <label className="relative block">
                <span className="sr-only">Search approved listings</span>
                <Search
                  className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-pine"
                  size={18}
                  aria-hidden="true"
                />
                <input
                  className="h-12 rounded-2xl bg-white pr-4 pl-12 shadow-panel"
                  type="search"
                  value={filter}
                  placeholder="Search services, professionals, or localities"
                  onChange={(event) => updateFilter(event.target.value)}
                />
              </label>
              <div className="mt-4">
                {listingsLoading ? (
                  <p className="empty" role="status">
                    Loading approved listings…
                  </p>
                ) : listingsError ? (
                  <p className="error" role="alert">
                    {listingsError}
                  </p>
                ) : visibleListings.length ? (
                  <div className="listing-grid">
                    {visibleListings.map((listing) => (
                      <ListingCard key={listing.id} listing={listing}>
                        <p>
                          <RatingSummary summary={listing.rating_summary} />
                        </p>
                        <button
                          className="quiet"
                          onClick={() => setProfileListing(listing.id)}
                        >
                          View worker profile{" "}
                          <ArrowRight size={16} aria-hidden="true" />
                        </button>
                      </ListingCard>
                    ))}
                  </div>
                ) : (
                  <div className="empty">
                    <h3>
                      {filter.trim()
                        ? "No matching listings"
                        : "No approved listings yet"}
                    </h3>
                    <p>
                      {filter.trim()
                        ? "Try a different service, name, or locality."
                        : "Approved professionals will appear here."}
                    </p>
                    {filter.trim() && (
                      <button
                        className="quiet mt-3"
                        onClick={() => updateFilter("")}
                      >
                        Clear search
                      </button>
                    )}
                  </div>
                )}
              </div>
            </section>
          </>
        )}

        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {loading ? (
          <p className="empty" id="account" role="status">
            Loading your account…
          </p>
        ) : !session ? (
          workspace && <Auth role="professional" onSignedIn={signedIn} />
        ) : workspace ? (
          <div className="space-y-5">
            {canAdmin && (
              <div className="tabs" role="group" aria-label="Workspace view">
                <button
                  aria-pressed={adminView}
                  onClick={() => setAdminView(true)}
                >
                  Admin review
                </button>
                <button
                  aria-pressed={!adminView}
                  onClick={() => setAdminView(false)}
                >
                  My professional profile
                </button>
              </div>
            )}
            {canAdmin && adminView ? (
              <>
                <Admin catalog={catalog} reloadCatalog={loadCatalog} />
                <LocalityAdmin />
              </>
            ) : canProfessional ? (
              <>
                <nav
                  aria-label="Professional tools"
                  className="flex flex-wrap gap-2"
                >
                  <a
                    className="nav-link border border-line bg-white"
                    href="#my-listings"
                  >
                    <BriefcaseBusiness size={17} aria-hidden="true" /> My
                    listings
                  </a>
                  <a
                    className="nav-link border border-line bg-white"
                    href="#availability"
                  >
                    <CalendarDays size={17} aria-hidden="true" /> Availability
                  </a>
                  <a
                    className="nav-link border border-line bg-white"
                    href="#bookings"
                  >
                    <CalendarDays size={17} aria-hidden="true" /> Requests and
                    jobs
                  </a>
                </nav>
                <Professional catalog={catalog} />
              </>
            ) : (
              <section className="panel">
                <h2>Offer your skills</h2>
                <p>Add professional enrollment to your account.</p>
                <button disabled={busy} onClick={() => enroll("professional")}>
                  Become a professional
                </button>
              </section>
            )}
          </div>
        ) : canBook ? (
          <div className="space-y-5">
            <CustomerBooking
              catalog={catalog}
              ratings={Object.fromEntries(
                listings.map((listing) => [listing.id, listing.rating_summary]),
              )}
              onReviewSaved={loadListings}
              openProfile={setProfileListing}
            />
          </div>
        ) : (
          <section className="panel" id="account" tabIndex={-1}>
            <h2>Book local services</h2>
            <p>
              Add customer enrollment to your account to request appointments.
            </p>
            <button disabled={busy} onClick={() => enroll("customer")}>
              Enroll as a customer
            </button>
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
      <footer className="border-t border-line bg-white">
        <div className="page-width flex min-h-18 flex-wrap items-center justify-between gap-2 py-3">
          <Brand workspace={workspace} />
          <a
            className="nav-link"
            href={workspace ? "/customer/" : "/workspace/"}
          >
            {workspace ? "Find a professional" : "Professional workspace"}
            <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
      </footer>
    </div>
  );
}
