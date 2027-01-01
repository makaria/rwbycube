import type { Plugin } from "vite";

export function pwaManifestPlugin(base?: string): Plugin;
export function buildWebAppManifest(base?: string): Record<string, unknown>;

