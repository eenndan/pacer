// The service worker (WEB-21, WEB-PLAN §3.1): precaches the shell, every chunk, the workers and
// core.wasm, so after the first visit the page opens with no network at all. Hand-written, no
// Workbox: scripts/sw-plugin.mjs copies this file to dist/sw.js at build end and replaces the two
// placeholders below with the precache manifest and a cache name derived from its hash. Plain JS
// on purpose: it is not part of the page's TypeScript program and is never bundled.

/** @type {{ url: string, hash: string, late?: boolean }[]} url relative to this file. */
const MANIFEST = self.__PACER_MANIFEST__
/** @type {string} pacer-<hash of the manifest>: a new deploy is a new cache. */
const CACHE = self.__PACER_CACHE__
const PREFIX = 'pacer-'

const scope = new URL('./', self.location.href)
const abs = (u) => new URL(u, scope).href
// index.html is cached under the scope URL itself ("./"): Cloudflare Pages redirects
// /index.html to /, and a redirected response cannot answer a navigation.
const INDEX = scope.href
const URLS = new Set(MANIFEST.map((e) => abs(e.url)))
// core.wasm keeps its name from deploy to deploy, so its address says which it is (WEB-158): `?v=` and its hash. A tab of a
// build before that asks for it without.
const NAMED = new Set([...URLS].filter((u) => u.includes('?v=')).map((u) => u.split('?')[0]))

// The page is cross-origin isolated (SharedArrayBuffer for the scan and export workers). A
// response served from here stands in for the server's, so it must carry the same two headers
// or isolation is lost offline; workers take their policy from their script's response too.
const ISOLATION = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

function isolated(res) {
  if (!res || res.type === 'opaque' || res.type === 'opaqueredirect') return res
  const h = res.headers
  if (h.get('cross-origin-opener-policy') && h.get('cross-origin-embedder-policy')) return res
  const headers = new Headers(h)
  for (const [k, v] of Object.entries(ISOLATION)) headers.set(k, v)
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}

/** WEB-152: a host that answers for a file it has not with its start page, and "200" (Cloudflare Pages does, between two deploys):
 *  kept under a script's name, that page would break this version for as long as it is there. */
const stray = (res, url) => !/(\/|\.html)$/.test(url) && /^text\/html/i.test(res.headers.get('content-type') ?? '')

/** Fetch one manifest entry and store it. Unhashed names (index.html, core.wasm) skip the HTTP cache. */
async function put(cache, entry) {
  const url = abs(entry.url)
  const hashedName = entry.url.startsWith('assets/')   // all of them, whatever the build makes of the hash
  const res = await fetch(new Request(url, { cache: hashedName ? 'default' : 'reload', priority: 'low' }))
  if (!res.ok || res.redirected || stray(res, url)) throw new Error(`precache ${url}: HTTP ${res.status}`)
  await cache.put(url, isolated(res))
}

/** SRV-92: four at a time. All 660 at once left a page that asked for its own next file, or a film, a hundredth of a slow line. */
async function putAll(cache, entries, failed) {
  const left = [...entries]
  await Promise.all(Array.from({ length: 4 }, async () => { for (let e; (e = left.shift()); ) await put(cache, e).catch(failed) }))
}

/** WEB-174: a new version takes over once the one there has answered nothing for a moment. An open page that asked for something as they changed
 *  places (its later chunks; a slow computer is long at them) left Chrome waiting for the old one's idle end, 39 s, and after such a change that
 *  page's requests went past every service worker to the server, which has its files no more: 9 times of 9, in a Chrome no test drove. */
const QUIET_MS = 1000
let asked = 0   // when a page last asked this version for something
self.addEventListener('message', (event) => (event.data === 'stay' ? event.waitUntil(stay()) : event.ports[0]?.postMessage(Date.now() - asked)))
async function quiet() {
  // A minute at most: a page that never rests does not keep a version out. Ten seconds were too few for a slow computer still at its first page:
  // the change of places then came in the middle of its requests, and hung for more than a minute (WEB-280). One that does not answer (an earlier build) is taken for quiet.
  for (let i = 0; i < 60 && self.registration.active; i++) {
    const ms = await new Promise((ok) => {
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = (e) => ok(e.data)
      self.registration.active.postMessage('quiet?', [port2])
      setTimeout(ok, QUIET_MS, QUIET_MS)
    })
    if (ms >= QUIET_MS) return
    // Never longer than that: with the clock put back meanwhile, `ms` is far below nought (WEB-187).
    await new Promise((ok) => setTimeout(ok, Math.min(QUIET_MS, QUIET_MS - ms)))
  }
}

/** WEB-337: what a request does that comes in the very moment of the change, a rest or not. Chrome ends the old version, starts it anew for that
 *  request, and (159; put right in its later source) has forgotten that it was to go: it stays until nobody has asked it for anything for 30 s, or
 *  five minutes. By then the new one had been ended too, for having nothing to do, and a page handed to a version that does not run has its
 *  requests go past it, to the server: its later chunks are not there. So the new version stays awake until it is in charge, and asks once
 *  more, which Chrome acts on at once. (Once: of all it is asked while it waits, only the first counts.) */
const STAY_MS = 280_000   // with the 30 s Chrome gives an idle one, past the five minutes after which it changes them whatever is asked
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))
let inCharge = false   // and then it must have nothing in hand: that would hold back the version after it
async function stay() {
  const end = Date.now() + STAY_MS, sleep = async (still) => { while (!inCharge && still() && Date.now() < end) await pause(200) }
  await sleep(() => self.registration.installing)
  await pause(1000)   // the change, where nothing came between
  if (inCharge || !self.registration.waiting) return
  await quiet()
  self.skipWaiting().catch(() => {})
  await sleep(() => self.registration.waiting)
}

