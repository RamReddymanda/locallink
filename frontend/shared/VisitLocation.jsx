import React, { useState, useEffect, useRef } from "react";
import { LocateFixed } from "lucide-react";

// Local tangent-plane approximation for short distances around Warangal.
export function localKm(origin, target) {
  if (!origin || !target) return null;
  return (
    Math.round(
      10 *
        Math.hypot(
          (origin[0] - target[0]) * 111.2,
          (origin[1] - target[1]) * 105.8,
        ),
    ) / 10
  );
}

export function Locate({ areas, onPick }) {
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  function locate() {
    const fail = (message) => {
      if (!alive.current) return;
      setBusy(false);
      setNotice(message + " Choose the visit locality manually.");
    };
    if (!navigator.geolocation) return fail("Location is unavailable.");
    setBusy(true);
    setNotice("Finding your locality…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!alive.current) return;
        if (coords.accuracy > 1000) return fail("Location is too imprecise.");
        const nearest = areas
          .filter((a) => a.centre)
          .map((a) => ({
            area: a,
            km: localKm([coords.latitude, coords.longitude], a.centre),
          }))
          .sort((a, b) => a.km - b.km)[0];
        if (!nearest || nearest.km > 4)
          return fail("No mapped service locality nearby.");
        setBusy(false);
        setNotice(
          "Suggested " +
            nearest.area.locality +
            ". Check the locality before continuing.",
        );
        pick.current(nearest.area.id);
      },
      (e) =>
        fail(
          e.code === 1
            ? "Location permission denied."
            : "Could not get your location.",
        ),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }
  return (
    <div className="grid gap-1">
      <button
        type="button"
        className="quiet"
        disabled={busy || !areas.length}
        onClick={locate}
      >
        <LocateFixed size={17} />
        Use my current location
      </button>
      <small role="status">
        {notice || "Your phone coordinates stay on this device."}
      </small>
    </div>
  );
}

export function Address({ value, onChange, area, busy }) {
  return (
    <label className="grid gap-1">
      Visit address · {area?.locality}, Warangal
      <textarea
        aria-label="Visit address"
        required
        maxLength={300}
        rows={2}
        autoComplete="street-address"
        placeholder="House or flat number, street and nearby landmark"
        value={value}
        disabled={busy}
        onChange={(e) => onChange(e.target.value)}
      />
      <small>
        Enter at least 8 non-space characters. Shared with the professional only
        while confirmed.
      </small>
    </label>
  );
}

export function validAddress(value) {
  return value.replace(/\s/g, "").length >= 8;
}

export function Distance({ row }) {
  if (row.distance_km == null) return null;
  return (
    <p className="text-sm">
      {row.distance_km === 0
        ? "Same work locality"
        : "About " + row.distance_km + " km between localities"}{" "}
      · Approximate work base
    </p>
  );
}
