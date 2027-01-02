import type { ThemeImageStore } from "../themes/index.ts";
import { idbDeleteImage, idbGetImage, idbSetImage } from "./idb.ts";

const MAX_CACHED_IMAGES = 24;
const memoryCache = new Map<string, string>();

function setCachedImage(key: string, dataUrl: string): void {
  if (memoryCache.has(key)) {
    memoryCache.delete(key);
  }
  memoryCache.set(key, dataUrl);
  while (memoryCache.size > MAX_CACHED_IMAGES) {
    const oldest = memoryCache.keys().next().value;
    if (oldest === undefined) break;
    memoryCache.delete(oldest);
  }
}

export async function saveFaceImage(key: string, dataUrl: string): Promise<void> {
  setCachedImage(key, dataUrl);
  await idbSetImage(key, dataUrl);
}

export async function loadFaceImage(key: string): Promise<string | null> {
  const mem = memoryCache.get(key);
  if (mem) {
    // Refresh LRU position
    setCachedImage(key, mem);
    return mem;
  }
  const fromIdb = await idbGetImage(key);
  if (fromIdb) {
    setCachedImage(key, fromIdb);
  }
  return fromIdb;
}

export async function deleteFaceImage(key: string): Promise<void> {
  memoryCache.delete(key);
  await idbDeleteImage(key);
}

/**
 * Production IndexedDB adapter implementing `ThemeImageStore`.
 */
export const defaultThemeImageStore: ThemeImageStore = {
  save: saveFaceImage,
  load: loadFaceImage,
  delete: deleteFaceImage,
};

/**
 * Resizes a user-uploaded image file to a square-friendly PNG data URL (`<= maxSize` px)
 * so large phone photos don't bloat IndexedDB or GPU texture memory.
 */
export async function resizeImageFileToDataUrl(file: File, maxSize = 512): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image file"));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
