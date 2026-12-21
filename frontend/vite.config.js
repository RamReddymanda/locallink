import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

function installable(site) {
  return {
    name: "locallink-install",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const name = site === "customer" ? "Local Link" : "Local Link Workspace";
      const icons = [192, 512].map((size) => ({
        src: "icon-" + size + ".png",
        sizes: size + "x" + size,
        type: "image/png",
      }));
      const manifest = {
        name,
        short_name: site === "customer" ? name : "Workspace",
        id: "./",
        scope: "./",
        start_url: "./",
        display: "standalone",
        theme_color: "#ffffff",
        background_color: "#f7f7f9",
        icons,
      };
      this.emitFile({
        type: "asset",
        fileName: "app.webmanifest",
        source: JSON.stringify(manifest),
      });
      const files = [
        "index.html",
        ...Object.keys(bundle).filter((path) => path.startsWith("assets/")),
        ...icons.map((i) => i.src),
        "app.webmanifest",
      ];
      const version = createHash("sha256")
        .update(JSON.stringify(files) + bundle["index.html"].source)
        .digest("hex")
        .slice(0, 16);
      const source = readFileSync("frontend/sw.js", "utf8")
        .replace("__FILES__", JSON.stringify(files))
        .replace("__VERSION__", JSON.stringify(version));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

export default defineConfig(({ mode }) => {
  const site = mode === "workspace" ? "workspace" : "customer";
  return {
    root: resolve("frontend", site),
    base: `/${site}/`,
    plugins: [react(), tailwindcss(), installable(site)],
    publicDir: resolve("frontend/public"),
    build: { outDir: resolve("locallink/static", site), emptyOutDir: true },
    server: {
      host: "127.0.0.1",
      port: site === "customer" ? 5173 : 5174,
      fs: { allow: [resolve("frontend")] },
      proxy: { "/api": "http://127.0.0.1:8000" },
    },
  };
});
