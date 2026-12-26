import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "src/ui",
  plugins: [react()],
  build: {
    emptyOutDir: true,
    // The page's security policy allows files from the server only, so nothing is inlined.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    // The 3D street is one part of its own, loaded after the lists.
    chunkSizeWarningLimit: 800,
    // Fixed names keep the committed bundle's history readable. The server sends no-store.
    rollupOptions: { output: { entryFileNames: "assets/app.js", chunkFileNames: "assets/[name].js", assetFileNames: "assets/[name][extname]" } },
  },
});
