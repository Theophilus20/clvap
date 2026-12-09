import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { handleSupport } from "./server/support";

/** Mounts the support API inside the dev server (production uses server/serve.ts). */
const supportApi = (): Plugin => ({
  name: "clvap-support-api",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      handleSupport(req, res).then((handled) => !handled && next()).catch(next);
    });
  },
});

export default defineConfig({
  plugins: [react(), supportApi()],
  server: { port: 5180, fs: { allow: [".."] } },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        // One chunk per documentation language instead of one per page.
        manualChunks(id) {
          const lang = id.match(/[\\/]docs[\\/]i18n[\\/]([a-z]{2})[\\/]/)?.[1];
          return lang ? `docs-${lang}` : undefined;
        },
      },
    },
  },
});
