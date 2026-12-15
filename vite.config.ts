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
      manifest: {
        name: "SETU Flood Resilience",
        short_name: "SETU",
        start_url: "/demo",
        scope: "/",
        display: "standalone",
        theme_color: "#0b1211",
        background_color: "#0b1211",
        icons: [{ src: "/setu.svg", sizes: "any", type: "image/svg+xml" }],
      },
      injectManifest: { globPatterns: ["**/*.{html,js,css,webmanifest,svg}"] },
    }),
  ],
});
