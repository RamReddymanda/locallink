import React, { lazy, useState, useEffect } from "react";
import {
  Routes,
  Route,
  Link,
  Navigate,
  useParams,
  useLocation,
  useSearchParams,
} from "react-router-dom";
import {
  BriefcaseBusiness,
  Search,
  SlidersHorizontal,
  X,
  ArrowRight,
  MessagesSquare,
  Sparkles,
  CalendarDays,
} from "lucide-react";
import { Guard, useAccount } from "../shared/App";
import { Locate, localKm, Distance } from "../shared/VisitLocation";
import { useAreas } from "../shared/bookingUtils";
import { api } from "../shared/api";
import { Skeleton, Choice } from "../shared/Shell";
import { RatingSummary, WorkerProfile } from "../shared/Reviews";
import { ListingCard } from "../shared/components/booking/ListingCard";
import { PortfolioPhotos } from "../shared/PortfolioPhotos";
import { Button, Modal, Alert } from "../shared/components/ui";
import education from "./education.svg";
import labour from "./labour.svg";
import technical from "./technical.svg";
import hero from "../shared/neighborhood-hero.jpg";
const Appointment = lazy(() => import("../shared/Appointment"));
const History = lazy(() => import("../shared/History"));
const categoryArt = new Map(Object.entries({ education, labour, technical }));

