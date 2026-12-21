import { useSyncExternalStore } from "react";

let promptEvent = null;
const listeners = new Set();
function setPrompt(value) {
  promptEvent = value;
  listeners.forEach((listener) => listener());
}
function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function useInstallPrompt() {
  const event = useSyncExternalStore(subscribe, () => promptEvent);
  return (
    event &&
    (() => {
      setPrompt(null);
      event.prompt();
    })
  );
}
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    setPrompt(event);
  });
  window.addEventListener("appinstalled", () => setPrompt(null));
  window.addEventListener("load", () =>
    navigator.serviceWorker
      .register(import.meta.env.BASE_URL + "sw.js")
      .catch(() => console.warn("Offline shell unavailable")),
  );
}
