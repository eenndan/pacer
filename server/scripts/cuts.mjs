// `npm run cuts [part of a name ...] [--shard 1/3]`: every act of a driver that the server keeps, broken off after each of its writes, and asked again as their page does (SRV-87).
// Each time all that the tables have more is held against what the act leaves when nothing breaks: nothing lost, nothing twice. A server of its own (cuts.ts, own.mjs), a few minutes.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { jpeg, mp4, webm } from './files.mjs'
import { own } from './own.mjs'
import { databaseAt, open, tables } from './state.mjs'

const asked = process.argv.slice(2), loud = asked.includes('--loud'), part = asked.indexOf('--shard'), [mine, of] = part < 0 ? [1, 1] : asked.splice(part, 2)[1].split('/').map(Number), names = asked.filter((a) => !a.startsWith('--')), dir = mkdtempSync(join(tmpdir(), 'pacer-cuts-')), server = await own(join(dir, 'state'), 'scripts/cuts.ts')
let bad = 0, n = 0
const say = (is, what) => { n++; if (!is) bad++; if (!is || loud) console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
// The sample's laps are what is driven here: with nothing there is no line to post.
const here = fileURLToPath(new URL('..', import.meta.url)), seed = join(dir, 'seed.sql'), run = (cmd, ...a) => { const r = spawnSync(join(here, cmd), a, { cwd: here, encoding: 'utf8', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } }); if (r.status) throw new Error(r.stderr) }
run('../web/node_modules/.bin/tsx', 'scripts/seed.ts', seed)
run('node_modules/.bin/wrangler', 'd1', 'execute', 'pacer', '--local', '--config', server.config, '--persist-to', server.state, '--file', seed)
await server.start({ STAGE: 'local', mail: false }, ['--test-scheduled'])
if (!(await server.ask('/')).status) { console.error(server.log()); await server.end(); process.exit(1) }
process.on('uncaughtException', (e) => { console.error(e); void server.end().then(() => { rmSync(dir, { recursive: true, force: true }); process.exit(1) }) })
process.env.PACER_SERVER = `http://127.0.0.1:${server.port}`
const { as, cron, sampleDrive, unbroken } = await import('./client.mjs?cuts'), file = databaseAt(server.state)
const db = (text, ...a) => { const d = open(file); try { return /^\s*SELECT/i.test(text) ? d.prepare(text).all(...a) : d.prepare(text).run(...a) } finally { d.close() } }
// The clean-up that comes in between makes laps short too (src/domains/laps/shorten.ts), which is the same lap written otherwise.
db(`INSERT INTO upkeep (k, v, at) VALUES ('short', json_object('from', 0, 'seen', unixepoch() * 1000), 0) ON CONFLICT (k) DO UPDATE SET v = excluded.v`)
const { filmClockIn, stepsIn, traceIn } = await import('../src/short.ts'), long = (t, r) => (t === 'lap_data' ? { ...r, short: 0, trace: JSON.stringify(traceIn(r.trace)), clip_t: r.clip_t && JSON.stringify(filmClockIn(r.clip_t)) } : t === 'lap_clocks' ? { ...r, steps: JSON.stringify(stepsIn(r.steps)) } : r)

