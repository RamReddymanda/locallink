import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";

export default defineConfig(({ mode }) => {
  const site = mode === "workspace" ? "workspace" : "customer";
  return {
    root: resolve("frontend", site),
    base: `/${site}/`,
    plugins: [react(), tailwindcss()],
    build: { outDir: resolve("locallink/static", site), emptyOutDir: true },
    server: {
      host: "127.0.0.1",
      port: site === "customer" ? 5173 : 5174,
      fs: { allow: [resolve("frontend")] },
      proxy: { "/api": "http://127.0.0.1:8000" },
    },
  };
});
