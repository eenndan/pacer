// A year on: `node scripts/year.mjs --state <folder> [--laps 1000000]` adds a year of use to a store of `many.mjs --city`, in the file itself while no server is on it (SRV-99, docs/research/many-drivers.md,
// "A year on"). Some four minutes and 5 GB with a million laps; everything else goes by the laps. What is tidied while a server runs (stories, what is told after 180 days, sessions) is left as tidied, so what
// is there is what a year leaves. `--sizes` instead: what each table holds and takes.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { databaseAt, open, servedBy } from './state.mjs'

const args = process.argv.slice(2), of = (a, d) => (args.includes(a) ? args[args.indexOf(a) + 1] : d), state = of('--state'), file = state && databaseAt(state)
if (!file) { console.error('node scripts/year.mjs --state <folder of many.mjs --city> [--laps 1000000 | --sizes]'); process.exit(1) }
const db = open(file)
if (args.includes('--sizes')) {
  const took = new Map(db.prepare("SELECT m.tbl_name AS t, SUM(s.pgsize) AS b, SUM(CASE WHEN m.type = 'index' THEN s.pgsize ELSE 0 END) AS i FROM dbstat s JOIN sqlite_master m ON m.name = s.name WHERE s.aggregate = 1 GROUP BY 1").all().map((r) => [r.t, r]))
  const all = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'").all().map(({ name: t }) => ({ t, n: db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get().n, ...took.get(t) })).sort((a, b) => b.b - a.b)
  for (const r of all) if (r.n) console.log(`${r.t.padEnd(20)}${String(r.n).padStart(10)} rows ${(r.b / 1e6).toFixed(1).padStart(9)} MB, of it indexes ${(r.i / 1e6).toFixed(1).padStart(8)}  ${Math.round(r.b / r.n)} bytes a row`)
  console.log(`${(all.reduce((n, r) => n + r.b, 0) / 1e6).toFixed(0)} MB`)
  process.exit()
}
if (servedBy(state)) { console.error(`A server is running on ${state}. Stop it first.`); process.exit(1) }
const laps = +of('--laps', 1e6), now = Date.now(), YEAR = 365 * 864e5, people = db.prepare("SELECT COUNT(*) AS n FROM users WHERE id LIKE 'many-%'").get().n, tracks = db.prepare("SELECT COUNT(*) AS n FROM tracks WHERE id LIKE 'many-%'").get().n, S = laps / 1e6
const had = db.prepare("SELECT COUNT(*) AS n FROM lap_data WHERE short = 1 AND lap_id LIKE 'many-%'").get().n
if (!people || had < 1000) { console.error('That is no store of many.mjs --city whose laps were made short (the clean-up, a week on; or src/short.ts by hand).'); process.exit(1) }
// As in many.mjs: made of the row's own number, the same every time, but further on: else each lap would have its driver, track and class of there. A few are known to very many.
const wide = (k, n = 'n') => `(((${n} + 777777) * ${7919 + k * 104} + ${k * 31337}) * 48271 % 2147483647)`, h = (k, n = 'n') => `(${wide(k, n)} % 10000)`, low = (k, m, n = 'n') => `(${h(k, n)} * ${h(k + 1, n)} * ${h(k + 60, n)} / 10000 * ${m} / 100000000)`
const rows = (n) => `WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r WHERE n < ${Math.max(1, Math.round(n * S))})`, user = (k, n) => `'many-' || (${wide(k, n)} % ${people} + 1)`, known = (k, n) => `'many-' || (${low(k, people, n)} + 1)`, lap = (k, n) => `'year-' || (${wide(k, n)} % ${laps} + 1)`
/** Evenly over the year: a lap's number says when it came, and what belongs to it came soon after. */
const when = (n = 'n') => `(${now - YEAR} + CAST(${n} * ${YEAR / laps} AS INTEGER))`, half = 180 * 864e5, whenLap = (id) => when(`CAST(SUBSTR(${id}, 6) AS INTEGER)`)
const STEPS = {
  'laps and their lines': `${rows(1e6)} INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors, media_state, tele_key, open_at, demo)
      SELECT 'year-' || r.n, 'many-' || (${low(3, people, 'r.n')} + 1), 'many-' || (${low(5, tracks, 'r.n')} + 1), ROUND(40 + (r.n * 7919 % 10007) / 700.0 + 5, 3), ${when('r.n')}, json_extract('["Rental","Rental","Junior","Senior","Shifter","Car","Other"]', '$[' || (${h(8, 'r.n')} % 7) || ']'),
        CASE WHEN ${h(9, 'r.n')} < 7500 THEN 'Dry' WHEN ${h(9, 'r.n')} < 9000 THEN 'Damp' ELSE 'Wet' END, CASE WHEN ${h(10, 'r.n')} < 8500 THEN 'public' WHEN ${h(10, 'r.n')} < 9500 THEN 'followers' ELSE 'private' END, m.sectors, CASE WHEN ${h(11, 'r.n')} < 2000 THEN 'ready' END, 'laps/year-' || r.n || '/telemetry.json', ${when('r.n')}, 0
      FROM r JOIN laps m ON m.id = 'many-' || (r.n % 5000 + 1);
    INSERT INTO lap_data (lap_id, trace, clip_t, short) SELECT l.id, d.trace, d.clip_t, 1 FROM laps l JOIN lap_data d ON d.lap_id = 'many-' || (CAST(SUBSTR(l.id, 6) AS INTEGER) % 5000 + 1) WHERE l.id LIKE 'year-%';
    INSERT INTO lap_clocks (lap_id, steps) SELECT l.id, k.steps FROM laps l JOIN lap_clocks k ON k.lap_id = 'many-' || (CAST(SUBSTR(l.id, 6) AS INTEGER) % 5000 + 1) WHERE l.id LIKE 'year-%'`,
  'keys of what was sent': `${rows(1e6)} INSERT OR IGNORE INTO lap_keys (user_id, key, lap_id) SELECT author_id, 'share-' || substr(hex(randomblob(16)), 1, 32), id FROM laps WHERE id LIKE 'year-%'`,
  'files': `INSERT INTO blobs (key, user_id, size, type, at, used_by) SELECT tele_key, author_id, 30000, 'application/json', created_at, 'lap:' || id FROM laps WHERE id LIKE 'year-%';
    INSERT INTO blobs (key, user_id, size, type, at, used_by) SELECT author_id || '/' || lower(hex(randomblob(16))), author_id, CASE x.value WHEN 'clip' THEN 9000000 WHEN 'small' THEN 2000000 ELSE 60000 END, CASE x.value WHEN 'poster' THEN 'image/jpeg' ELSE 'video/mp4' END, created_at, 'lap:' || laps.id FROM laps CROSS JOIN json_each('["clip","small","poster"]') x WHERE laps.id LIKE 'year-%' AND media_state = 'ready'`,
  'likes and saves': `${rows(3e6)} INSERT OR IGNORE INTO marks (what, of_id, by_id, at) SELECT CASE WHEN n % 6 THEN 'lap-like' ELSE 'lap-save' END, ${lap(15)}, ${known(17)}, 0 FROM r; UPDATE marks SET at = ${whenLap('of_id')} + 36e5 WHERE of_id LIKE 'year-%';
    UPDATE laps SET likes = (SELECT COUNT(*) FROM marks WHERE what = 'lap-like' AND of_id = laps.id), saves = (SELECT COUNT(*) FROM marks WHERE what = 'lap-save' AND of_id = laps.id) WHERE id LIKE 'year-%'`,
  'comments': `${rows(6e5)} INSERT INTO comments (id, lap_id, author_id, text, created_at) SELECT 'year-' || n, id, ${known(20)}, 'Said later on, some forty letters of it ' || n, ${whenLap('id')} + 72e5 FROM (SELECT n, ${lap(18)} AS id FROM r);
    UPDATE laps SET comments = (SELECT COUNT(*) FROM comments WHERE lap_id = laps.id) WHERE id LIKE 'year-%' AND EXISTS (SELECT 1 FROM comments WHERE lap_id = laps.id)`,
  'reactions': `${rows(3e5)} INSERT OR IGNORE INTO reactions (of_id, by_id, what, at_m, at) SELECT 'place:' || ${lap(48)} || ':' || (n % 9), ${user(50)}, 'fire', n % 900, ${when(`(n * ${laps / Math.max(1, 3e5 * S)})`)} FROM r`,
  'news of half a year': `INSERT OR IGNORE INTO news (user_id, kind, who_id, at, key, data) SELECT l.author_id, 'like', m.by_id, m.at, 'like:' || l.id || ':' || m.by_id, json_object('lap', l.id) FROM marks m JOIN laps l ON l.id = m.of_id WHERE m.what = 'lap-like' AND m.of_id LIKE 'year-%' AND m.at > ${now - half} AND m.by_id <> l.author_id;
    INSERT OR IGNORE INTO news (user_id, kind, who_id, at, key, data) SELECT l.author_id, 'comment', m.author_id, m.created_at, 'comment:' || m.id, json_object('lap', l.id, 'comment', m.id) FROM comments m JOIN laps l ON l.id = m.lap_id WHERE m.id LIKE 'year-%' AND m.created_at > ${now - half} AND m.author_id <> l.author_id;
    INSERT OR IGNORE INTO news (user_id, kind, who_id, at, key, data) SELECT ${user(71, 'CAST(SUBSTR(id, 6) AS INTEGER)')}, 'beaten', author_id, created_at, 'beaten:' || id, json_object('lap', 'many-' || (rowid % 200000 + 1), 'by', id) FROM laps WHERE id LIKE 'year-%' AND created_at > ${now - half} AND rowid % 3 = 0`,
  'messages': `${rows(60000)} INSERT OR IGNORE INTO threads (id, by_id, pair, made_at, last_at) SELECT 'year-' || n, MIN(a, b), MIN(a, b) || '|' || MAX(a, b), ${now - YEAR}, ${now} - n * 300000 FROM (SELECT n, ${user(34)} AS a, ${user(35)} AS b FROM r) WHERE a <> b;
    INSERT OR IGNORE INTO thread_people (thread_id, user_id, seen_at) SELECT id, substr(pair, 1, instr(pair, '|') - 1), last_at FROM threads WHERE id LIKE 'year-%' UNION ALL SELECT id, substr(pair, instr(pair, '|') + 1), last_at FROM threads WHERE id LIKE 'year-%';
    ${rows(2e6)} INSERT INTO messages (id, thread_id, by_id, at, text) SELECT 'year-' || n, t.id, substr(pair, 1, instr(pair, '|') - 1), t.last_at - (n / ${Math.round(60000 * S)}) * 4000000, 'A message as people write them, some sixty letters or so ' || n FROM r JOIN threads t ON t.id = 'year-' || (n % ${Math.round(60000 * S)} + 1)`,
  'stories kept in highlights': `${rows(40000)} INSERT INTO stories (id, by_id, at, until, body) SELECT 'year-' || n, 'many-' || (n % 5000 + 1), at, at + 864e5, json_object('attach', json_object('kind', 'lap', 'postId', 'year-' || n), 'words', 'Look') FROM (SELECT n, ${now} - n * ${Math.round(YEAR / 40000 / S)} AS at FROM r);
    INSERT OR IGNORE INTO highlights (id, by_id, title, stories, at) SELECT 'year-' || by_id, by_id, 'The year', json_group_array(id), MIN(at) FROM stories WHERE id LIKE 'year-%' AND until < ${now} GROUP BY by_id;
    ${rows(4e5)} INSERT OR IGNORE INTO story_seen (story_id, user_id, at) SELECT 'year-' || (n % ${Math.round(40000 * S)} + 1), ${user(37)}, ${now} - n FROM r`,
  'days': `${rows(20000)} INSERT INTO days (id, track_id, on_date, from_at, to_at, made_by, made_at) SELECT 'year-' || n, 'many-' || (n % ${tracks} + 1), date((${when('n')}) / 1000, 'unixepoch'), at, at + 288e5, ${user(61)}, at - 6e8 FROM (SELECT n, ${now - YEAR} + n * ${Math.round(YEAR / 20000 / S)} AS at FROM r);
    ${rows(1e5)} INSERT OR IGNORE INTO day_people (day_id, user_id, asked_by, asked_at, in_at) SELECT d.id, ${user(62)}, d.made_by, d.made_at, d.made_at + 1000 FROM r JOIN days d ON d.id = 'year-' || (n % ${Math.round(20000 * S)} + 1);
    ${rows(1e5)} INSERT INTO day_words (id, day_id, by_id, text, at) SELECT 'year-' || n, d.id, d.made_by, 'Bring the wet tyres ' || n, d.made_at + n FROM r JOIN days d ON d.id = 'year-' || (n % ${Math.round(20000 * S)} + 1)`,
  'duels': `${rows(60000)} INSERT INTO duels (id, from_id, to_id, track_id, vehicle_class, format, days, asked_at, answered_at, yes, ends_at) SELECT 'year-' || n, a, b, 'many-' || (${low(63, tracks)} + 1), 'Rental', 'best', 14, at, at + 1000, 1, at + 12096e5 FROM (SELECT n, ${user(64)} AS a, ${user(65)} AS b, ${now - YEAR} + n * ${Math.round(YEAR / 60000 / S)} AS at FROM r) WHERE a <> b;
    ${rows(1e5)} INSERT INTO duel_words (id, duel_id, by_id, text, at) SELECT 'year-' || n, d.id, d.from_id, 'Is that all? ' || n, d.asked_at + n FROM r JOIN duels d ON d.id = 'year-' || (n % ${Math.round(60000 * S)} + 1)`,
  'challenges': `${rows(6000)} INSERT INTO challenges (id, title, track_id, vehicle_class, made_by, made_at, starts_at, ends_at, told) SELECT 'year-' || n, 'Challenge ' || n, 'many-' || (n % 60 + 1), 'Rental', ${user(44)}, at, at, at + 6048e5, CASE WHEN at + 6048e5 < ${now} THEN 2 ELSE 0 END FROM (SELECT n, ${now - YEAR} + n * ${Math.round(YEAR / 6000 / S)} AS at FROM r)`,
  'reviews and comparisons': `${rows(30000)} INSERT INTO review_asks (id, by_id, lap_id, ask, corners, anyone, at) SELECT 'year-' || n, l.author_id, l.id, 'Where do I lose it?', '[]', 1, l.created_at FROM r JOIN laps l ON l.id = ${lap(38)};
    ${rows(60000)} INSERT INTO reviews (id, ask_id, by_id, at, notes, first, summary) SELECT 'year-' || n, k.id, ${user(39)}, k.at + 1000, '[{"id":"n1","atM":100,"text":"Brake later here"}]', 1, 'Brake later' FROM r JOIN review_asks k ON k.id = 'year-' || (n % ${Math.round(30000 * S)} + 1);
    ${rows(60000)} INSERT INTO analyses (id, author_id, title, a_id, b_id, notes, visibility, created_at) SELECT 'year-' || n, a.author_id, 'Compared ' || n, a.id, b.id, '[{"id":"n1","atM":100,"text":"Brakes later here"}]', 'public', a.created_at FROM r JOIN laps a ON a.id = 'year-' || (n * 9) JOIN laps b ON b.track_id = a.track_id AND b.id = (SELECT id FROM laps x WHERE x.track_id = a.track_id AND x.id <> a.id LIMIT 1)`,
  'what was worked out for pairs': `${rows(8e5)} INSERT OR IGNORE INTO laps_between (a_id, b_id, ms) SELECT a, b, n % 300 FROM (SELECT n, 'year-' || n AS a, ${lap(66)} AS b FROM r) WHERE a <> b;
    ${rows(1e5)} INSERT OR IGNORE INTO corner_scores (a_id, b_id, won) SELECT a, b, '[1,2,1,0,2,1]' FROM (SELECT n, 'year-' || (n * 3) AS a, ${lap(67)} AS b FROM r) WHERE a <> b AND a IN (SELECT id FROM laps) AND b IN (SELECT id FROM laps)`,
  'a corner a day': `WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r WHERE n < 365) INSERT OR IGNORE INTO puzzles (day, a_id, b_id, data) SELECT ${Math.floor(now / 864e5)} - n, 'many-' || n, 'many-' || (n + 400), (SELECT trace FROM lap_data LIMIT 1) || (SELECT trace FROM lap_data LIMIT 1) FROM r;
    ${rows(4e5)} INSERT OR IGNORE INTO guesses (day, user_id, quicker, corner, at) SELECT ${Math.floor(now / 864e5)} - n % 365, ${user(68)}, 'a', n % 9, ${now} FROM r`,
  'notes on every device, and who is signed in': `${rows(8e5)} INSERT OR IGNORE INTO kept (user_id, c, id, v, at, got_at) SELECT ${user(69)}, 'my-notes', 'y' || n, CASE WHEN n % 10 THEN json_object('id', 'y' || n, 'text', 'Later on the brakes, and look at the exit', 'more', 'and what else there is to be said of it, about so much') END, ${now} - n * 30000, ${now} - n * 30000 FROM r;
    ${rows(50000)} INSERT INTO sessions (id, user_id, made_at, used_at, ends_at, device) SELECT lower(hex(randomblob(32))), ${user(70)}, ${now} - n * 1000, ${now} - n * 100, ${now} + 2e9, 'Safari on iPhone' FROM r`,
}
db.exec('PRAGMA synchronous = OFF; PRAGMA journal_mode = OFF; PRAGMA cache_size = -2000000; PRAGMA temp_store = MEMORY; PRAGMA foreign_keys = OFF')
const from = performance.now()
for (const [what, text] of Object.entries(STEPS)) { const at = performance.now(); try { db.exec(`BEGIN; ${text}; COMMIT`) } catch (e) { console.error(`${what}: ${e.message}`); process.exit(1) } console.log(`${what}: ${((performance.now() - at) / 1000).toFixed(1)} s`) }
db.exec("UPDATE stories SET views = (SELECT COUNT(*) FROM story_seen WHERE story_id = stories.id) WHERE id LIKE 'year-%'; ")
// The record book as a server in use has it (many.mjs).
db.exec(`${/^WITH RECURSIVE s\(.*?;$/ms.exec(readFileSync(new URL('../migrations/0071_held.sql', import.meta.url), 'utf8'))[0]} PRAGMA journal_mode = WAL; PRAGMA wal_checkpoint(TRUNCATE)`)
db.close()
console.log(`a year in ${((performance.now() - from) / 60000).toFixed(1)} minutes; its sizes:`)
spawnSync(process.execPath, ['--no-warnings', process.argv[1], '--state', state, '--sizes'], { stdio: 'inherit' })