// ---- what the tables have, without what no driver would miss: counts of the server's own, and what the search and the looks of late are made of, which the clean-up makes anew out of the rest;
// nor the leaderboards it still has to look at (0078), and the puzzle of a day, which the first after midnight brings
const ASIDE = new Set(['limits', 'health', 'upkeep', 'sessions', 'codes', 'outbox', 'corner_scores', 'finds', 'parts', 'unfolded', 'lately_from', 'lines_due', 'puzzles', 'd1_migrations', '_cf_KV', '_cf_METADATA', 'sqlite_sequence']), all = tables(file).filter((t) => !ASIDE.has(t) && !t.startsWith('sqlite_') && !t.startsWith('_cf'))
function rows() {
  const d = open(file, true), out = new Map()
  // A file that belongs to nothing is on its way out (cron.ts); one that something has must be there. A board without a lap is no board.
  try { for (const t of all) for (const r of d.prepare(`SELECT * FROM "${t}"${t === 'blobs' ? ' WHERE used_by IS NOT NULL' : t === 'boards' ? ' WHERE laps > 0' : ''}`).all()) { const k = `${t} ${JSON.stringify(long(t, r))}`; out.set(k, (out.get(k) ?? 0) + 1) } } finally { d.close() }
  return out
}
/** What is drawn by chance when something changes (0086) says nothing. When a file began to be somebody's says nothing: it is asked only of those that are nobody's. That a challenge's start was told is the clean-up's own mark. A report made again says since when it waits (0093). */
const plain = (s) => s.replace(/"(ties_turn|own_turn|turn)":\d+/g, '"$1":<chance>').replace(/^(challenges .*"told":)\d/, '$1<told>').replace(/^(blobs .*"at":)\d+/, '$1<at>').replace(/^(reports .*"since":)(null|\d+)/, '$1<the first time>').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<id>').replace(/k-[a-z0-9]+-key/g, '<key>').replace(/#\d+/g, '<n>').replace(/\b1[789]\d{11}(\.\d+|\d\d)?\b/g, '<at>').replace(/\b20\d\d-\d\d-\d\d\b/g, '<date>').replace(/"(rowid|id)":\d+/g, '"$1":<n>').replace(/[0-9a-f]{32,64}/g, '<hash>').replace(/cut_z[a-z0-9]+/g, '<z>').replace(/"avatar_seed":\d+/g, '"avatar_seed":<n>')
/** Rows more, and rows less, as sorted text. */
const between = (was, is) => [...[...is].flatMap(([k, m]) => Array(Math.max(0, m - (was.get(k) ?? 0))).fill(`+ ${plain(k)}`)), ...[...was].flatMap(([k, m]) => Array(Math.max(0, m - (is.get(k) ?? 0))).fill(`- ${plain(k)}`))].sort()

