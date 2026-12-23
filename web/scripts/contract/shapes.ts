// What each earlier build wrote into this browser (WEB-134), one step for each change of a record's shape, taken from the code of the
// commit it names (`git show <commit>:web/src/store/…`, `…/social/localApi.ts`). A step holds what the ones before it wrote too: a
// profile that was used all along. The next change of a shape adds a step here, and none is ever edited.

import type { LapPost } from '../../src/social/contracts'

export interface Shape { name: string; commit: string; version: 1 | 2 | 3; records: (l: Given) => Partial<Record<'sessions' | 'cache' | 'pbs' | 'social', object[]>> }
/** `like`: a sample lap, whose track and telemetry the records are of. `now`: when. */
export interface Given { like: LapPost; now: number }

/** The Session, as much of it as the store's own reading looks at; `more` is what later builds computed besides. */
export const session = (key: string, times: number[], more: object = {}): Record<string, unknown> => ({
  key, name: `${key}.MP4`, bytes: 1000, x: Float64Array.of(1, 2, 3), y: Float64Array.of(4, 5, 6),
  laps: times.map((timeS, i) => ({ n: i + 1, timeS, clean: true, valid: true })), track: { name: 'Old Ring', provisional: false, line: [0, 0, 1, 1] },
  summary: { lapCount: times.length, fastestS: Math.min(...times), fastestN: times.indexOf(Math.min(...times)) + 1 }, ...more })
const timing = { media: false, moving: 100, rejected: 0, spacingS: 0.1, droppedFraction: 0, movingFraction: 0, outsideS: 0, inLaps: null, lapDropouts: [0, 2], dropoutWhere: [0, 0] }
const record = (key: string, times: number[], savedAt: number, more: object = {}) => ({
  id: `${key}:1000:5`, key, name: `${key}.MP4`, date: 5, bytes: 1000, track: 'Old Ring', lapCount: times.length, fastestS: Math.min(...times), fastestN: 1, lapTimes: times,
  chapters: [{ name: `${key}.MP4`, size: 1000, lastModified: 5 }], savedAt, cached: true, ...more })
const post = ({ like, now }: Given, id: string, agoS: number, more: object = {}) => ({ id: `post:${id}`, post: { id, trackId: like.track.id, lapTimeS: like.lapTimeS, createdAt: now - 1000 * agoS,
  vehicleClass: like.vehicleClass, conditions: like.conditions, caption: `shared as ${id}`, visibility: 'public', sectorsS: like.sectorsS, trace: like.trace, ...more } })
const user = (id: string, handle: string, more: object = {}) => ({ id, handle, name: `Old ${handle}`, avatarSeed: 7, homeTrackId: null, bio: '', ...more })
const comment = (g: Given, id: string, postId: string, agoS: number, more: object = {}) => ({ id: `comment:${id}`, comment: { id, postId, text: `said as ${id}`, createdAt: g.now - 1000 * agoS, ...more } })

