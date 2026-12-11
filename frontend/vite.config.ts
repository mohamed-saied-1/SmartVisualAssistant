
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Dev + preview servers listen on the loopback interface only. "/api" is proxied
// to the local FastAPI service so the browser only ever talks to 127.0.0.1.
const proxy = { "/api": { target: "http://127.0.0.1:8000", changeOrigin: false } };

export default defineConfig({
  plugins: [react()],
  server: { host: "127.0.0.1", port: 5173, strictPort: true, proxy },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true, proxy },
  test: { environment: "jsdom", globals: false, include: ["src/**/*.test.{ts,tsx}"] },
});
