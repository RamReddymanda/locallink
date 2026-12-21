import React, { lazy, useEffect, useState } from "react";
import { Route, Routes, Navigate, Link } from "react-router-dom";
import { Guard, useAccount } from "../shared/App";
import { api } from "../shared/api";
import { Skeleton, Choice } from "../shared/Shell";
import { Alert } from "../shared/components/ui";
import { time } from "../shared/components/booking/ProfessionalCard";
import { CalendarDays, BriefcaseBusiness } from "lucide-react";
const History = lazy(() => import("../shared/History"));
const Professional = lazy(() =>
  import("../shared/Professional").then((m) => ({ default: m.Professional })),
);
const Admin = lazy(() =>
  import("../shared/Admin").then((m) => ({ default: m.Admin })),
);
const Localities = lazy(() =>
  import("../shared/Booking").then((m) => ({ default: m.LocalityAdmin })),
);
export default function Workspace() {
  const { catalog, loadCatalog, role } = useAccount();
  return (
    <Routes>
      <Route element={<Guard role="professional" />}>
        <Route path="professional">
          <Route index element={<Dashboard />} />
          <Route
            path="jobs/:id?/:action?"
            element={<History role="professional" />}
          />
          <Route
            path="notifications"
            element={<History role="professional" notes />}
          />
          {Object.entries({
            calendar: "calendar",
            "calendar/new": "calendar",
            "calendar/:id/edit": "calendar",
            skills: "skills",
            "skills/new": "form",
            "skills/:id/edit": "form",
            "skills/:id/proofs": "proofs",
          }).map(([path, mode]) => (
            <Route
              key={path}
              path={path}
              element={<Professional catalog={catalog} mode={mode} />}
            />
          ))}
        </Route>
      </Route>
      <Route element={<Guard role="admin" />}>
        <Route path="admin">
          {Object.entries({
            "": "overview",
            "reviews/:id?": "reviews",
            catalog: "catalog",
            "catalog/suggestions": "suggestions",
          }).map(([path, mode]) => (
            <Route
              key={path}
              path={path}
              element={
                <Admin
                  key={mode}
                  mode={mode}
                  catalog={catalog}
                  reloadCatalog={loadCatalog}
                />
              }
            />
          ))}
          <Route path="localities" element={<Localities />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate replace to={"/" + role} />} />
    </Routes>
  );
}
function Dashboard() {
  const [groups, setGroups] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    Promise.all(
      ["pending", "upcoming"].map((group) =>
        api.get("/bookings", {
          params: { group, role: "professional", limit: 3 },
        }),
      ),
    )
      .then(setGroups)
      .catch((e) => setError(e.message));
  }, []);
  if (error) return <Alert error>{error}</Alert>;
  if (!groups) return <Skeleton />;
  return (
    <>
      <Link className="cta" to="calendar/new">
        Publish availability
      </Link>
      {groups.map(({ data }, i) => (
        <section className="mt-6" key={i}>
          <div className="section-heading">
            <h2>{i ? "Upcoming visits" : "Pending requests"}</h2>
            <Link
              className="nav-link"
              to={"jobs?group=" + (i ? "upcoming" : "pending")}
            >
              See all →
            </Link>
          </div>
          {data.length ? (
            data.map((r) => (
              <Choice
                key={r.id}
                to={"jobs/" + r.id}
                title={r.terms.listing_title}
                icon={i ? CalendarDays : BriefcaseBusiness}
              >
                {time(r.starts_at)} · {r.customer}
              </Choice>
            ))
          ) : (
            <p className="empty">
              {i ? "No scheduled visits yet." : "No pending requests."}
            </p>
          )}
        </section>
      ))}
    </>
  );
}
