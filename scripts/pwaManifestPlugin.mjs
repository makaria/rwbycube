import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function normalizeBasePath(raw = "/") {
  const trimmed = raw.trim().replace(/^\/+|\/+$/g, "");
  return trimmed ? `/${trimmed}/` : "/";
}

function walkFilesSync(rootDir, currentDir = rootDir, out = []) {
  if (!fs.existsSync(currentDir)) return out;
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walkFilesSync(rootDir, fullPath, out);
    } else if (entry.isFile()) {
      const relPosix = path.relative(rootDir, fullPath).split(path.sep).join("/");
      out.push({ fullPath, relPosix });
    }
  }
  return out;
}

const DEFAULT_PUBLIC_DIR = fileURLToPath(new URL("../public", import.meta.url));

/**
 * Computes deterministic 8-char SHA-256 content hashes for every file under `public/`.
 */
export function computePublicAssetVersions(publicDir = DEFAULT_PUBLIC_DIR) {
  const versions = {};
  for (const { fullPath, relPosix } of walkFilesSync(publicDir)) {
    const content = fs.readFileSync(fullPath);
    versions[relPosix] = createHash("sha256").update(content).digest("hex").slice(0, 8);
  }
  return versions;
}

function versionedAssetUrl(normalizedBase, relPath, assetVersions) {
  const cleanRel = relPath.replace(/^\/+/, "");
  const hash = assetVersions[cleanRel];
  return hash ? `${normalizedBase}${cleanRel}?v=${hash}` : `${normalizedBase}${cleanRel}`;
}

/**
 * Builds the Web App Manifest using explicit base-prefixed, content-versioned paths.
 */
export function buildWebAppManifest(base = "/", assetVersions = {}) {
  const normalizedBase = normalizeBasePath(base);
  return {
    id: normalizedBase,
    name: "RWBY Cube",
    short_name: "RWBY Cube",
    description:
      "Interactive 3D magic cube game with Kociemba + Supercube solver, replay, sharing, and custom RWBY Chibi picture themes.",
    lang: "en",
    dir: "ltr",
    orientation: "any",
    start_url: normalizedBase,
    scope: normalizedBase,
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    background_color: "#0f1117",
    theme_color: "#0f1117",
    categories: ["games", "puzzle"],
    launch_handler: {
      client_mode: ["navigate-existing", "auto"],
    },
    icons: [
      {
        src: versionedAssetUrl(normalizedBase, "icons/icon-192.png", assetVersions),
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: versionedAssetUrl(normalizedBase, "icons/icon-512.png", assetVersions),
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: versionedAssetUrl(normalizedBase, "favicon.svg", assetVersions),
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: versionedAssetUrl(normalizedBase, "icons/icon-maskable-512.png", assetVersions),
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

function versionHtmlPublicUrls(html, normalizedBase, versions) {
  return html.replace(
    /\b(href|content)="([^"?#]+)(?:\?([^"#]*))?"/g,
    (full, attr, rawPath, rawQuery) => {
      let relKey = null;
      if (rawPath.startsWith(normalizedBase)) {
        relKey = rawPath.slice(normalizedBase.length);
      } else if (rawPath.startsWith("/")) {
        relKey = rawPath.slice(1);
      }
      if (!relKey) return full;

      const hash = versions[relKey];
      if (!hash) return full;

      const params = new URLSearchParams(rawQuery ?? "");
      params.set("v", hash);
      return `${attr}="${rawPath}?${params.toString()}"`;
    },
  );
}

/**
 * Vite plugin that serves and emits `manifest.webmanifest` and appends `?v=<hash>`
 * to `public/` URLs referenced from `index.html`.
 */
export function pwaManifestPlugin(base = "/") {
  const normalizedBase = normalizeBasePath(base);
  const manifestPathname = `${normalizedBase}manifest.webmanifest`;

  return {
    name: "rwbycube-pwa-manifest",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        const versions = computePublicAssetVersions();
        const withManifest = html.replace(
          /<link\s+rel="manifest"\s+href="[^"]*"\s*\/?>/,
          `<link rel="manifest" href="${manifestPathname}" />`,
        );
        return versionHtmlPublicUrls(withManifest, normalizedBase, versions);
      },
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = req.url?.split("?")[0];
        if (pathname !== manifestPathname) {
          next();
          return;
        }
        const manifest = buildWebAppManifest(normalizedBase, computePublicAssetVersions());
        res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.end(`${JSON.stringify(manifest, null, 2)}\n`);
      });
    },
    generateBundle() {
      const manifest = buildWebAppManifest(normalizedBase, computePublicAssetVersions());
      this.emitFile({
        type: "asset",
        fileName: "manifest.webmanifest",
        source: `${JSON.stringify(manifest, null, 2)}\n`,
      });
    },
  };
}