export default function Customer() {
  const { catalog } = useAccount();
  const [listings, setListings] = useState(null),
    [error, setError] = useState("");
  const { pathname } = useLocation();
  const discovery =
    pathname === "/" ||
    /^\/(search|categories|professionals|book)(\/|$)/.test(pathname);
  useEffect(() => {
    if (!discovery) return;
    let active = true;
    async function refresh() {
      try {
        const { data } = await api.get("/listings");
        if (active) {
          setListings(data);
          setError("");
        }
      } catch (e) {
        if (active) setError(e.message);
      }
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, [discovery]);
  const page = (
    <Discover
      catalog={catalog}
      listings={listings || []}
      loading={!listings && !error}
    />
  );
  return (
    <>
      {discovery && error && <Alert error>{error}</Alert>}
      <Routes>
        <Route index element={page} />
        <Route path="search" element={page} />
        <Route path="categories/:categoryId" element={page} />
        <Route
          path="professionals/:id"
          element={<Profile listings={listings} />}
        />
        <Route element={<Guard role="customer" />}>
          <Route
            path="book"
            element={
              <div className="grid gap-3">
                <Choice
                  icon={Search}
                  title="Find a professional"
                  to="/book/appointment"
                >
                  Compare available times and prices
                </Choice>
                <Choice
                  icon={Sparkles}
                  title="Auto-match"
                  to="/book/appointment?preference=price"
                >
                  Choose what matters most to you
                </Choice>
                <Choice
                  icon={MessagesSquare}
                  title="Chat to book"
                  to="/book/chat"
                >
                  Describe the work in your own words
                </Choice>
              </div>
            }
          />
          <Route
            path="book/:step/*"
            element={
              <Appointment
                catalog={catalog}
                ratings={Object.fromEntries(
                  (listings || []).map((l) => [l.id, l.rating_summary]),
                )}
              />
            }
          />
          <Route path="bookings/:id?" element={<History role="customer" />} />
          <Route
            path="notifications"
            element={<History role="customer" notes />}
          />
        </Route>
        <Route path="*" element={<Navigate replace to="/" />} />
      </Routes>
    </>
  );
}
function Profile({ listings }) {
  const { id } = useParams();
  const [params] = useSearchParams();
  const areaId = Number(params.get("area_id"));
  const listing = listings?.find((l) => String(l.id) === id);
  return (
    <>
      {listing && (
        <ListingCard listing={listing}>
          {listing.services.map((service) => (
            <Link
              key={service.id}
              className="cta"
              to={
                "/book/appointment?service_ids=" +
                service.id +
                (areaId ? "&area_id=" + areaId : "")
              }
            >
              Check availability · {service.name}
            </Link>
          ))}
        </ListingCard>
      )}
      <WorkerProfile key={id} listingId={id} />
    </>
  );
}
function Discover({ catalog, listings, loading }) {
  const { pathname } = useLocation(),
    home = pathname === "/";
  const { categoryId } = useParams();
  const category = catalog.find((c) => String(c.id) === categoryId);
  const [params, update] = useSearchParams();
  const filters = Object.fromEntries(params),
    filter = filters.q || "",
    shown = home ? 3 : Number(filters.limit) || 6;
  const { areas } = useAreas();
  const selectedArea = areas.find((a) => a.locality === filters.locality);
  const distances = new Map(
    areas.map((a) => [a.id, localKm(selectedArea?.centre, a.centre)]),
  );
  const [sheet, show] = useState(false);
  function refine(field, value) {
    const next = new URLSearchParams(params);
    next.delete("limit");
    if (value) next.set(field, value);
    else next.delete(field);
    update(next, { replace: true });
  }
  const updateFilter = (value) => refine("q", value);
  const localities = [
    ...new Set([
      ...areas.map((a) => a.locality),
      ...listings.flatMap((l) => l.localities || []),
    ]),
  ].sort();
  const terms = filter.toLowerCase().trim().split(/\s+/);
  const visibleListings = listings.filter((l) => {
    const category = catalog.find((c) => c.id === l.category_id);
    const text = [
      l.professional,
      l.title,
      l.description,
      l.area,
      ...(l.localities || []),
      category?.name,
      ...l.services.map((s) => s.name),
      ...l.price_options.map((o) => o.title),
    ]
      .join(" ")
      .toLowerCase();
    return (
      (!categoryId || String(l.category_id) === categoryId) &&
      terms.every((term) => text.includes(term)) &&
      (!filters.service ||
        l.services.some((s) => s.id === Number(filters.service))) &&
      (!filters.locality || l.localities.includes(filters.locality)) &&
      l.experience >= Number(filters.years || 0)
    );
  });
  if (selectedArea?.centre && !filters.order)
    visibleListings.sort(
      (a, b) =>
        (distances.get(a.base_area_id) ?? Infinity) -
        (distances.get(b.base_area_id) ?? Infinity),
    );
  if (filters.order === "experience")
    visibleListings.sort((a, b) => b.experience - a.experience);
  if (filters.order === "rating")
    visibleListings.sort(
      (a, b) =>
        (b.rating_summary?.average || 0) - (a.rating_summary?.average || 0),
    );
  const filtering =
    filter.trim() ||
    filters.service ||
    filters.locality ||
    filters.years ||
    filters.order;

  const controls = (
    <>
      {" "}
      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <label>
          Service
          <select
            value={filters.service || ""}
            onChange={(e) => refine("service", e.target.value)}
          >
            <option value="">All services</option>
            {catalog
              .flatMap((c) => c.services)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Locality
          <select
            value={filters.locality || ""}
            onChange={(e) => refine("locality", e.target.value)}
          >
            <option value="">All localities</option>
            {localities.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <label>
          Experience
          <select
            value={filters.years || ""}
            onChange={(e) => refine("years", e.target.value)}
          >
            <option value="">Any experience</option>
            {[1, 3, 5, 10].map((y) => (
              <option key={y} value={y}>
                {y}+ years
              </option>
            ))}
          </select>
        </label>
        <label>
          Sort by
          <select
            value={filters.order || ""}
            onChange={(e) => refine("order", e.target.value)}
          >
            <option value="">
              {selectedArea?.centre ? "Nearest work area" : "Default order"}
            </option>
            <option value="rating">Highest rated</option>
            <option value="experience">Most experience</option>
          </select>
        </label>
      </div>
    </>
  );
  return (
    <div className="space-y-4 sm:space-y-6">
      {home ? (
        <>
          <section className="welcome">
            <div>
              <h2>
                How can we
                <br />
                help today?
              </h2>
              <Link to="/search">
                <Search size={20} />
                Search services or professionals
              </Link>
            </div>
            <img src={hero} alt="" />
          </section>
          <section>
            <div className="section-heading">
              <h2>Browse services</h2>
              <Link className="nav-link" to="/search">
                See all <ArrowRight size={16} />
              </Link>
            </div>
            <div className="categories">
              {catalog.map((c) => {
                const art = categoryArt.get(c.name.toLowerCase());
                return (
                  <Link
                    key={c.id}
                    to={"/categories/" + c.id}
                    className="choice"
                  >
                    {art ? (
                      <img className="service-art" src={art} alt="" />
                    ) : (
                      <span className="symbol">
                        <BriefcaseBusiness />
                      </span>
                    )}
                    <div className="min-w-0">
                      <strong className="capitalize">{c.name}</strong>
                      <small className="hidden truncate sm:block">
                        {c.services.map((s) => s.name).join(" · ")}
                      </small>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
          <div className="grid gap-3 sm:grid-cols-2">
            <Choice
              title="Find an appointment"
              icon={CalendarDays}
              to="/book/appointment"
            >
              Pick a time or Auto-match
            </Choice>
            <Choice icon={MessagesSquare} title="Chat to book" to="/book/chat">
              Tell us what needs doing
            </Choice>
          </div>
          <div className="section-heading">
            <h2>Local professionals</h2>
            <Link className="nav-link" to="/search">
              View all <ArrowRight size={16} />
            </Link>
          </div>
        </>
      ) : (
        <>
          <Locate
            key={filters.locality || ""}
            areas={areas}
            onPick={(id) =>
              refine("locality", areas.find((a) => a.id === id).locality)
            }
          />
          {selectedArea && (
            <p className="text-sm">
              Serving {selectedArea.locality}.{" "}
              {selectedArea.centre && !filters.order
                ? "Nearest known work areas first. "
                : ""}
              Check availability for your visit time.
            </p>
          )}
          {category && <h2 className="capitalize">{category.name}</h2>}
          <div className="flex items-center gap-2">
            <label className="relative block flex-1 min-w-0">
              <span className="sr-only">Search approved listings</span>
              <Search
                className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-brand"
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

            <button
              className="md:hidden"
              aria-label="Filters"
              onClick={() => show(true)}
            >
              <SlidersHorizontal size={19} />
            </button>
            {sheet && (
              <Modal
                className="sheet"
                aria-label="Filters"
                onClose={() => show(false)}
              >
                <div className="flex items-center justify-between">
                  <h2>Filters</h2>
                  <button
                    className="quiet rounded-full! px-3"
                    type="button"
                    aria-label="Close filters"
                    onClick={() => show(false)}
                  >
                    <X size={18} />
                  </button>
                </div>
                {controls}
                <button className="mt-5 w-full" onClick={() => show(false)}>
                  Show {visibleListings.length} results
                </button>
              </Modal>
            )}
          </div>
          <div className="hidden md:block">{controls}</div>
          <div className="section-heading">
            <strong>{visibleListings.length} results</strong>
            {filtering && (
              <Button quiet onClick={() => update({})}>
                Clear filters
              </Button>
            )}
          </div>
        </>
      )}
      {loading ? (
        <Skeleton />
      ) : !visibleListings.length ? (
        <p className="empty">
          {filtering
            ? "No matches. Try another locality or service."
            : "No approved listings here yet."}
        </p>
      ) : (
        <div className="providers">
          {visibleListings.slice(0, shown).map((item) => (
            <article className="provider" key={item.id}>
              <div className="flex items-center gap-3">
                <span
                  className="avatar"
                  data-tone={item.id % 4}
                  aria-hidden="true"
                >
                  {item.professional
                    ?.trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((part) => part[0])
                    .join("")
                    .toUpperCase()}
                </span>
                <div>
                  <strong>{item.professional}</strong>
                  <div className="text-xs text-muted">
                    <RatingSummary summary={item.rating_summary} />
                  </div>
                </div>
              </div>
              <PortfolioPhotos photos={item.portfolio} title={item.title} />
              <h3>{item.title}</h3>
              <Distance
                row={{ distance_km: distances.get(item.base_area_id) }}
              />
              <p className="text-sm text-muted">
                {item.experience} years of experience ·{" "}
                {item.localities?.join(", ") || item.area}
              </p>
              <div className="mt-auto flex flex-wrap items-center justify-between border-t border-line pt-2">
                <strong className="text-sm">
                  {item.price_options[0]?.amount
                    ? "₹" +
                      item.price_options[0].amount +
                      (item.price_options[0].kind === "hourly" ? " / hour" : "")
                    : "Custom quote"}
                </strong>
                <Link
                  className="nav-link"
                  to={
                    "/professionals/" +
                    item.id +
                    (selectedArea ? "?area_id=" + selectedArea.id : "")
                  }
                >
                  View profile <ArrowRight size={16} />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
      {!home && visibleListings.length > shown && (
        <Button quiet onClick={() => refine("limit", shown + 6)}>
          Show more listings
        </Button>
      )}
    </div>
  );
}
