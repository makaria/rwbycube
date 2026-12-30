/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { pwaManifestPlugin } from "./scripts/pwaManifestPlugin.mjs";

function inlineEntryCssPlugin(): Plugin {
  return {
    name: "rwbycube-inline-entry-css",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const htmlAsset = bundle["index.html"];
      if (!htmlAsset || htmlAsset.type !== "asset" || typeof htmlAsset.source !== "string") {
        return;
      }

      const inlinedKeys = new Set<string>();
      const nextHtml = htmlAsset.source.replace(
        /<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+\.css)"[^>]*\/?>/gi,
        (fullTag, href: string) => {
          const cleanHref = href.replace(/^\.?\//, "");
          const key = Object.keys(bundle).find(
            (name) => name === cleanHref || cleanHref.endsWith(`/${name}`),
          );
          if (!key) return fullTag;
          const cssAsset = bundle[key];
          if (!cssAsset || cssAsset.type !== "asset") return fullTag;
          const cssText =
            typeof cssAsset.source === "string"
              ? cssAsset.source
              : new TextDecoder().decode(cssAsset.source);
          inlinedKeys.add(key);
          return `<style>${cssText}</style>`;
        },
      );

      if (inlinedKeys.size > 0) {
        htmlAsset.source = nextHtml;
        for (const key of inlinedKeys) {
          delete bundle[key];
        }
      }
    },
  };
}

function normalizeBasePath(raw?: string): string {
  const trimmed = raw?.trim().replace(/^\/+|\/+$/g, "");
  return trimmed ? `/${trimmed}/` : "/";
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "BASE_PATH");
  const base = normalizeBasePath(env.BASE_PATH);
  return {
    base,
    plugins: [react(), tailwindcss(), pwaManifestPlugin(base), inlineEntryCssPlugin()],
    build: {
      sourcemap: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("node_modules/three/") && !id.includes("ArcballControls")) {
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
