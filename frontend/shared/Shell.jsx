import React, { useEffect, useState, useRef } from "react";
import {
  Link,
  NavLink,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  ChevronRight,
  CircleUserRound,
  ClipboardCheck,
  House,
  LayoutDashboard,
  MapPin,
  PanelLeft,
  Search,
  ShieldCheck,
  Sparkles,
  Wrench,
  WifiOff,
} from "lucide-react";
import { api } from "./api";
import { useAccount } from "./App";

const links = {
  customer: [
    ["/", "Home", House],
    ["/search", "Search", Search],
    ["/book", "Book", Sparkles],
    ["/bookings", "Bookings", CalendarDays],
  ],
  professional: [
    ["/professional", "Overview", LayoutDashboard],
    ["/professional/jobs", "Jobs", BriefcaseBusiness],
    ["/professional/calendar", "Calendar", CalendarDays],
    ["/professional/skills", "Skills", Wrench],
  ],
  admin: [
    ["/admin", "Overview", LayoutDashboard],
    ["/admin/reviews", "Reviews", ClipboardCheck],
    ["/admin/catalog", "Catalog", BookOpen],
    ["/admin/localities", "Localities", MapPin],
  ],
};
const titles = {
  login: "Sign in",
  register: "Create account",
  verify: "Verify email",
  profile: "My profile",
  book: "Book a service",
  appointment: "Appointment",
  schedule: "Schedule",
  results: "Available matches",
  review: "Review request",
  chat: "Chat to book",
  notifications: "Notifications",
  new: "Add",
  edit: "Edit",
  proofs: "Portfolio & proof",
  quote: "Prepare quote",
  complete: "Complete work",
  suggestions: "Category suggestions",
};
export function Skeleton() {
  return (
    <div
      className="mx-auto grid max-w-3xl gap-4 p-5 motion-safe:animate-pulse"
      role="status"
    >
      <span className="sr-only">Loading…</span>
      <div className="h-8 w-2/5 rounded-lg bg-line" />
      <div className="h-36 rounded-2xl bg-line" />
      <div className="h-24 rounded-2xl bg-line" />
    </div>
  );
}
export function toast(message) {
  window.dispatchEvent(new CustomEvent("feedback", { detail: message }));
}
export function Choice({ to, icon: Icon, title, children }) {
  return (
    <Link to={to} className="choice">
      <span className="symbol">
        <Icon size={22} />
      </span>
      <span className="flex-1">
        <strong>{title}</strong>
        <small className="block">{children}</small>
      </span>
      <ChevronRight size={18} />
    </Link>
  );
}
function Notifications({ role }) {
  const [count, setCount] = useState(0);
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname.endsWith("/notifications")) {
      const update = (e) => setCount(e.detail);
      window.addEventListener("unread", update);
      return () => window.removeEventListener("unread", update);
    }
    let active = true;
    const refresh = () => {
      if (!document.hidden)
        api
          .get("/notifications", { params: { limit: 1 } })
          .then((r) => {
            if (active) setCount(Number(r.headers["x-unread-count"] || 0));
          })
          .catch(() => {});
    };
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [pathname]);
  return (
    <Link
      className="nav-link relative"
      aria-label={"Notifications, " + count + " unread"}
      to={
        role === "customer" ? "/notifications" : "/professional/notifications"
      }
    >
      <Bell size={21} />
      {count > 0 && (
        <span className="absolute right-0 top-0 rounded-full bg-brand px-1.5 text-xs text-white">
          {count}
        </span>
      )}
    </Link>
  );
}
function useScreen(title) {
  const { search, pathname } = useLocation(),
    action = useNavigationType();
  const positions = useRef(new Map());
  const key = pathname + search;
  const previous = useRef("");
  const historyIndex = useRef(history.state?.idx);
  React.useLayoutEffect(() => {
    document.title = title + " · Local Link";
    const main = document.querySelector("main");
    const changed = previous.current !== pathname;
    // Only move between screens. Filter changes keep focus and scroll position.
    const index = history.state?.idx;
    let transition;
    if (
      changed &&
      previous.current &&
      main.animate &&
      matchMedia("(prefers-reduced-motion: no-preference)").matches
    ) {
      const back = index < historyIndex.current;
      const tab =
        document.querySelector(".rail a.active")?.pathname ===
        location.pathname;
      transition = main.animate(
        [
          {
            opacity: 0.38,
            transform: tab
              ? "translateY(9px)"
              : "translateX(" + (back ? -16 : 16) + "px)",
          },
          { opacity: 1, transform: "none" },
        ],
        { duration: 285, easing: "cubic-bezier(.22,1,.36,1)" },
      );
    }
    historyIndex.current = index;
    previous.current = pathname;
    if (changed) main.focus({ preventScroll: true });
    const y =
      action === "POP"
        ? positions.current.get(key) || 0
        : changed
          ? 0
          : window.scrollY;
    const restore = () => window.scrollTo({ top: y, behavior: "instant" });
    restore();
    const observer = new ResizeObserver(() => {
      if (document.documentElement.scrollHeight >= y + innerHeight) {
        restore();
        observer.disconnect();
      }
    });
    if (y && action === "POP") observer.observe(main);
    const timer = setTimeout(() => observer.disconnect(), 3000);
    return () => {
      transition?.cancel();
      clearTimeout(timer);
      observer.disconnect();
      if (positions.current.size >= 60)
        positions.current.delete(positions.current.keys().next().value);
      positions.current.set(key, scrollY);
    };
  }, [key]);
}
export function Shell({ auth, children }) {
  const { session, workspace, role } = useAccount();
  const { pathname } = useLocation(),
    navigate = useNavigate();
  const [compact, toggle] = useState(
    () => localStorage.getItem("compact") === "yes",
  );
  const [online, setOnline] = useState(navigator.onLine),
    [message, setMessage] = useState("");
  useEffect(() => {
    let timer;
    const status = () => setOnline(navigator.onLine);
    function feedback(e) {
      setMessage(e.detail);
      clearTimeout(timer);
      timer = setTimeout(() => setMessage(""), 3200);
    }
    window.addEventListener("feedback", feedback);
    window.addEventListener("online", status);
    window.addEventListener("offline", status);
    history.scrollRestoration = "manual";
    return () => {
      clearTimeout(timer);
      window.removeEventListener("feedback", feedback);
      window.removeEventListener("online", status);
      window.removeEventListener("offline", status);
    };
  }, []);
  const nav = [
    ...links[role],
    [
      session ? "/profile" : "/login",
      session ? "Profile" : "Sign in",
      CircleUserRound,
    ],
  ];
  const home = nav[0][0],
    leaf = pathname.split("/").at(-1);
  const parent = nav.findLast(([path]) => pathname.startsWith(path + "/"));
  const title =
    pathname === home
      ? workspace
        ? role === "admin"
          ? "Admin overview"
          : "My work"
        : "Warangal"
      : pathname.startsWith("/book/results/")
        ? "Professional profile"
        : leaf === "new" || leaf === "edit"
          ? (leaf === "new" ? "Add " : "Edit ") +
            (pathname.includes("calendar") ? "opening" : "skill")
          : titles[leaf] ||
            nav.find(([path]) => pathname === path)?.[1] ||
            (pathname.includes("/professionals/")
              ? "Professional profile"
              : pathname.includes("/categories/")
                ? "Services"
                : parent
                  ? {
                      Bookings: "Booking details",
                      Jobs: "Job details",
                      Reviews: "Listing review",
                    }[parent[1]] || parent[1]
                  : "Local Link");
  useScreen(title);
  const brand = (
    <Link to={workspace ? "/" : home} className="brand">
      <span className="grid size-9 place-items-center rounded-xl bg-brand text-on-brand">
        <House size={20} />
      </span>
      Local Link
    </Link>
  );
  const other = (
    <a
      className="nav-link"
      href={workspace ? "/customer/" : "/workspace/"}
      title={workspace ? "Customer site" : "Workspace"}
      aria-label={workspace ? "Customer site" : "Workspace"}
    >
      <BriefcaseBusiness size={19} />
      <span className="caption">
        {workspace ? "Customer site" : "Workspace"}
      </span>
      <ArrowUpRight size={15} />
    </a>
  );
  const switcher = session?.roles.includes("admin") && (
    <Link
      className="nav-link"
      to={role === "admin" ? "/professional" : "/admin"}
      aria-label={role === "admin" ? "Professional" : "Admin"}
    >
      <ShieldCheck size={19} />
      <span>{role === "admin" ? "Professional" : "Admin"}</span>
    </Link>
  );
  return (
    <div
      className={
        auth ? "auth-screen" : "application " + (compact ? "compact" : "")
      }
    >
      <a className="sr-only focus:not-sr-only" href="#main">
        Skip to content
      </a>
      {!auth && (
        <aside className="rail">
          {brand}
          <nav aria-label={role + " navigation"}>
            {nav.map(([path, name, Icon], i) => (
              <NavLink
                key={path}
                to={path}
                end={i === 0}
                title={name}
                aria-label={name}
              >
                <Icon size={23} />
                <span>{name}</span>
              </NavLink>
            ))}
          </nav>
          <div className="rail-tools">
            {switcher}
            {other}
          </div>
        </aside>
      )}
      <header className="appbar">
        {auth ? (
          brand
        ) : (
          <>
            <button
              className="quiet hidden lg:flex"
              aria-label="Toggle sidebar"
              onClick={() => {
                localStorage.setItem("compact", compact ? "no" : "yes");
                toggle(!compact);
              }}
            >
              <PanelLeft size={19} />
            </button>
            {!nav.some(([path]) => path === pathname) ? (
              <button
                className="quiet"
                aria-label="Back"
                onClick={() =>
                  history.state?.idx
                    ? navigate(-1)
                    : navigate(parent?.[0] || home)
                }
              >
                <ArrowLeft size={19} />
              </button>
            ) : pathname === home && !workspace ? (
              <MapPin size={19} />
            ) : null}
            <h1>{title}</h1>
          </>
        )}
        <div className="ml-auto flex items-center">
          {auth ? (
            <>
              {!workspace && (
                <Link to="/" className="nav-link">
                  Browse
                </Link>
              )}
              {other}
            </>
          ) : (
            <>
              <div className="flex md:hidden">
                {switcher}
                {other}
              </div>
              {session?.roles.includes(role) && role !== "admin" && (
                <Notifications role={role} />
              )}
              {!session && (
                <Link className="nav-link hidden md:flex" to="/login">
                  Sign in
                </Link>
              )}
            </>
          )}
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className={
          pathname === "/" ||
          pathname === "/search" ||
          pathname.startsWith("/categories/")
            ? "wide"
            : ""
        }
      >
        {!online && (
          <div role="alert" className="notice flex gap-2">
            <WifiOff /> You’re offline. Reconnect to see current availability or
            save changes.
          </div>
        )}
        {children}
      </main>
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </div>
  );
}
