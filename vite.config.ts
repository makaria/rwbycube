/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { pwaManifestPlugin } from "./scripts/pwaManifestPlugin.mjs";

function normalizeBasePath(raw?: string): string {
  const trimmed = raw?.trim().replace(/^\/+|\/+$/g, "");
  return trimmed ? `/${trimmed}/` : "/";
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "BASE_PATH");
  const base = normalizeBasePath(env.BASE_PATH);
  return {
    base,
    plugins: [react(), tailwindcss(), pwaManifestPlugin(base)],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("node_modules/three/")) {
              return "vendor-three";
            }
            if (
              id.includes("node_modules/react/") ||
              id.includes("node_modules/react-dom/") ||
              id.includes("node_modules/scheduler/")
            ) {
              return "vendor-react";
            }
            return undefined;
          },
        },
      },
    },
    test: {
      environment: "node",
      include: ["src/**/*.test.ts"],
    },
  };
});
