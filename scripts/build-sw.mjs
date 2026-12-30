import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const distDir = path.join(rootDir, "dist");
const templatePath = path.join(rootDir, "scripts", "sw.template.js");

function shouldExclude(relPosix) {
  if (relPosix === "sw.js" || relPosix === "pwa-version.json") return true;
  if (relPosix === "robots.txt" || relPosix === "llms.txt") return true;
  if (relPosix.startsWith(".well-known/")) return true;
  if (relPosix.startsWith(".vite/")) return true;
  if (relPosix.endsWith(".map")) return true;
  return false;
}

async function walkFilesAsync(baseDir, currentDir = baseDir, out = []) {
  const entries = await fs.readdir(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      await walkFilesAsync(baseDir, fullPath, out);
    } else if (entry.isFile()) {
      const relPosix = path.relative(baseDir, fullPath).split(path.sep).join("/");
      if (!shouldExclude(relPosix)) {
        out.push({ fullPath, relPosix });
      }
    }
  }
  return out;
}

function assertReplace(source, placeholder, replacement, label) {
  if (!source.includes(placeholder)) {
    throw new Error(`Missing placeholder "${placeholder}" for ${label} in scripts/sw.template.js`);
  }
  return source.replace(placeholder, () => replacement);
}

const [template, distFiles] = await Promise.all([
  fs.readFile(templatePath, "utf8"),
  walkFilesAsync(distDir),
]);

distFiles.sort((a, b) => a.relPosix.localeCompare(b.relPosix));

let totalBytes = 0;
const precacheManifest = await Promise.all(
  distFiles.map(async ({ fullPath, relPosix }) => {
    const content = await fs.readFile(fullPath);
    totalBytes += content.byteLength;
    const revision = createHash("sha256").update(content).digest("hex").slice(0, 12);
    return {
      url: `./${relPosix}`,
      revision,
      immutable: relPosix.startsWith("assets/"),
    };
  }),
);

const manifestJson = JSON.stringify(precacheManifest, null, 2);
const swRevision = createHash("sha256")
  .update(template)
  .update(manifestJson)
  .digest("hex")
  .slice(0, 16);

let swSource = assertReplace(
  template,
  '"__SW_REVISION__"',
  JSON.stringify(swRevision),
  "SW_REVISION",
);
swSource = assertReplace(
  swSource,
  "/* __PRECACHE_MANIFEST__ */ []",
  manifestJson,
  "PRECACHE_MANIFEST",
);

await Promise.all([
  fs.writeFile(path.join(distDir, "sw.js"), swSource, "utf8"),
  fs.writeFile(
    path.join(distDir, "pwa-version.json"),
    `${JSON.stringify({ revision: swRevision, assetCount: precacheManifest.length, totalBytes }, null, 2)}\n`,
    "utf8",
  ),
]);

console.log(
  `Generated dist/sw.js (rev ${swRevision}, ${precacheManifest.length} precached assets, ${(totalBytes / 1024).toFixed(1)} KB)`,
);
