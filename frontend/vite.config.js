import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // the translations live in i18n/ at the repo root, shared with the API
  server: { port: 5173, fs: { allow: [".."] }, proxy: { "/api": "http://localhost:4000" } },
});
