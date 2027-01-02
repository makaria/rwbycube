const SW_REVISION = "__SW_REVISION__";
const PRECACHE_MANIFEST = /* __PRECACHE_MANIFEST__ */ [];

const PRECACHE_PREFIX = "rwbycube-precache-";
const PRECACHE_NAME = `${PRECACHE_PREFIX}${SW_REVISION}`;
const RUNTIME_PREFIX = "rwbycube-runtime-";
const RUNTIME_CACHE_NAME = `${RUNTIME_PREFIX}${SW_REVISION}`;
const PRECACHE_CONCURRENCY = 3;

function normalizePath(pathname) {
  return pathname.endsWith("/") ? pathname : `${pathname}/`;
}

function isWithinScope(url, scope) {
  const scopeUrl = new URL(scope);
  if (url.origin !== scopeUrl.origin) return false;
  return normalizePath(url.pathname).startsWith(normalizePath(scopeUrl.pathname));
}

function getRelativePath(url, scope) {
  const scopePath = normalizePath(new URL(scope).pathname);
  if (!normalizePath(url.pathname).startsWith(scopePath)) return null;
  return url.pathname.slice(scopePath.length).replace(/^\/+/, "");
}

async function sha256Prefix(buffer, length) {
  const digest = await self.crypto.subtle.digest("SHA-256", buffer);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length && hex.length < length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex.slice(0, length);
}

// Safari rejects redirected responses returned directly to navigation requests.
async function cleanResponse(response) {
  if (!response.redirected) return response;
  const body = await response.arrayBuffer();
  const headers = new Headers(response.headers);
  headers.delete("content-encoding");
  headers.set("content-length", String(body.byteLength));
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function findExistingImmutableMatch(resolvedUrl) {
  const keys = await caches.keys();
  for (const key of keys) {
    if (!key.startsWith(PRECACHE_PREFIX) || key === PRECACHE_NAME) continue;
    const oldCache = await caches.open(key);
    const match = await oldCache.match(resolvedUrl);
    if (match && match.ok) {
      return match;
    }
  }
  return null;
}

async function precacheEntry(cache, entry, scope) {
  const resolvedUrl = new URL(entry.url, scope).href;

  if (entry.immutable) {
    const existing = await findExistingImmutableMatch(resolvedUrl);
    if (existing) {
      await cache.put(resolvedUrl, existing.clone());
      return;
    }
  }

  let fetchUrl = resolvedUrl;
  if (!entry.immutable && entry.revision) {
    const busted = new URL(resolvedUrl);
    busted.searchParams.set("__sw_rev", entry.revision);
    fetchUrl = busted.href;
  }

  const response = await fetch(
    new Request(fetchUrl, { cache: entry.immutable ? "default" : "reload" }),
  );
  if (!response.ok) {
    throw new Error(`Precache failed (${response.status}) for ${entry.url}`);
  }
  if (entry.revision && self.crypto?.subtle) {
    const body = await response.clone().arrayBuffer();
    const actual = await sha256Prefix(body, entry.revision.length);
    if (actual !== entry.revision) {
      throw new Error(
        `Precache revision mismatch for ${entry.url}: expected ${entry.revision}, got ${actual}`,
      );
    }
  }
  const clean = await cleanResponse(response);
  await cache.put(resolvedUrl, clean);
}

async function precacheAll(scope) {
  const cache = await caches.open(PRECACHE_NAME);
  let index = 0;

  async function worker() {
    while (index < PRECACHE_MANIFEST.length) {
      const current = index++;
      await precacheEntry(cache, PRECACHE_MANIFEST[current], scope);
    }
  }

  const workers = Array.from(
    { length: Math.min(PRECACHE_CONCURRENCY, PRECACHE_MANIFEST.length) },
    () => worker(),
  );
  await Promise.all(workers);
}

async function serveWithRangeSupport(request, cachedResponse) {
  const rangeHeader = request.headers.get("range");
  if (!rangeHeader) return cachedResponse;

  const buffer = await cachedResponse.arrayBuffer();
  const total = buffer.byteLength;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${total}` },
    });
  }

  const start = match[1] === "" ? Math.max(0, total - Number(match[2])) : Number(match[1]);
  const end =
    match[1] === "" || match[2] === "" ? total - 1 : Math.min(total - 1, Number(match[2]));

  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${total}` },
    });
  }

  const headers = new Headers(cachedResponse.headers);
  const sliced = buffer.slice(start, end + 1);
  headers.set("Content-Range", `bytes ${start}-${end}/${total}`);
  headers.set("Content-Length", String(sliced.byteLength));
  headers.set("Accept-Ranges", "bytes");

  return new Response(sliced, {
    status: 206,
    statusText: "Partial Content",
    headers,
  });
}

self.addEventListener("install", (event) => {
  // Do not call self.skipWaiting() here so active solves and lazy chunk imports
  // are never disrupted mid-session; updates activate cleanly on the next launch.
  event.waitUntil(precacheAll(self.registration.scope));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) =>
              (key.startsWith(PRECACHE_PREFIX) && key !== PRECACHE_NAME) ||
              (key.startsWith(RUNTIME_PREFIX) && key !== RUNTIME_CACHE_NAME),
          )
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const scope = self.registration.scope;
  if (!isWithinScope(url, scope)) return;

  const relPath = getRelativePath(url, scope);
  if (
    relPath === "sw.js" ||
    relPath === "pwa-version.json" ||
    relPath === "robots.txt" ||
    relPath === "llms.txt" ||
    relPath?.startsWith(".well-known/") ||
    relPath?.endsWith(".map")
  ) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PRECACHE_NAME);
        const indexUrl = new URL("./index.html", scope).href;
        const cached = await cache.match(indexUrl);
        if (cached) return cached;

        try {
          return await fetch(request);
        } catch {
          return Response.error();
        }
      })(),
    );
    return;
  }

  const normalizedAssetUrl = `${url.origin}${url.pathname}`;
  event.respondWith(
    (async () => {
      const precache = await caches.open(PRECACHE_NAME);
      const precached = await precache.match(normalizedAssetUrl);
      if (precached) {
        return serveWithRangeSupport(request, precached);
      }

      try {
        const networkResponse = await fetch(request);
        if (networkResponse.ok) {
          const runtime = await caches.open(RUNTIME_CACHE_NAME);
          event.waitUntil(runtime.put(request, networkResponse.clone()));
        } else if (networkResponse.status === 404 && relPath?.startsWith("assets/")) {
          event.waitUntil(self.registration.update().catch(() => {}));
        }
        return networkResponse;
      } catch {
        const runtime = await caches.open(RUNTIME_CACHE_NAME);
        const cachedRuntime = await runtime.match(request);
        return cachedRuntime ? serveWithRangeSupport(request, cachedRuntime) : Response.error();
      }
    })(),
  );
});