export const SHAPES: Shape[] = [
  { name: 'WEB-20', commit: '7bdf521f', version: 1, records: ({ now }) => ({
    sessions: [record('GX010001', [50, 49], now - 9e6)],
    cache: [{ id: 'GX010001:1000:5', session: session('GX010001', [50, 49]), video: undefined, otherRecordings: undefined }],
    pbs: [{ track: 'Old Ring', timeS: 49, date: 5, sessionId: 'GX010001:1000:5' }] }) },
  { name: 'WEB-54 and 59', commit: 'd4da1695', version: 1, records: ({ now }) => ({
    sessions: [record('GX010002', [52, 51], now - 8e6, { sectorLines: [[0, 0, 1, 1]], sectorFrame: [1, 4, 3], lineMode: 'delta' })],
    cache: [{ id: 'GX010002:1000:5', session: session('GX010002', [52, 51], { timing, sectorLines: [[0, 0, 1, 1]], lineMode: 'delta' }) }] }) },
  { name: 'WEB-98', commit: 'd7c6d506', version: 2, records: (g) => ({ social: [
    { id: 'profile', user: user('me', 'old_hand') }, post(g, 'u-98', 900, { trackId: 'u-t98' }), { id: 'track:u-t98', track: { id: 'u-t98', name: 'Old Quarry', country: '', lengthM: 900, outline: [[0, 0], [9, 0], [9, 9]] } },
    { id: `like:${g.like.id}` }, { id: 'like:u-98' }, { id: `follow:${g.like.author.id}` }, comment(g, 'c98', 'u-98', 800)] }) },
  { name: 'WEB-100', commit: 'f0ea4fcc', version: 2, records: (g) => ({ social: [
    post(g, 'u-100', 850, { media: { state: 'ready', poster: true, video: { bytes: 9, width: 1280, height: 720, durationS: g.like.lapTimeS, t: g.like.trace.t } } }), post(g, 'u-100p', 840, { media: { state: 'preparing' } }),
    { id: 'from:u-100', from: 'abc', lapN: 3 }, { id: 'at:abc', at: g.like.track.id }] }) },
  { name: 'WEB-102 and 107', commit: '46a07887', version: 2, records: (g) => ({ social: [
    post(g, 'u-107', 700), { id: '~tele:u-107', telemetry: g.like.trace }, { id: 'saved:u-107', savedAt: g.now - 6e5 }, { id: 'seen', at: g.now - 6e5 }, comment(g, 'c107', 'u-107', 650, { atM: 5 })] }) },
  { name: 'WEB-109 and 111', commit: '42630ec7', version: 2, records: (g) => ({ social: [
    { id: 'profile', user: user('me', 'old_hand', { vehicleClass: g.like.vehicleClass, kart: 'an old one' }) },
    post(g, 'u-111', 600, { visibility: 'followers', open: [g.now - 6e5, g.now - 5e5], session: { bestN: 1, laps: [{ n: 1, timeS: g.like.lapTimeS }, { n: 2, timeS: g.like.lapTimeS + 1 }] } }),
    { id: 'key:a-key-of-old', key: 'a-key-of-old', of: 'u-111' }, { id: 'privacy', privacy: { visibility: 'followers', comments: 'everyone' }, since: g.now - 6e5 },
    { id: 'like:u-111', at: g.now - 5e5 }, { id: 'report:lap:s1', report: { id: 'lap:s1', kind: 'lap', reason: 'Spam', at: g.now - 5e5, who: g.like.author } }] }) },
  { name: 'WEB-113', commit: 'd9b1ebe7', version: 2, records: ({ now }) => ({
    sessions: [record('GX010113', [48.5, 48], now - 5e6)], cache: [{ id: 'GX010113:1000:5', session: session('GX010113', [48.5, 48], { timing, stats: { report: { wall: 7e11 } } }) }],
    pbs: [{ track: 'Old Ring', timeS: 48, date: 5, sessionId: 'GX010113:1000:5', rows: [{ key: 'GX010001', timeS: 49, startMs: 0, way: 0, laps: 0 }, { key: 'GX010113', timeS: 48, startMs: 7e11, way: 0, laps: 2 }] }] }) },
  { name: 'WEB-115', commit: '38d9d104', version: 2, records: (g) => ({ social: [post(g, 'f-115', 500, { source: 'file', by: user('x-115', 'old_friend') })] }) },
  { name: 'WEB-117 to 120', commit: '97d2c0f7', version: 2, records: (g) => ({ social: [
    post(g, 'u-117', 400, { first: 'Other', editedAt: g.now - 3e5, mentions: [{ handle: g.like.author.handle, id: g.like.author.id, at: g.now - 4e5 }], caption: `with @${g.like.author.handle}` }),
    comment(g, 'c117', 'u-117', 390, { editedAt: g.now - 3e5 }), comment(g, 'r117', 'u-117', 380, { replyTo: 'c117' }), { id: 'cheer:c117', at: g.now - 3e5 },
    comment(g, 'd117', 'u-117', 370), { id: 'gone:d117', gone: 'u-117', by: 'me', at: g.now - 20_000 },
    { id: `rival:${g.like.author.id}`, at: g.now - 3e5 }, { id: `goal:time-${g.like.track.id}-${g.like.vehicleClass}-30000`, goal: { id: `time-${g.like.track.id}-${g.like.vehicleClass}-30000`, trackId: g.like.track.id, vehicleClass: g.like.vehicleClass, targetS: 30, setAt: g.now - 3e5 } },
    { id: 'tried:2:u-117', at: g.now - 2e5, of: 9 }] }) },
  { name: 'WEB-126 and 127', commit: 'a6ddcce1', version: 2, records: (g) => ({
    sessions: [record('GX010127', [47.5, 47], g.now - 4e6, { title: 'A name of old', wall: 8e11, lib: { at: g.now - 4e6, bytes: 100, wall: 8e11, shape: null } })],
    cache: [{ id: 'GX010127:1000:5', session: session('GX010127', [47.5, 47], { timing, stats: { report: { wall: 8e11 } } }) }],
    social: [{ id: 'club:o126', club: { name: 'Old Club', about: '', homeTrackId: null, createdAt: g.now - 3e5 } }, { id: 'member:o126', spans: [[g.now - 3e5]] },
      { id: 'challenge:h126', challenge: { title: 'Old Challenge', trackId: g.like.track.id, vehicleClass: g.like.vehicleClass, clubId: 'o126', startsAt: g.now - 3e5, endsAt: g.now + 9e6, by: 'me' } }] }) },
  { name: 'WEB-148', commit: 'WEB-148', version: 3, records: (g) => ({ social: [
    post(g, 'u-148', 300, { trace: undefined }), { id: '~trace:u-148', trace: g.like.trace }, { id: '~tele:u-148', telemetry: g.like.trace }, { id: 'rev', rev: 'of-148', log: [['', ['post:u-148']]] }] }) },
  { name: 'WEB-165', commit: 'a030cd31', version: 3, records: (g) => ({
    sessions: [record('GX010165', [46.5, 46], g.now - 3e6, { track: 'Old Ring', provisional: false, wall: 9e11, marks: [{ id: 'm165', kind: 'manual', chapter: 'GX010165.MP4', t: 5, t_end: null, type: 'note', colour: 'cyan', note: 'Of old', created: null }] })],
    cache: [{ id: 'GX010165:1000:5', session: session('GX010165', [46.5, 46], { timing, stats: { report: { wall: 9e11 } } }) }] }) },
]

/** Writes what a profile holds that used every build up to `shape`, with the database of that version: the page's own code has not opened it yet. */
export async function writeAsOf(shape: Shape, given: Given): Promise<Map<string, unknown>> {
  await new Promise<void>((ok, no) => { const r = indexedDB.deleteDatabase('pacer'); r.onsuccess = () => ok(); r.onerror = r.onblocked = () => no(new Error('the database is in use')) })
  const db = await new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('pacer', shape.version)
    r.onupgradeneeded = () => { for (const s of ['sessions', 'cache', 'pbs', ...(shape.version > 1 ? ['social'] : [])]) r.result.createObjectStore(s, { keyPath: s === 'pbs' ? 'track' : 'id' }) }
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  })
  const stores = [...db.objectStoreNames], tx = db.transaction(stores, 'readwrite'), all = new Map<string, unknown>()
  for (const s of SHAPES.slice(0, SHAPES.indexOf(shape) + 1)) for (const [store, rows] of Object.entries(s.records(given))) for (const r of rows) {
    tx.objectStore(store).put(r)
    all.set(`${store} ${'track' in r && store === 'pbs' ? r.track : (r as { id: string }).id}`, r)
  }
  await new Promise<void>((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = () => no(tx.error) })
  db.close()
  return all
}
