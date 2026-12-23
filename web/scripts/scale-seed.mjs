// Two seasons of a keen user (WEB-148), written straight into this origin's store: what scale.mjs times and the edge case
// 'scale-seasons' holds, at its own size. All of it is made up here, by dice of its own; the shapes are those the app keeps.

/** The id of the `k`th of one's own laps, or, from `mine` on, of the others': as spread as the app's random ones. */
export const lapId = (k, own = true) => `u-${(Math.imul(k + 1, 0x9e3779b1) >>> 0).toString(16).padStart(8, '0')}-${own ? 'm' : 'o'}${k}`
/** In the page, on an origin whose store the app has made. Answers with what was written. `apart`: each trace in a record of its own, as since WEB-148. */
export async function seedSocial({ mine, others, comments, reactions, recordings, telemetry, apart = true }) {
  const open = () => new Promise((ok, no) => { const o = indexedDB.open('pacer'); o.onsuccess = () => ok(o.result); o.onerror = () => no(o.error) })
  const db = await open()
  const put = (store, rows) => new Promise((ok, no) => { const t = db.transaction(store, 'readwrite', { durability: 'relaxed' }), s = t.objectStore(store); for (const r of rows) s.put(r); t.oncomplete = () => ok(); t.onabort = () => no(t.error) })
  let a = 148
  const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const pick = (l) => l[Math.floor(r() * l.length)], round = (v, p) => Math.round(v * p) / p, DAY = 864e5
  // The sample's four tracks by id, and four of the user's own.
  const TRACKS = ['quillmere', 'dustbowl-nine', 'marrow-bay', 'tinder-hollow', 'u-own-1', 'u-own-2', 'u-own-3', 'u-own-4'].map((id, k) => ({ id, size: 120 + 12 * k, lobes: 2 + (k % 3), base: 44 + 2 * k }))
  const at = (t, f) => { const w = 2 * Math.PI * f, d = t.size * (1 + 0.25 * Math.sin(t.lobes * w)); return [d * Math.cos(w), 0.6 * d * Math.sin(w)] }
  const lapOf = (t, timeS, n) => {
    const x = [], y = [], speed = [], clock = [], phase = 6 * r()
    let sum = 0
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1), [px, py] = at(t, f), v = 14 + 5 * Math.sin(2 * Math.PI * 5 * f + phase) + 2 * Math.sin(2 * Math.PI * 9 * f)
      x.push(round(px, 10)); y.push(round(py, 10)); speed.push(round(v, 100))
      if (i) sum += 2 / (v + speed[i - 1])
      clock.push(sum)
    }
    return { lengthM: 7 * t.size, t: clock.map((c) => round((c * timeS) / sum, 1000)), speed, x, y, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }
  }
  await put('social', TRACKS.slice(4).map((t, k) => ({ id: `track:${t.id}`, track: { id: t.id, name: `Home circuit ${k + 1}`, country: '', lengthM: 7 * t.size, outline: Array.from({ length: 120 }, (_, i) => at(t, i / 120)) } })))
  const KITS = ['Senior', 'Junior', 'Rental', 'Shifter', 'Senior', 'Rental', 'Junior', 'Shifter', 'Rental', 'Senior', 'Junior', 'Shifter'], END = Date.now() - 2 * 3600e3
  const ids = [], all = mine + others
  const recs = Array.from({ length: recordings }, (_, k) => ({ key: `01${1000 + k}`, bytes: 4e9 + 1e6 * k, when: END - (k * 700 * DAY) / Math.max(1, recordings) }))
  const token = ({ key, bytes }) => { let h = 0x811c9dc5; for (const c of `${key}|${bytes}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0; return h.toString(16) }
  let batch = []
  for (let k = 0; k < all; k++) {
    const own = k < mine, who = Math.floor(r() * 12), rec = own ? k % Math.max(1, recordings) : 0, t = own ? TRACKS[(recs.length ? rec : k) % 8] : TRACKS[Math.floor(r() * 4)]
    const createdAt = Math.round(own && recs.length ? recs[rec].when - 6 * 60e3 * Math.floor(k / recs.length) : END - r() * 700 * DAY), vehicleClass = own ? (rec % 4 === 3 ? 'Rental' : 'Senior') : KITS[who]
    const lapTimeS = round(t.base * (1 + 0.12 * r()) + (createdAt < END - 350 * DAY ? 0.8 : 0), 1000), id = `u-${(Math.imul(k + 1, 0x9e3779b1) >>> 0).toString(16).padStart(8, '0')}-${own ? 'm' : 'o'}${k}`, trace = lapOf(t, lapTimeS, 201), third = [0, 67, 133, 200].map((i) => trace.t[i])
    const post = { id, trackId: t.id, lapTimeS, createdAt, vehicleClass, conditions: r() < 0.8 ? 'Dry' : 'Wet', caption: r() < 0.5 ? 'Tyres came in on lap six and then it all worked.' : '', visibility: own && r() < 0.05 ? 'private' : 'public',
      sectorsS: [1, 2, 3].map((i) => round(third[i] - third[i - 1], 1000)), ...(apart ? {} : { trace }), ...(own ? {} : { by: `s-${who + 1}` }) }
    ids.push(id)
    batch.push({ id: `post:${id}`, post }, ...(apart ? [{ id: `~trace:${id}`, trace }] : []))
    if (telemetry) { const full = lapOf(t, lapTimeS, 801); batch.push({ id: `~tele:${id}`, telemetry: { ...full, g: { across: full.speed.map((v) => round(v / 20, 100)), along: full.speed.map((v) => round(v / 30, 100)), source: 'gps' } } }) }
    if (own && recs.length) batch.push({ id: `from:${id}`, from: token(recs[rec]), lapN: 1 + Math.floor(k / recs.length) })
    if (batch.length >= 200) { await put('social', batch); batch = [] }
  }
  for (let k = 0; k < comments; k++) {
    const own = r() < 0.2, id = `x${k}`, postId = pick(ids)
    batch.push({ id: `comment:${id}`, comment: { id, postId, text: pick(['What tyre pressures were you on?', 'That exit is lovely. How late are you on the throttle?', 'Clean!']), createdAt: Math.round(END - r() * 700 * DAY) }, ...(own ? {} : { by: `s-${1 + Math.floor(12 * r())}` }) })
  }
  for (let k = 0; k < reactions; k++) {
    const own = r() < 0.2, by = own ? '' : `by:s-${1 + Math.floor(12 * r())}:`
    batch.push({ id: k % 10 ? `${by}like:${pick(ids)}` : `${by}cheer:x${Math.floor(r() * comments)}`, at: Math.round(END - r() * 700 * DAY) })
  }
  for (const k of [1, 2, 3, 4, 5]) batch.push({ id: `follow:s-${k}`, at: END })
  for (const k of [1, 2]) batch.push({ id: `rival:s-${k}`, at: END - 300 * DAY })
  for (const k of [0, 1, 2]) batch.push({ id: `goal:time-${TRACKS[k].id}-Senior-${44000 + 2000 * k}`, goal: { id: `time-${TRACKS[k].id}-Senior-${44000 + 2000 * k}`, trackId: TRACKS[k].id, vehicleClass: 'Senior', targetS: 44 + 2 * k, setAt: END - 100 * DAY } })
  batch.push({ id: 'rev', rev: 'seeded' })
  for (let i = 0; i < batch.length; i += 5000) await put('social', batch.slice(i, i + 5000))
  await put('sessions', recs.map((s, k) => ({ id: `${s.key}:${s.bytes}:1`, key: s.key, name: `GX01${1000 + k}.MP4`, date: s.when, bytes: s.bytes, track: `Circuit ${1 + (k % 8)}`, lapCount: 17, fastestS: 44 + 2 * (k % 8) + r(), fastestN: 5, lapTimes: Array.from({ length: 17 }, () => round(46 + r(), 1000)),
    chapters: [{ name: `GX01${1000 + k}.MP4`, size: s.bytes, lastModified: 1 }, { name: `GX02${1000 + k}.MP4`, size: s.bytes, lastModified: 1 }], savedAt: s.when, cached: false, wall: s.when })))
  if (recs.length) localStorage.setItem('pacer.recent', '20')
  db.close()
  return { posts: ids.length, comments, reactions, recordings }
}

/** The logbook of the recordings that are there (WEB-185): what the driver wrote of three days in four, the ideal lap and the day of each, and two
 *  recordings in three at one home track, where the chart of best laps and the ranking of the rows have the most to go through. */
export async function seedLogbook() {
  const db = await new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => ok(o.result) }), t = db.transaction('sessions', 'readwrite'), s = t.objectStore('sessions')
  const recs = await new Promise((ok) => { const g = s.getAll(); g.onsuccess = () => ok(g.result) }), of = (l, k) => l[k % l.length]
  recs.sort((a, b) => a.date - b.date).forEach((rec, k) => s.put({ ...rec, ...(k % 3 ? { track: 'Circuit 1', fastestS: 46 - 2 * (k / recs.length) + ((k * 37) % 100) / 60 } : {}), wall: rec.date,
    sum: { idealS: 43.5, trust: k % 23 ? '' : 'dropout', way: k % 5 ? 1 : -1 },
    ...(k % 4 ? { diary: { conditions: of(['dry', 'dry', 'damp', 'wet', 'mixed'], k), kart_no: String(k % 40), air_temp_c: 8 + (k % 22), track_temp_c: 12 + (k % 30), tyre_set: `Set ${1 + (k % 9)}`, tyre_laps: 17 * (k % 9), pressure_unit: 'bar', cold_front: 0.8, cold_rear: 0.82,
      sprocket_front: 10, sprocket_rear: 76 + (k % 8), axle: of(['Medium', 'Hard'], k), notes: `Heat ${1 + (k % 6)}. ${of(['Understeer in the hairpin until lap six.', 'Rear came in late, then it was quick.', 'Carb a touch lean.'], k)} ${'Front width back to 8 mm for the next one. '.repeat(k % 7)}`, updated: rec.date } } : {}) }))
  await new Promise((ok, no) => { t.oncomplete = ok; t.onabort = () => no(t.error) })
  db.close()
  return recs.length
}

/** A clip of `bytes` on each of the laps `ids`, beside their records; the files hold nothing but their size. */
export async function seedClips({ ids, bytes }) {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true })
  const db = await new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => ok(o.result) })
  for (const id of ids) {
    for (const [ext, size] of [['mp4', bytes], ['jpg', 40_000]]) { const w = await (await dir.getFileHandle(`${id}.${ext}`, { create: true })).createWritable(); await w.truncate(size); await w.close() }
    await new Promise((ok) => { const t = db.transaction('social', 'readwrite'), s = t.objectStore('social'), g = s.get(`post:${id}`), h = s.get(`~trace:${id}`); h.onsuccess = () => { const p = g.result.post, clock = (p.trace ?? h.result.trace).t; p.media = { state: 'ready', poster: true, video: { bytes, width: 1280, height: 720, durationS: p.lapTimeS, fps: 30, t: clock } }; s.put(g.result) }; t.oncomplete = ok })
  }
  db.close()
}

/** The computed Session of the recording kept last, copied beside `n` of the seeded records: what 60 cached ones weigh. */
export async function seedCaches({ n }) {
  const db = await new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => ok(o.result) })
  const all = (store) => new Promise((ok) => { const g = db.transaction(store).objectStore(store).getAll(); g.onsuccess = () => ok(g.result) })
  const [one] = await all('cache'), recs = (await all('sessions')).filter((r) => !r.cached).sort((a, b) => b.savedAt - a.savedAt).slice(0, n)
  for (const r of recs) await new Promise((ok) => { const t = db.transaction(['cache', 'sessions'], 'readwrite'); t.objectStore('cache').put({ ...one, id: r.id }); t.objectStore('sessions').put({ ...r, cached: true }); t.oncomplete = ok })
  db.close()
  return recs.length
}
