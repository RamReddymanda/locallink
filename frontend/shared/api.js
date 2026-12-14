import axios from "axios";

let csrf = "";
export const apiBase = "/api" + import.meta.env.BASE_URL.replace(/\/$/, "");
export const api = axios.create({ baseURL: apiBase, timeout: 15000 });
export const setCsrf = (value) => {
  csrf = value;
};
api.interceptors.request.use((config) => {
  if (
    config.baseURL !== apiBase ||
    !config.url.startsWith("/") ||
    config.url.startsWith("//")
  ) {
    throw new Error("Unrecognized API destination");
  }
  config.headers["X-Requested-With"] = "LocalLink";
  if (config.method !== "get") config.headers["X-CSRF-Token"] = csrf;
  return config;
});
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const detail = error.response?.data?.detail;
    error.message = Array.isArray(detail)
      ? detail
          .map((item) => `${item.loc.slice(1).join(".")}: ${item.msg}`)
          .join("\n")
      : detail || "Could not reach Local Link. Please try again.";
    if (
      error.response?.status === 401 &&
      !error.config.url.includes("/auth/login")
    ) {
      csrf = "";
      window.dispatchEvent(new Event("session-expired"));
    }
    return Promise.reject(error);
  },
);
