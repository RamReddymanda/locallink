import React, {
  useEffect,
  useState,
  Suspense,
  createContext,
  useContext,
} from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { api, setCsrf } from "./api";
import { Auth, Profile } from "./Auth";
import { Shell, Skeleton } from "./Shell";
import { Alert } from "./components/ui";

const Account = createContext(null);
export const useAccount = () => useContext(Account);

export default function App({ site, routes }) {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Session workspace={site === "workspace"} Site={routes} />
    </BrowserRouter>
  );
}

export function Guard({ role }) {
  const { session, enroll, busy } = useAccount();
  const { pathname, search } = useLocation();
  if (!session)
    return <Navigate replace to="/login" state={{ from: pathname + search }} />;
  if (role && !session.roles.includes(role))
    return role === "admin" ? (
      <Navigate replace to="/" />
    ) : (
      <section className="panel">
        <h2>Join as a {role}</h2>
        <p>Add this role to your existing account to continue.</p>
        <button disabled={busy} onClick={() => enroll(role)}>
          Enroll as a {role}
        </button>
      </section>
    );
  return <Outlet />;
}

function Session({ workspace, Site }) {
  const navigate = useNavigate();
  const { pathname, hash, search, state } = useLocation();
  const [session, setSession] = useState(null),
    [loading, setLoading] = useState(true);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [catalog, setCatalog] = useState([]);
  async function loadCatalog() {
    setCatalog((await api.get("/catalog")).data);
  }
  function clear() {
    setSession(null);
    setCsrf("");
  }
  function signedIn(data) {
    setCsrf(data.csrf);
    setSession(data.user);
    setError("");
  }
  useEffect(() => {
    window.addEventListener("session-expired", clear);
    api
      .get("/auth/me")
      .then((r) => signedIn(r.data))
      .catch((e) => {
        if (e.response?.status !== 401) setError(e.message);
      })
      .finally(() => setLoading(false));
    loadCatalog().catch((e) => setError(e.message));
    return () => window.removeEventListener("session-expired", clear);
  }, []);
  async function logout() {
    try {
      await api.post("/auth/logout");
      clear();
      navigate("/", { replace: true });
    } catch (e) {
      setError(e.message);
    }
  }
  async function enroll(role) {
    setBusy(true);
    try {
      setSession((await api.post("/auth/enroll", { role })).data);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <Skeleton />;
  const legacy = workspace
    ? {
        review: "admin/reviews",
        catalog: "admin/catalog",
        localities: "admin/localities",
        "my-listings": "professional/skills",
        availability: "professional/calendar",
        bookings: "professional/jobs",
        notifications: "professional/notifications",
      }
    : {
        explore: "search",
        appointment: "book/appointment",
        "booking-chat": "book/chat",
        bookings: "bookings",
        notifications: "notifications",
      };
  const old = { ...legacy, account: "login", profile: "profile" }[
    hash.slice(1)
  ];
  if (hash && typeof old === "string")
    return <Navigate replace to={"/" + old + search} />;
  const auth = ["/login", "/register", "/verify"].includes(pathname);
  const home = workspace
    ? session?.roles.includes("admin")
      ? "/admin"
      : "/professional"
    : "/";
  const target = state?.from;
  if (auth && session)
    return (
      <Navigate
        replace
        to={
          typeof target === "string" && /^\/[a-z]/.test(target) ? target : home
        }
      />
    );
  if (workspace && !session && !auth)
    return <Navigate replace to="/login" state={{ from: pathname + search }} />;
  const admin =
    workspace &&
    session?.roles.includes("admin") &&
    !pathname.startsWith("/professional");
  const role = workspace ? (admin ? "admin" : "professional") : "customer";
  return (
    <Account.Provider
      value={{
        session,
        workspace,
        role,
        enroll,
        busy,
        catalog,
        loadCatalog,
        logout,
      }}
    >
      <Shell key={session?.id ?? session?.email ?? "guest"} auth={auth}>
        {error && (
          <Alert error>
            {error}{" "}
            <button onClick={() => window.location.reload()}>Retry</button>
          </Alert>
        )}
        <Suspense fallback={<Skeleton />}>
          {auth ? (
            <Auth
              role={workspace ? "professional" : "customer"}
              onSignedIn={signedIn}
            />
          ) : (
            <Routes>
              <Route element={<Guard />}>
                <Route
                  path="profile"
                  element={<Profile {...{ session, logout, error }} />}
                />
              </Route>
              <Route path="*" element={<Site />} />
            </Routes>
          )}
        </Suspense>
      </Shell>
    </Account.Provider>
  );
}
