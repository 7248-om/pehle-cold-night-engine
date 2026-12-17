import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  const port = env.VITE_API_MODE === "lite" ? 8000 : 8765;
  const backend = { target: `http://127.0.0.1:${port}`, changeOrigin: true };
  return {
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: true,
      proxy: { "/v1": backend, "/local": backend, "/runs": backend },
    },
  };
});
