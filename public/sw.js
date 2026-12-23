// Lifo service worker: web push (AC-11) and offline reading of pages already seen while unlocked.
const CACHE = "lifo-v4"
const PAGES = "lifo-pages" // user data: dropped on sign-out
const OFFLINE = "/offline.html"
const SHARE = "lifo-share" // AC-21: the last thing shared into Lifo, until /share uses it
const ALIVE = "/__lifo/alive" // last moment the app was in use while unlocked
const LOCK_MS = 60_000 // same rule as the server: ≥ 1 minute away → locked
const AUTH = /^\/(sign-in|unlock|create-pin|restore)(\/|$)/
const WARM = ["/", "/todo", "/agenda", "/finance", "/finance?new=1", "/finance/subscriptions", "/notes", "/notes/new"]
const WARMED = "/__lifo/warmed" // when those were last refreshed; kept in the cache, since the browser stops an idle worker

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/icons/icon-192.png"])))
  self.skipWaiting()
})

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== PAGES && k !== SHARE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const isHtml = (res) => (res.headers.get("content-type") || "").includes("text/html")
const dropPages = () => Promise.all([caches.delete(PAGES), caches.delete(SHARE)])

async function unlocked() {
  const r = await (await caches.open(PAGES)).match(ALIVE)
  return !!r && Date.now() - Number(await r.text()) < LOCK_MS
}

/** Keep a copy of a page the server rendered for an unlocked session. */
async function keep(url, res) {
  const path = new URL(res.url || url).pathname
  if (/^\/(sign-in|restore)(\/|$)/.test(path)) return dropPages() // signed out
  if (!res.ok || res.redirected || AUTH.test(path) || !isHtml(res)) return
  await (await caches.open(PAGES)).put(url, res)
}

/** AC-21: store the shared text and photo (the page needs the PIN first), then open /share. */
async function keepShare(req) {
  try {
    const f = await req.formData()
    const c = await caches.open(SHARE)
    const text = (k) => String(f.get(k) || "").slice(0, 5000)
    await c.put("/__lifo/share", new Response(JSON.stringify({ title: text("title"), text: text("text"), url: text("url"), at: Date.now() })))
    const photo = f.get("photo")
    if (photo && typeof photo !== "string" && photo.size < 20_000_000) await c.put("/__lifo/share-photo", new Response(photo, { headers: { "content-type": photo.type } }))
    else await c.delete("/__lifo/share-photo")
  } catch {}
  return Response.redirect("/share", 303)
}

// Pages come from the network (the PIN lock runs there). Offline, a cached copy is shown only while
// the session would still be unlocked; otherwise the offline page, since the PIN needs the server.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url)
  if (url.origin === self.location.origin && url.pathname === "/share" && e.request.method === "POST") {
    e.respondWith(keepShare(e.request))
    return
  }
  if (url.origin !== self.location.origin || e.request.method !== "GET") return
  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(
      caches.match(e.request).then(
        (hit) =>
          hit ||
          fetch(e.request).then((res) => {
            if (res.ok) e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, res.clone())))
            return res
          }),
      ),
    )
    return
  }
  if (e.request.mode !== "navigate") return
  e.respondWith(
    fetch(e.request).then(
      (res) => {
        e.waitUntil(keep(url.href, res.clone()))
        return res
      },
      async () => {
        if (await unlocked()) {
          const c = await caches.open(PAGES)
          const hit = (await c.match(url.href, { ignoreVary: true })) || (await c.match(url.href, { ignoreSearch: true, ignoreVary: true }))
          if (hit) return hit
        }
        return caches.match(OFFLINE)
      },
    ),
  )
})

/** Refresh the main screens, so they can be read offline before they were opened. */
async function warm() {
  const last = await (await caches.open(PAGES)).match(WARMED)
  if (last && Date.now() - Number(await last.text()) < 10 * 60_000) return
  await (await caches.open(PAGES)).put(WARMED, new Response(String(Date.now())))
  let reached = 0
  for (const path of WARM) {
    const u = new URL(path, self.location.origin).href
    try {
      await keep(u, await fetch(u, { credentials: "same-origin" }))
      reached++
    } catch {}
  }
  if (reached === WARM.length) await prune()
}

/** Build files of old deploys: over 30 days old and on no saved page. */
async function prune() {
  const pages = await caches.open(PAGES)
  const used = new Set()
  for (const req of await pages.keys()) {
    const text = await (await pages.match(req)).text()
    for (const [path] of text.matchAll(/static\/[\w./~%-]+/g)) used.add("/_next/" + path)
  }
  const files = await caches.open(CACHE)
  for (const req of await files.keys()) {
    const path = new URL(req.url).pathname
    if (!path.startsWith("/_next/static/") || used.has(path)) continue
    const date = Date.parse((await files.match(req)).headers.get("date") || "")
    if (!(date > Date.now() - 30 * 86_400_000)) await files.delete(req)
  }
}

// Messages from LockGuard (components/shell/lock-guard.tsx).
self.addEventListener("message", (e) => {
  const type = e.data && e.data.type
  if (type === "alive") e.waitUntil(caches.open(PAGES).then((c) => c.put(ALIVE, new Response(String(Date.now())))))
  if (type === "locked") e.waitUntil(caches.open(PAGES).then((c) => c.delete(ALIVE)))
  if (type === "signed-out") e.waitUntil(dropPages())
  if (type === "warm") e.waitUntil(warm())
})

self.addEventListener("push", (e) => {
  const d = e.data ? e.data.json() : {}
  e.waitUntil(
    self.registration.showNotification(d.title || "Lifo", {
      body: d.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: d.tag,
      actions: d.actions || [],
      data: { url: d.url || "/notifications", ref: d.ref, notesUrl: d.notesUrl },
    }),
  )
})

// AC-22: Done / Snooze / Skip run in the background with the signed ref; Paid and Open notes open the app.
const BACKGROUND = ["done", "snooze", "skip"]

self.addEventListener("notificationclick", (e) => {
  e.notification.close()
  const data = e.notification.data || {}
  if (BACKGROUND.includes(e.action) && data.ref) {
    e.waitUntil(
      fetch("/api/notification-action", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ref: data.ref, action: e.action }) }).then(
        (r) => r.ok || self.registration.showNotification("Lifo", { body: "That didn't work. Open Lifo to do it there.", icon: "/icons/icon-192.png", data: { url: data.url } }),
        () => {},
      ),
    )
    return
  }
  const url = new URL((e.action === "notes" && data.notesUrl) || data.url || "/", self.location.origin).href
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).origin === self.location.origin)
      if (open) return open.navigate(url).then((c) => (c || open).focus())
      return self.clients.openWindow(url)
    }),
  )
})
