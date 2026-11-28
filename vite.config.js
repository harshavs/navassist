import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        background: resolve(__dirname, "src/background/background.js"),
        sidepanel: resolve(__dirname, "src/sidepanel/sidepanel.js"),
      },
      output: {
        // Chrome extensions need predictable filenames (no hashes)
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name].js",
        assetFileNames: "assets/[name].[ext]",
        // Service workers need IIFE format, not ESM
        format: "es",
      },
    },
    // Target modern Chrome (extensions only run in Chrome)
    target: "chrome130",
    // Don't minify during dev for easier debugging
    minify: false,
    sourcemap: false,
  },
  // Resolve firebase/ai correctly
  resolve: {
    alias: {
      // Ensure the full Firebase package resolves properly
    },
  },
});
