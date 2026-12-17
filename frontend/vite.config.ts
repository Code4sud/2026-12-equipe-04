import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// GitHub Pages : https://code4sud.github.io/2026-12-equipe-04/
export default defineConfig({
  base: "/2026-12-equipe-04/",
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    outDir: "dist",
    sourcemap: true,
  },
});
