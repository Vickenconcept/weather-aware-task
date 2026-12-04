import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The production build is written into the Django static folder so that
// Django (with WhiteNoise) serves the React app at "/" alongside the API.
// In development, `npm run dev` serves the app on :5173 and proxies /api to Django on :8000.
export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === "build" ? "/static/frontend/" : "/",
  build: {
    outDir: "../static/frontend",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8000",
    },
  },
}));
