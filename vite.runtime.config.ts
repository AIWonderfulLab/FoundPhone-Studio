import { localIconPlugin } from "./scripts/local-icon-plugin";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig(({ command }) => ({
  base: "./",
  optimizeDeps: { entries: ["index.html"] },
  plugins: [
    localIconPlugin(command),
    react(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "瑶瑶姐的手机",
        short_name: "瑶瑶姐的手机",
        display: "standalone",
        background_color: "#000000",
        theme_color: "#000000",
        icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml" }],
      },
      workbox: {
        clientsClaim: true,
        skipWaiting: true,
        importScripts: ["./refresh-windows.js"],
        globPatterns: ["**/*.{js,css,html,svg,json,txt,png,jpg,jpeg,webp}"],
        maximumFileSizeToCacheInBytes: 24000000,
      },
    }),
  ],
}));
