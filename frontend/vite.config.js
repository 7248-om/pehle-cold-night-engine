import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const backend = { target: "http://127.0.0.1:8765", changeOrigin: true };

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { "/v1": backend, "/v2": backend, "/local": backend, "/runs": backend },
  },
});