// ---- the acts
let turn = 0
const M = 'community/messages/', A = 'community/analyses/', R = 'community/reviews/', S = 'community/stories/', D = 'community/days/', U = 'community/duels/', C = 'community/collections/', P = 'community/places/', key = () => `k-${(++turn).toString(36)}x${Date.now().toString(36)}-key`
const given = await sampleDrive()
delete given.trace.openMs
const T = given.lapTimeS, film = mp4({ s: T + 0.5, also: 'soun' }), less = mp4({ w: 320, h: 180, s: T + 0.5 }), sound = webm()
const look = { view: 'wipe', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'tl', big: 0 }, zoom: { k: 1, x: 0.5, y: 0.5 } }, talk = { v: 1, ms: 4000, first: { f: 0, playing: true, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }, events: [], words: 'Here.', sound: 'audio/webm' }
const draft = (x, more = {}) => ({ key: key(), track: { id: x.track }, lapTimeS: T, trace: given.trace, telemetry: { ...given.trace, g: { across: given.trace.t.map(() => 0.5), along: given.trace.t.map(() => 0), source: 'accl' } }, vehicleClass: 'Senior', conditions: 'Dry', caption: 'Out', visibility: 'public', ...more })
const ready = async (a) => ({ state: 'ready', video: await a.put(film), bytes: film.length, width: 640, height: 360, durationS: T + 0.5, fps: 30, t: given.trace.t, small: { video: await a.put(less), bytes: less.length, width: 320, height: 180 } })
const posted = async (x) => x.a.ask(`${A}postAnalysis`, { key: key(), a: x.one, b: x.two, title: 'Two', text: '', notes: [], visibility: 'public', talk, sound: await x.a.put(sound) })
/** Somebody else, new each time: a group is of three. */
const another = async () => { const h = `cutz${(++turn).toString(36)}${Date.now().toString(36).slice(-6)}`; await as(h); return h }
const asks = (x, by = x.a, lap = x.one, to = x.hb) => by.ask(`${R}askReview`, { key: key(), postId: lap, ask: 'Where?', to: { handles: [to] } })
const midnight = () => new Date().setUTCHours(0, 0, 0, 0)
/** `make`: what is there before, and what the page asks with: the same twice, its files sent again (`args` is called for each). */
/** A club of theirs with the other in it, and one of the other's with them in it. */
const tomorrow = () => new Date(Date.now() + 864e5).toISOString().slice(0, 10), toldIn = async (x) => { const [c, his] = [await x.a.ask('social/makeClub', { name: `Cut #${++turn}`, homeTrackId: null }), await x.b.ask('social/makeClub', { name: `Cut #${++turn}`, homeTrackId: null })]; await x.b.ask('social/joinClub', c.id); await x.a.ask('social/joinClub', his.id); return { id: c.id, his: his.id } }
const ACTS = {
  'post a lap': { make: (x) => { const d = draft(x); return () => ['social/share', d] } },
  'post a lap on a new track': { make: (x) => { const d = draft(x, { track: { name: `Cut ${key()} #${++turn}` } }); return () => ['social/share', d] } },
  'its first film and picture': { make: (x) => async () => ['social/setMedia', x.one, await ready(x.a)] },
  'its film changed': { make: async (x) => { await x.a.ask('social/setMedia', x.one, await ready(x.a)); return async () => ['social/setMedia', x.one, await ready(x.a)] } },
  'a picture in place of a film': { make: async (x) => { await x.a.ask('social/setMedia', x.one, await ready(x.a)); return async () => ['social/setMedia', x.one, { state: 'still', poster: await x.a.put(jpeg(640, 360, true)) }] } },
  'edit a lap': { make: (x) => () => ['social/editPost', x.one, { caption: `Now @${x.hb}`, vehicleClass: 'Junior', setup: { weightKg: 160 } }] },
  'hide a lap': { make: (x) => () => ['social/setVisibility', x.one, 'private'] },
  'delete a lap': { make: async (x) => { await x.a.ask('social/setMedia', x.one, await ready(x.a)); await posted(x); return () => ['social/remove', x.one] }, again: 'not-found' },
  'delete all I shared': { make: async (x) => { await posted(x); return () => ['social/removeAll'] } },
  'like a lap': { make: (x) => () => ['social/like', x.two, true] },
  'save a lap': { make: (x) => () => ['social/save', x.two, true] },
  'comment': { make: (x) => { const k = key(); return () => ['social/comment', x.two, `Well @${x.hb}`, 20, k] } },
  'comment in a place': { make: (x) => { const k = key(); return () => [`${P}commentAt`, x.two, 'Here', { atM: 20, toM: 40 }, k] } },
  'change a comment': { make: async (x) => { const c = await x.a.ask('social/comment', x.two, 'One'); return () => ['social/editComment', c.id, 'Two'] } },
  'delete a comment': { make: async (x) => { const c = await x.a.ask('social/comment', x.two, 'One'); return () => ['social/deleteComment', c.id] }, again: 'not-found' },
  'bring a comment back': { make: async (x) => { const c = await x.a.ask('social/comment', x.two, 'One'); await x.a.ask('social/deleteComment', c.id); return () => ['social/restoreComment', c.id] } },
  'like a comment': { make: async (x) => { const c = await x.b.ask('social/comment', x.two, 'One'); return () => ['social/likeComment', c.id, true] } },
  'react at a place': { make: (x) => () => [`${P}reactAt`, x.two, 20, 'fire'] },
  'post a comparison with a voice': { make: (x) => { const k = key(); return async () => [`${A}postAnalysis`, { key: k, a: x.one, b: x.two, title: 'Two', text: '', notes: [], visibility: 'public', talk, sound: await x.a.put(sound) }] } },
  'change a comparison': { make: async (x) => { const p = await posted(x); return () => [`${A}editAnalysis`, p.id, { title: 'Three', talk: null }] } },
  'delete a comparison': { make: async (x) => { const p = await posted(x); return () => [`${A}removeAnalysis`, p.id] }, again: 'not-found' },
  'like a comparison': { make: async (x) => { const p = await posted(x); return () => [`${A}likeAnalysis`, p.id, true] } },
  'comment on a comparison': { make: async (x) => { const p = await posted(x), k = key(); return () => [`${A}commentAnalysis`, p.id, 'Yes', 20, k] } },
  'ask for a review': { make: (x) => { const k = key(); return () => [`${R}askReview`, { key: k, postId: x.one, ask: 'Where?', to: { handles: [x.hb] } }] } },
  'send a review with a voice': { make: async (x) => { const r = await asks(x, x.b, x.two, x.ha), k = key(); return async () => [`${R}sendReview`, r.id, { key: k, notes: [{ atM: 20, kind: 'try', text: 'Later' }], first: 1, summary: '', spoken: { a: x.one, b: x.two, talk }, sound: await x.a.put(sound) }] } },
  'delete a review': { make: async (x) => { const r = await asks(x, x.b, x.two, x.ha), v = await x.a.ask(`${R}sendReview`, r.id, { notes: [{ atM: 20, kind: 'try', text: 'Later' }], first: 1, summary: '' }); return () => ['more/undo/removeReview', v.id] }, again: 'not-found' },
  'bring a review back': { make: async (x) => { const r = await asks(x, x.b, x.two, x.ha), v = await x.a.ask(`${R}sendReview`, r.id, { notes: [{ atM: 20, kind: 'try', text: 'Later' }], first: 1, summary: '' }); await x.a.ask('more/undo/removeReview', v.id); return () => ['more/undo/restoreReview', v.id] } },
  'put a review right': { make: async (x) => { const r = await asks(x, x.b, x.two, x.ha), v = await x.a.ask(`${R}sendReview`, r.id, { notes: [{ atM: 20, kind: 'try', text: 'Later' }], first: 1, summary: '' }); return () => [`${R}changeReview`, v.id, { notes: [{ atM: 20, kind: 'try', text: 'Earlier' }], first: 1, summary: '' }] } },
  'review a lap unasked': { make: (x) => { const k = key(); return () => [`${R}reviewLap`, x.two, { key: k, notes: [{ atM: 20, kind: 'try', text: 'Later' }], first: 1, summary: '' }] } },
  'close a request': { make: async (x) => { const r = await asks(x); return () => [`${R}closeReview`, r.id] } },
  'post a story': { make: (x) => { const k = key(); return () => [`${S}addStory`, { key: k, attach: { kind: 'lap', postId: x.one }, words: 'Look' }] } },
  'delete a story': { make: async (x) => { const s = await x.a.ask(`${S}addStory`, { attach: { kind: 'lap', postId: x.one } }); return () => [`${S}removeStory`, s.id] } },
  'a new highlight': { make: async (x) => { const s = await x.a.ask(`${S}addStory`, { attach: { kind: 'lap', postId: x.one } }), k = key(); return () => [`${S}putHighlight`, { key: k, title: 'Best', storyIds: [s.id] }] } },
  'look at a story': { make: async (x) => { const s = await x.b.ask(`${S}addStory`, { attach: { kind: 'lap', postId: x.two } }); return () => [`${S}seenStory`, s.id] } },
  'begin a conversation': { make: (x) => () => [`${M}startThread`, [x.hb]] },
  'a message with two laps and a voice': { make: async (x) => { const t = await x.a.ask(`${M}startThread`, [x.hb]), k = key(); return async () => [`${M}send`, t.id, { key: k, text: 'See', attach: { kind: 'compare', a: x.one, b: x.two }, talk, sound: await x.a.put(sound) }] } },
  'take a message back': { make: async (x) => { const t = await x.a.ask(`${M}startThread`, [x.hb]), m = await x.a.ask(`${M}send`, t.id, { text: 'One' }); return () => ['more/undo/unsend', m.id] } },
  'bring a message back': { make: async (x) => { const t = await x.a.ask(`${M}startThread`, [x.hb]), m = await x.a.ask(`${M}send`, t.id, { text: 'One' }); await x.a.ask('more/undo/unsend', m.id); return () => ['more/undo/resend', m.id] } },
  'name a group': { make: async (x) => { const t = await x.a.ask(`${M}startThread`, [x.hb, await another()]); return () => [`${M}nameThread`, t.id, 'Thursday'] } },
  'add to a group': { make: async (x) => { const t = await x.a.ask(`${M}startThread`, [x.hb, await another()]), one = await another(); return () => [`${M}addToThread`, t.id, [one]] } },
  'leave a conversation': { make: async (x) => { const t = await x.a.ask(`${M}startThread`, [x.hb]); await x.a.ask(`${M}send`, t.id, { text: 'One' }); return () => [`${M}leaveThread`, t.id] } },
  'ask for a duel': { make: async (x) => { const k = key(); return () => [`${U}askDuel`, { key: k, handle: x.hb, trackId: x.track, vehicleClass: 'Senior', format: 'best', days: 7 }] } },
  'accept a duel': { make: async (x) => { const d = await x.b.ask(`${U}askDuel`, { handle: x.ha, trackId: x.track, vehicleClass: 'Senior', format: 'best', days: 7 }); return () => [`${U}answerDuel`, d.id, true] } },
  'say something in a duel': { make: async (x) => { const d = await x.b.ask(`${U}askDuel`, { handle: x.ha, trackId: x.track, vehicleClass: 'Senior', format: 'best', days: 7 }), k = key(); return () => [`${U}sayInDuel`, d.id, 'Come on', k] } },
  'take a duel back': { make: async (x) => { const d = await x.a.ask(`${U}askDuel`, { handle: x.hb, trackId: x.track, vehicleClass: 'Senior', format: 'best', days: 7 }); return () => [`${U}dropDuel`, d.id] }, again: 'not-found' },
  'make a day': { make: (x) => { const from = midnight(), date = new Date(from).toISOString().slice(0, 10); return () => [`${D}makeDay`, { trackId: x.track, from, to: from + 864e5, date }] } },
  'say something on a day': { make: async (x) => { const from = midnight(), d = await x.a.ask(`${D}makeDay`, { trackId: x.track, from, to: from + 864e5, date: new Date(from).toISOString().slice(0, 10) }), k = key(); return () => [`${D}sayInDay`, d.id, 'Rain', k] } },
  'leave a day': { make: async (x) => { const from = midnight(), d = await x.a.ask(`${D}makeDay`, { trackId: x.track, from, to: from + 864e5, date: new Date(from).toISOString().slice(0, 10) }); await x.a.ask(`${D}sayInDay`, d.id, 'Rain'); return () => [`${D}joinDay`, d.id, false] } },
  'a new list of laps': { make: () => { const k = key(); return () => [`${C}putCollection`, { key: k, title: 'Best', about: '', visibility: 'public' }] } },
  'put a lap in a list': { make: async (x) => { const l = await x.a.ask(`${C}putCollection`, { title: 'Best', about: '', visibility: 'public' }); return () => [`${C}collect`, l.id, x.two, true] } },
  'make a club': { make: () => { const k = key(), name = `Cut #${++turn}`; return () => ['social/makeClub', { key: k, name, homeTrackId: null }] } },
  'plan a club day': { make: async (x) => { const c = await x.a.ask('social/makeClub', { name: `Cut #${++turn}`, homeTrackId: null }), at = new Date(Date.now() + 864e5).toISOString().slice(0, 10), k = key(); return () => ['more/clubs/planDay', c.id, { day: `${x.track}~Senior~Dry~${at}~${at}`, title: 'Practice' }, k] } },
  'a note of a club': { make: async (x) => { const c = await x.a.ask('social/makeClub', { name: `Cut #${++turn}`, homeTrackId: null }), k = key(); return () => ['more/clubs/pinNote', c.id, { track: x.track, vehicleClass: 'Senior', corner: 2, text: 'Late' }, k] } },
  'write down a race day': { make: async (x) => { const c = await toldIn(x), id = `rc-cut-${key()}`.toLowerCase(), day = { k: 'day', title: 'Race', on: tomorrow(), heats: 3 }, time = { k: 'time', driver: '7', heat: 1, ms: 43512 }; return () => ['more/races/put', c.id, id, [day, { k: 'driver', id: '7', kart: '7', name: 'Ada' }, { k: 'driver', id: '8', kart: '8', name: 'Bo' }, time, { ...time, k: 'strike', why: 'Cut the track' }, { ...time, ms: 44000 }, { k: 'heat', heat: 2, is: 'Wet' }, { k: 'final', on: true }]] } },
  'tell everybody in a club': { make: async (x) => { const c = await toldIn(x), k = key(); return () => ['more/clubs/tell', c.id, { text: 'Practice', on: tomorrow() }, k] } },
  'answer in a club': { make: async (x) => { const c = await toldIn(x), p = await x.b.ask('more/clubs/tell', c.his, { text: 'Practice', on: tomorrow() }); return () => ['more/clubs/answer', p.id, { yes: true, text: 'With a van' }] } },
  'change what a club was told': { make: async (x) => { const c = await toldIn(x), p = await x.a.ask('more/clubs/tell', c.id, { text: 'Practice', on: tomorrow() }); await x.b.ask('more/clubs/answer', p.id, { yes: true }); return () => ['more/clubs/change', p.id, { text: 'Practice, later', at: '11:00' }] } },
  'take back what a club was told': { make: async (x) => { const c = await toldIn(x), p = await x.a.ask('more/clubs/tell', c.id, { text: 'Practice' }); await x.b.ask('more/clubs/answer', p.id, { text: 'Good' }); return () => ['more/clubs/dropPost', p.id] } },
  'make a challenge': { make: (x) => { const k = key(), startsAt = Date.now(); return () => ['social/makeChallenge', { key: k, title: 'Cut', trackId: x.track, vehicleClass: 'Senior', conditions: null, startsAt, endsAt: startsAt + 864e5 }] } },
  'set a goal': { make: (x) => () => ['social/setGoal', { trackId: x.track, vehicleClass: 'Senior', timeS: T - 1 }] },
  'follow somebody': { make: async (x) => { await x.a.ask('social/follow', x.hb, false); return () => ['social/follow', x.hb, true] } },
  'ring the bell for somebody': { make: async (x) => { await x.a.ask('social/follow', x.hb, true); await x.a.ask('more/ties/bell', x.hb, false); return () => ['more/ties/bell', x.hb, true] }, after: (x) => x.a.ask('more/ties/bell', x.hb, false) },
  'follow somebody no more, with their bell': { make: async (x) => { await x.a.ask('social/follow', x.hb, true); await x.a.ask('more/ties/bell', x.hb, true); return () => ['social/follow', x.hb, false] } },
  'block somebody': { make: async (x) => { await x.a.ask('social/comment', x.two, 'One'); return () => ['social/block', x.hb, true] }, after: (x) => x.a.ask('social/block', x.hb, false) },
  'report somebody': { make: async (x) => { await x.a.ask('social/unreport', 'lap', x.two).catch(() => {}); return () => ['social/report', 'lap', x.two, 'Spam'] } },
  'change the profile': { make: (x) => () => ['social/updateMe', { name: 'Other', handle: x.ha, bio: 'Hello' }] },
  'keep records on every device': { make: () => { const id = key(), at = Date.now(); return () => ['more/kept/put', [{ c: 'cut-notes', id, v: { id, text: 'One' }, at }]] } },
  'a lap out of a file': { make: async (x) => { await x.a.ask('social/setMedia', x.one, await ready(x.a)); const { lap } = await x.a.ask('social/exportPost', x.one); return async () => ['social/importPost', lap, { clip: await x.b.put(film) }] }, by: 'b' },
  'close the account': { make: async (x) => { const h = `cut_z${(++turn).toString(36)}`, z = await as(h), l = await z.ask('social/share', draft(x, { track: { id: x.track } })); await z.ask('social/comment', x.two, 'One'); await z.ask('social/like', x.two, true); x.z = z; void l; return () => ['more/account/close', h, true] }, by: 'z', again: 'signed-out' },
}