self.addEventListener('install', (event) => {
  if (self.registration.active) self.registration.installing?.postMessage('stay')
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      // The shell and the scan path first: install fails (and retries next visit) only if
      // these fail. The export worker (mediabunny, the largest file) comes after and may fail
      // on a flaky first visit; the fetch handler fills it in the first time it is used.
      await putAll(cache, MANIFEST.filter((e) => !e.late))
      await putAll(cache, MANIFEST.filter((e) => e.late), () => {})
      // Take over at once: a new version serves the next load with no prompt and no reload.
      // A page still open on an earlier version keeps working: its chunks stay in that version's
      // cache, which goes only when no page is open (tidy).
      await quiet()
      await self.skipWaiting()
    })(),
  )
})

/** Deletes the caches of earlier versions but the last, once no page but `but` is open: one left open over two deploys lost its
 *  chunks and its workers, which the server had not kept either (WEB-158). A page that updates is itself open, so the
 *  next page opened alone tidies up. A version being installed is newer than this one, and not touched. */
async function tidy(but) {
  const all = (await caches.keys()).filter((k) => k.startsWith(PREFIX)), here = all.indexOf(CACHE)   // in creation order
  const old = all.slice(0, Math.max(0, here)).slice(0, -1)
  if (!old.length) return
  // The page that `but` takes the place of is among those open until it has gone: reloaded alone, it never tidied. So a second look (WEB-174).
  for (const later of but ? [0, 2000] : [0]) {
    await new Promise((ok) => setTimeout(ok, later))
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (open.every((c) => c.id === but)) return void (await Promise.all(old.map((k) => caches.delete(k))))
  }
}

self.addEventListener('activate', (event) => {
  inCharge = true
  event.waitUntil(
    (async () => {
      await tidy()
      await self.clients.claim()
    })(),
  )
})

/** WEB-41: a file of an EARLIER deploy, asked for by a tab still open on it (its lazy chunks, its workers, its
 *  core.wasm): the earlier cache that was kept has it; the network may not. The latest first. */
async function servePrevious(key, request) {
  for (const name of (await caches.keys()).reverse()) {
    if (!name.startsWith(PREFIX) || name === CACHE) continue
    // Not by `open`, which makes one that `tidy` has just deleted anew: empty, and for good, for it stands as the newest (SRV-94).
    const hit = await caches.match(key, { cacheName: name })
    if (hit) return isolated(hit)
  }
  return fetch(request)
}

async function serve(key, request) {
  const cache = await caches.open(CACHE)
  const hit = (await cache.match(key)) ?? (await caches.match(key))
  if (hit) return isolated(hit)
  // Not cached yet (a late entry that failed at install, or a cache evicted): the network,
  // and keep the answer so the next load is offline-safe.
  const res = await fetch(request)
  if (res.ok && !res.redirected && !stray(res, key) && URLS.has(key)) await cache.put(key, isolated(res.clone()))
  return res
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  asked = Date.now()
  // Only same-origin GETs for files we precached. Range requests (a <video> reading a file)
  // and everything else go straight through; blob: URLs never reach a service worker.
  if (req.method !== 'GET' || req.headers.has('range')) return
  const url = new URL(req.url)
  if (url.origin !== scope.origin) return
  let key
  if (req.mode === 'navigate') {
    // The drop screen at any query string (?perf, ?fixture) is the cached index.html.
    if (url.pathname !== scope.pathname && url.pathname !== scope.pathname + 'index.html') return
    key = INDEX
    event.waitUntil(tidy(event.resultingClientId))
  } else {
    if (!url.search.startsWith('?v=')) url.search = ''
    url.hash = ''
    if (!URLS.has(url.href)) {
      if (url.pathname.startsWith(scope.pathname + 'assets/') || NAMED.has(url.href.split('?')[0])) event.respondWith(servePrevious(url.href, req))
      return
    }
    key = url.href
  }
  event.respondWith(serve(key, req))
})

// ---- a notice while Pacer is closed (SRV-99.37). What rings is empty: what it is, the server says to whoever is signed in here. A browser wants something shown each time, so there is always a line.
self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let is = null
    try {
      const r = await fetch(new URL('api/more/push/what', scope), { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Zone': String(-new Date().getTimezoneOffset()) }, body: JSON.stringify({ 0: (await self.registration.pushManager.getSubscription())?.endpoint }) })
      is = (await r.json()).value
    } catch { /* no line, or no server: the line below */ }
    const open = await self.clients.matchAll({ type: 'window' }), icon = new URL('icons/icon-192.png', scope).href
    // One at a time: the next takes its place. Without a sound where Pacer is being looked at, for the bell there says it.
    await self.registration.showNotification(is ? is.title : 'Something new in Pacer', {
      body: is && is.more > 0 ? `And ${is.more} more in Activity` : '', tag: 'pacer', icon, silent: open.some((c) => c.visibilityState === 'visible'), data: { href: is ? is.href : '#/activity', to: is ? is.to : '' },
    })
  })())
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const to = new URL(scope.pathname + (/^#\//.test(event.notification.data?.href) ? event.notification.data.href : '#/activity'), scope).href
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window' }), page = all.find((c) => c.visibilityState === 'visible') ?? all[0]
    // A page that is open is told, and goes there itself, or asks first where something is being written (social/installed.ts `launched`).
    if (page) { page.postMessage({ pacerOpen: to }); await page.focus().catch(() => {}); return }
    await self.clients.openWindow(to)
  })())
})
