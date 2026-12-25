import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import preact from "@preact/preset-vite";
import tailwindcss from "@tailwindcss/vite";

const LOCAL_ATIF_ROOT =
  process.env.LOCAL_ATIF_DIR || path.resolve(process.cwd(), "local_data");

function localAtifDevProxy(): Plugin {
  return {
    name: "local-atif-dev-proxy",
    configureServer(server) {
      server.middlewares.use("/data", (req, res, next) => {
        const cleanUrl = (req.url || "/").split("?")[0].replace(/^\/+/, "");
        let target: string | null = null;
        if (cleanUrl === "index.json") {
          target = path.join(LOCAL_ATIF_ROOT, "index.json");
        } else if (cleanUrl.endsWith("/index.json")) {
          target = path.join(LOCAL_ATIF_ROOT, "dataset_index.json");
        } else {
          const m = cleanUrl.match(/traces\/([^/]+\.atif(?:-e)?\.jsonl|[^/]+\.json)$/);
          if (m) target = path.join(LOCAL_ATIF_ROOT, "traces", m[1]);
        }
        if (target && fs.existsSync(target)) {
          res.setHeader(
            "Content-Type",
            target.endsWith(".json")
              ? "application/json; charset=utf-8"
              : "application/x-ndjson; charset=utf-8"
          );
          res.setHeader("Cache-Control", "no-cache");
          fs.createReadStream(target).pipe(res);
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [preact(), tailwindcss(), localAtifDevProxy()],
  build: {
    target: "es2022",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ["preact", "preact/compat", "@tanstack/react-virtual"],
          markdown: ["marked", "dompurify", "diff"],
        },
      },
    },
  },
});
