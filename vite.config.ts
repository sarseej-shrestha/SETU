import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  esbuild: { jsx: "automatic" },
  plugins: [
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.js",
      injectRegister: "script",
      manifest: false,
      injectManifest: { globPatterns: ["**/*.{html,js,css}"] },
    }),
  ],
});