async function pair(k) {
  const run = `${k.toString(36)}${Date.now().toString(36).slice(-5)}`, ha = `cuta${run}`, hb = `cutb${run}`, [a, b] = await Promise.all([as(ha), as(hb)])
  const lap = await b.ask('social/share', draft({}, { track: { name: `Cuts ${run}` } }))
  await a.ask('social/follow', hb, true); await b.ask('social/follow', ha, true)
  for (const w of [a, b]) w.id = (await w.ask('social/me')).id
  const ids = [a.id, b.id], people = db('SELECT * FROM users WHERE id IN (?, ?)', ...ids), ties = db('SELECT * FROM ties WHERE by_id IN (?, ?) OR to_id IN (?, ?)', ...ids, ...ids), news = db('SELECT * FROM news WHERE user_id IN (?, ?)', ...ids)
  /** Who they are and whom they follow, as it was: a block, or another name, would be there already the next time. */
  const reset = () => {
    db('DELETE FROM ties WHERE by_id IN (?, ?) OR to_id IN (?, ?)', ...ids, ...ids)
    for (const [t, all] of [['ties', ties], ['news', news]]) for (const r of all) db(`INSERT INTO ${t} (${Object.keys(r)}) VALUES (${Object.keys(r).map(() => '?')})`, ...Object.values(r))
    for (const { id, ...r } of people) db(`UPDATE users SET ${Object.keys(r).map((c) => `${c} = ?`)} WHERE id = ?`, ...Object.values(r), id)
  }
  return { reset, a, b, ha, hb, track: lap.track.id, base: lap.id }
}
const send = async (who, [path, ...args], more = {}) => { const r = await who.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...more }, body: JSON.stringify(Object.fromEntries(args.flatMap((v, i) => (v === undefined ? [] : [[i, v]])))) }); return { steps: Number(r.headers.get('x-steps') ?? 0), ...(await r.json()) } }
// The sample is put in without its record book, which the first clean-up writes; that is no act's.
await cron()
let k = 0
for (const [i, [name, act]] of Object.entries(ACTS).entries()) {
  if (i % of !== mine - 1 || (names.length && !names.some((x) => name.includes(x)))) continue
  db('DELETE FROM limits')
  const x = await pair(++k)
  /** All from the beginning, then the act, and what it left. `go` asks it. */
  const once = async (go) => {
    await unbroken(864e5, 15)   // a day is made of a lap that was driven on it
    db('DELETE FROM limits')
    x.one = (await x.a.ask('social/share', draft(x))).id; x.two = (await x.b.ask('social/share', draft(x))).id
    const args = await act.make(x), who = x[act.by ?? 'a'], was = rows(), answer = await go(who, args), left = between(was, rows())
    await act.after?.(x)
    // The next one begins as this one did.
    for (const w of [x.a, x.b]) for (const l of db('SELECT id FROM laps WHERE author_id = ? AND id <> ?', w.id, x.base)) await w.raw('social/remove', l.id)
    for (const t of ['threads', 'duels', 'days', 'clubs', 'challenges', 'collections', 'goals', 'stories', 'highlights', 'reports', 'news', 'rung', 'marks', 'kept']) db(`DELETE FROM ${t}`)
    x.reset()
    return { answer, left }
  }
  try {
  const whole = await once(async (who, args) => send(who, await args(), { 'x-cut': '0', 'x-how': 'dead' })), steps = whole.answer.steps
  if (whole.answer.error) { say(false, `${name}: ${whole.answer.error.code}: ${whole.answer.error.message}`); continue }
  const twice = await once(async (who, args) => { await send(who, await args()); return send(who, await args()) }), good = (r) => !r.error || r.error.code === act.again
  const held = (what, r) => { const same = JSON.stringify(r.left) === JSON.stringify(whole.left); say(good(r.answer) && same, `${name}: ${what}${r.answer.error ? `: ${r.answer.error.code}: ${r.answer.error.message}` : ''}`); if (!same) { const [p, q] = [whole.left, r.left].map((l) => [...l]); for (const l of [...q]) { const i = p.indexOf(l); if (i >= 0) { p.splice(i, 1); q.splice(q.indexOf(l), 1) } } for (const l of p.slice(0, 6)) console.log(`       missing ${l.slice(0, 260)}`); for (const l of q.slice(0, 6)) console.log(`       more    ${l.slice(0, 260)}`) } }
  held('the answer is lost, and it is asked again', twice)
  for (let i = 1; i <= steps; i++) {
    for (const how of ['dead', 'fails']) held(`${how} after write ${i} of ${steps}, then again`, await once(async (who, args) => { const r = await send(who, await args(), { 'x-cut': String(i), 'x-how': how }); return how === 'fails' && !r.error ? r : send(who, await args()) }))
    held(`the same comes before write ${i} of ${steps}`, await once(async (who, args) => { const r = await send(who, await args(), { 'x-cut': String(i), 'x-how': 'same' }); return r.error ? send(who, await args()) : r }))
    held(`the clean-up runs before write ${i} of ${steps}`, await once(async (who, args) => { const r = await send(who, await args(), { 'x-cut': String(i), 'x-how': 'cron' }); return r.error ? send(who, await args()) : r }))
  }
  console.log(`${name}: ${steps} writes`)
  } catch (e) { say(false, `${name}: ${e.message}`) }
}

