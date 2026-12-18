import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Front STOCK-IA. Servi derrière l'ingress nginx (même origine que l'API) :
// base "/" et proxy /api vers l'API Express en développement.
export default defineConfig({
  base: "/",
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: false,
    // En développement, /api est relayé vers l'API Express (localhost:3000),
    // exactement comme le fait l'ingress en production.
    proxy: {
      "/api": {
        target: process.env.VITE_API_PROXY ?? "http://127.0.0.1:3000",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: true,
  },
});
