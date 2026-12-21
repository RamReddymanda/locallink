import React, { useState } from "react";
import { House, LogIn, ShieldCheck, CircleUserRound } from "lucide-react";
import { useLocation, useNavigate, Navigate } from "react-router-dom";
import { Button, Alert, Input as Field } from "./components/ui";
import { api } from "./api";
import { useInstallPrompt } from "./install";
export function Auth({ role, onSignedIn }) {
  const customer = role === "customer";
  const Heading = customer ? "h1" : "h2";
  const { pathname, state } = useLocation(),
    navigate = useNavigate();
  const register =
    pathname === "/register" || (pathname === "/verify" && state?.register);
  const switchTo = (path) =>
    navigate(path, { replace: true, state: { from: state?.from, register } });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  async function submit(event, resend = false) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const values = pending
      ? { ...pending.values }
      : Object.fromEntries(new FormData(event.currentTarget));
    if (pending && !resend) {
      values.challenge = pending.challenge;
      values.code = new FormData(event.currentTarget).get("code");
    }
    if (register) values.role = role;
    try {
      const { data } = await api.post(
        `/auth/${register ? "register" : "login"}`,
        values,
      );
      if (data.challenge) {
        switchTo("/verify");
        setPending({ values, challenge: data.challenge, resent: resend });
        setShowPassword(false);
        return;
      }
      onSignedIn(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (pathname === "/verify" && !pending)
    return <Navigate replace to="/login" state={state} />;
  if (pending)
    return (
      <section className={"panel auth customer-account-form"} id="account">
        <ShieldCheck size={32} className="text-brand" aria-hidden="true" />
        <Heading>Check your email</Heading>
        <p role="status">
          {pending.resent ? "We sent a new code" : "We sent an 8-digit code"} to{" "}
          <strong className="break-all">{pending.values.email}</strong>. It
          expires in 10 minutes.
        </p>
        <form onSubmit={submit} key={pending.challenge}>
          <Field
            label="Verification code"
            name="code"
            autoComplete="one-time-code"
            autoFocus
            inputMode="numeric"
            pattern="[0-9]{8}"
            maxLength={8}
            required
          />
          {error && <Alert error>{error}</Alert>}
          <Button disabled={busy}>
            {busy
              ? "Please wait…"
              : register
                ? "Verify and create account"
                : "Verify and sign in"}
          </Button>
          <Button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={(event) => submit(event, true)}
          >
            Send a new code
          </Button>
          <Button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => {
              switchTo(register ? "/register" : "/login");
              setPending(null);
              setError("");
            }}
          >
            Start over
          </Button>
        </form>
      </section>
    );
  return (
    <section
      className={"panel auth customer-account-form"}
      id="account"
      aria-labelledby="account-title"
      tabIndex={-1}
    >
      <span
        className={`grid ${customer ? "size-12" : "size-11"} place-items-center rounded-xl bg-brand-soft text-brand`}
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
              <Button
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-1 bg-transparent px-2 text-brand hover:bg-brand-soft"
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? "Hide" : "Show"}
              </Button>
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
        {error && <Alert error>{error}</Alert>}
        <Button
          className={customer ? "mt-1 min-h-12" : undefined}
          disabled={busy}
        >
          {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
        </Button>
      </form>
      <Button
        type="button"
        className="text-button"
        disabled={busy}
        onClick={() => {
          switchTo(register ? "/login" : "/register");
          setError("");
          setShowPassword(false);
        }}
      >
        {register
          ? "Already have an account? Sign in"
          : "New here? Create an account"}
      </Button>
    </section>
  );
}
export function Profile({ session, logout, error }) {
  const install = useInstallPrompt();
  return (
    <section className="panel space-y-6">
      <div className="flex items-center gap-3">
        <CircleUserRound className="text-brand" size={38} />
        <h2>My profile</h2>
      </div>
      <dl className="grid gap-5 break-words">
        <div>
          <dt className="text-sm text-muted">Display name</dt>
          <dd className="break-all font-semibold">{session.name}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Email address</dt>
          <dd className="break-all">{session.email}</dd>
          <dd className="mt-2 inline-flex items-center gap-2 rounded-full bg-brand-soft px-3 py-1 text-sm text-brand">
            <ShieldCheck size={16} />
            {session.email_status === "verified"
              ? "Email verified"
              : "Operator-created account"}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Access on this site</dt>
          <dd className="capitalize">
            {session.roles.join(", ") || "No role enrolled"}
          </dd>
        </div>
      </dl>
      {error && <Alert error>{error}</Alert>}
      <div className="flex flex-wrap gap-3">
        {install && <Button onClick={install}>Install this app</Button>}
        <Button quiet onClick={logout}>
          Sign out of this site
        </Button>
      </div>
    </section>
  );
}