// ---- a message brought back as its five minutes end
if (mine === of && (!names.length || names.includes('end'))) {
  db('DELETE FROM limits')
  const x = await pair(++k), t = await x.a.ask(`${M}startThread`, [x.hb]), one = (await x.a.ask('social/share', draft(x))).id, two = (await x.b.ask('social/share', draft(x))).id
  const m = await x.a.ask(`${M}send`, t.id, { text: 'Words', attach: { kind: 'compare', a: one, b: two }, talk, sound: await x.a.put(sound) })
  await x.b.ask(`${M}reactToMessage`, m.id, 'fire')
  await x.a.ask('more/undo/unsend', m.id)
  db('UPDATE messages SET gone_at = ? WHERE id = ?', Date.now() - 3e5 + 1500, m.id)
  const r = await send(x.a, ['more/undo/resend', m.id], { 'x-cut': '0', 'x-how': 'end', 'x-wait': '2000' }), is = (await x.b.ask(`${M}messages`, t.id)).items[0]
  await cron(); await cron()
  say(!r.error && is.text === 'Words' && !!is.talk && !is.deleted && is.reacted?.counts.fire === 1, `a message brought back as its five minutes end has its words (${JSON.stringify({ error: r.error?.code, text: is.text, talk: !!is.talk, reacted: is.reacted?.counts })})`)
  say((await x.b.go(`/media/talk/message/${m.id}`)).status === 200, 'and its voice')
}
await server.end()
rmSync(dir, { recursive: true, force: true })
console.log(`${n} tried, ${bad} not as it should be`)
process.exit(bad ? 1 : 0)
