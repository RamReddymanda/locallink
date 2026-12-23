import { useEffect, useState } from "react";
import { api } from "./api";
const labels = {
  awaiting_customer_approval: "Awaiting customer approval",
  slot_taken: "Slot taken",
  listing_under_review: "Listing awaiting reapproval",
  payment_reported: "Customer reported direct payment",
  receipt_confirmed: "Professional confirmed receipt",
  payment_already_reported: "Payment was already reported.",
  payment_not_reported: "Wait for the customer to report payment.",
  payment_already_confirmed: "Receipt was already confirmed.",
  final_amount_not_approved:
    "Complete the work and approve the final amount first.",
  stale_quote: "The quote changed. Review the latest version.",
  terms_changed: "The offer changed. Review the updated terms.",
  offer_unavailable: "This offer is no longer available.",
};
export const label = (value) => labels[value] || value?.replaceAll("_", " ");
export const errorText = (error) =>
  label(error.response?.data?.detail?.code) ||
  (typeof error.message === "string"
    ? error.message
    : "Could not save your changes.");
export const actionKey = () => globalThis.crypto.randomUUID();

export function useAreas(includeInactive = false) {
  const [areas, setAreas] = useState([]);
  const [error, setError] = useState("");
  const refresh = () =>
    api
      .get("/service-areas", { params: { include_inactive: includeInactive } })
      .then(({ data }) => setAreas(data))
      .catch((e) => setError(errorText(e)));
  useEffect(() => {
    refresh();
  }, []);
  return { areas, error, refresh };
}
