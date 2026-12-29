// What a full store costs: `node scripts/many.mjs` fills a state folder of its own (.many, or --state <folder>) with 20,000 laps of 1,000 drivers at 60 tracks,
// beside the sample's (`--town`: 50,000 of 5,000 at 500, with follows, words, messages, stories, duels ...; about 700 MB, delete it afterwards; scripts/cost.mjs asks it. `--city`: 200,000 of 20,000
// at 1,500 with a million likes, comments and reactions, a few known to very many; about 2.5 GB); then `npm run dev -- --no-build --port 8804 --state .many`, and `PACER_SERVER=http://127.0.0.1:8804 node scripts/many.mjs --time` says how long the lists take.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, statfsSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { as } from './client.mjs'
import { databaseAt, open } from './state.mjs'

const args = process.argv.slice(2), of = (a, d) => (args.includes(a) ? args[args.indexOf(a) + 1] : d)
if (args.includes('--time')) {
  const me = await as('many_7'), nobody = await as(), one = (await me.ask('social/feed')).items[0], book = await me.ask('social/recordBook'), full = book.map((t) => t.track.id).find((id) => id === 'many-1') ?? one.track.id
  const big = (await me.ask('social/trackPages')).sort((a, b) => b.drivers - a.drivers)[0].track.id, page = async (n, ...a) => { let at = null; for (let i = 0; i < n; i++) at = (await me.ask('social/feed', at, ...a)).next; return at }, deep = await page(30), far = await page(10, { sort: 'pace' })
  const asked = { 'feed': ['feed'], 'feed, page 31': ['feed', deep], 'feed, signed out': [nobody, 'feed'], 'feed of whom I follow': ['feed', null, { scope: 'following' }], 'feed by pace': ['feed', null, { sort: 'pace' }], 'feed by pace, page 11': ['feed', far, { sort: 'pace' }],
    'feed by pace, whom I follow': ['feed', null, { sort: 'pace', scope: 'following' }], 'feed of a track, class, wet': ['feed', null, { trackId: full, vehicleClass: 'Other', conditions: 'Wet' }], 'feed, wet, with video': ['feed', null, { conditions: 'Wet', video: true }], 'feed of a club': ['feed', null, { clubId: 'many-club' }],
    'trackLaps': ['trackLaps', full], 'userLaps, 100': ['userLaps', one.author.handle, null, 100], 'saved': ['saved'], 'search, empty': ['search', ''], 'search "d"': ['search', 'd'], 'search, inside a word': ['search', 'ive'], 'search, nothing': ['search', 'zzzz'],
    'explore': ['explore'], 'post': ['post', one.id], 'like': ['like', one.id], 'leaderboard, all classes': ['leaderboard', big], 'records': ['records'], 'recordBook': ['recordBook'], 'trackPages': ['trackPages'], 'track': ['track', full] }
  for (const [what, [who, ...a]] of Object.entries(asked).map(([k, a]) => [k, typeof a[0] === 'string' ? [me, ...a] : a])) {
    const took = []
    for (let i = 0; i < 12; i++) { const at = performance.now(); await who.raw(`social/${a[0]}`, ...a.slice(1)); took.push(performance.now() - at) }
    took.sort((a, b) => a - b)
    console.log(`${what.padEnd(30)} ${took[6].toFixed(0).padStart(5)} ms  (${took[0].toFixed(0)} to ${took[11].toFixed(0)})`)
  }
  process.exit()
}
const here = fileURLToPath(new URL('..', import.meta.url)), state = resolve(of('--state', join(here, '.many'))), city = args.includes('--city'), town = city || args.includes('--town'), laps = +of('--laps', city ? 200000 : town ? 50000 : 20000), people = +of('--people', city ? 20000 : town ? 5000 : 1000), tracks = +of('--tracks', city ? 1500 : town ? 500 : 60), S = city ? 4 : 1, now = Date.now()
if (existsSync(state)) { console.error(`${state} is there already.`); process.exit(1) }
if (city && statfsSync(here).bavail * statfsSync(here).bsize < 8e9) { console.error('That takes 3 GB, and twice as much for a while: the disk has less than 8 free.'); process.exit(1) }
mkdirSync(state, { recursive: true })
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_CF_FETCH_ENABLED: 'false', DO_NOT_TRACK: '1', CI: '1', WRANGLER_HIDE_BANNER: 'true' }, run = (cmd, a) => { const r = spawnSync(cmd, a, { cwd: here, env, stdio: ['ignore', 'ignore', 'inherit'] }); if (r.status) process.exit(r.status) }
const wrangler = join(here, 'node_modules/.bin/wrangler'), d1 = (file) => run(wrangler, ['d1', 'execute', 'pacer', '--local', '--persist-to', state, '--file', file])
run(wrangler, ['d1', 'migrations', 'apply', 'pacer', '--local', '--persist-to', state])
run(join(here, '../web/node_modules/.bin/tsx'), ['scripts/seed.ts', join(state, 'seed.sql')])
d1(join(state, 'seed.sql'))
// The same every time: `h(k)` is a number from 0 to 9999 made of the row's own; `low(k, n)` one from 0 to n - 1, the lower the likelier: some are known to many.
const wide = (k, n = 'n') => `((${n} * ${7919 + k * 104} + ${k * 31337}) * 48271 % 2147483647)`, h = (k, n = 'n') => `(${wide(k, n)} % 10000)`, low = (k, n) => (city ? `(${h(k)} * ${h(k + 1)} * ${h(k + 60)} / 10000 * ${n} / 100000000)` : `(${h(k)} * ${h(k + 1)} * ${n} / 100000000)`), rows = (n) => `WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r WHERE n < ${n})`
/** What the largest clubs were told, ten times each over ten weeks, every other time about a day; three of ten in it answered. */
const no = `CAST(substr(m.user_id, 6) AS INTEGER)`, told = `
INSERT INTO club_posts (id, club_id, by_id, at, text, on_date, at_time) SELECT 'many-told-' || k.id || '-' || n.value, k.id, k.made_by, ${now} - 9e7 - n.value * ${7 * 864e5}, 'News ' || n.value || ': what to bring, and when to be there.', CASE WHEN n.value % 2 = 0 THEN date((${now} - n.value * ${7 * 864e5}) / 1000 + 345600, 'unixepoch') END,
  CASE WHEN n.value % 4 = 0 THEN '09:30' END FROM (SELECT id, made_by FROM clubs WHERE made_by IS NOT NULL ORDER BY members DESC, name_key LIMIT 400) k, json_each('[0,1,2,3,4,5,6,7,8,9]') n;
INSERT INTO club_answers (id, post_id, user_id, yes, text, at) SELECT 'many-said-' || p.rowid || '-' || ${no}, p.id, m.user_id, CASE WHEN p.on_date IS NOT NULL THEN (${no} + p.rowid) % 4 <> 0 END, CASE WHEN p.on_date IS NULL OR (${no} + p.rowid) % 5 = 0 THEN 'I have a van and two seats.' ELSE '' END, p.at + (${no} * 7919 + p.rowid) % 1400 * 60000
  FROM club_posts p CROSS JOIN club_members m ON m.club_id = p.club_id AND m.left_at IS NULL AND m.user_id <> p.by_id WHERE (${no} * 31 + p.rowid * 17) % 10 < 3;
INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT m.user_id, 'club', p.by_id, p.at, 'club-post:' || p.id, json_object('post', p.id) FROM club_posts p CROSS JOIN club_members m ON m.club_id = p.club_id AND m.left_at IS NULL AND m.user_id <> p.by_id;
INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT p.by_id, 'club-answer', p.by_id, (SELECT MAX(at) FROM club_answers WHERE post_id = p.id), 'club-answer:' || p.id, json_object('post', p.id) FROM club_posts p WHERE EXISTS (SELECT 1 FROM club_answers WHERE post_id = p.id);
-- A club of 200 that races (SRV-98): thirty race days, each of forty drivers and three heats.
INSERT INTO clubs (id, name, name_key, made_by, made_at) VALUES ('many-race', 'Racing', 'racing', 'many-7', ${now} - 4e9);
${rows(200)} INSERT INTO club_members (club_id, user_id, joined_at) SELECT 'many-race', 'many-' || n, ${now} - 4e9 FROM r;
${rows(30)} INSERT INTO races (id, club_id, by_id, at, title, on_date, heats, final_at) SELECT 'many-race-' || n, 'many-race', 'many-7', ${now} - n * 864e5, 'Race day', date(${now} / 1000 - n * 86400, 'unixepoch'), '["Dry","Wet","Dry"]', ${now} - n * 864e5 + 36e5 FROM r;
INSERT INTO race_drivers (race_id, id, kart, name, user_id) SELECT r.id, n.n, n.n, 'Racer ' || n.n, CASE WHEN n.n < 9 THEN 'many-' || n.n END FROM races r, (${rows(40)} SELECT n FROM r) n;
INSERT INTO race_times (race_id, driver_id, heat, ms, at) SELECT d.race_id, d.id, h.value, 43000 + (d.id * 977 + h.value * 331) % 4000, ${now} FROM race_drivers d, json_each('[1,2,3]') h;
`
/** What else people do: many follow the first, the seventh (whom cost.mjs asks as) follows many and is told much. Ids of a lap's other: the next to be shared on its track. */
const user = (k) => `'many-' || (${wide(k)} % ${people} + 1)`, lap = (k) => `'many-' || (${low(k, laps)} + 1)`
const more = () => `
${rows(city ? 14000 : 3000)} INSERT OR IGNORE INTO ties (kind, by_id, to_id, at) SELECT 'follow', 'many-' || (n + 10), 'many-1', ${now} - n * 1000 FROM r;
${rows(400)} INSERT OR IGNORE INTO ties (kind, by_id, to_id, at) SELECT 'follow', 'many-7', 'many-' || (n * 3), ${now} - n FROM r;
INSERT OR IGNORE INTO ties (kind, by_id, to_id, at) SELECT 'follow', to_id, by_id, at FROM ties WHERE kind = 'follow' AND by_id = 'many-7';
${rows(5)} INSERT OR IGNORE INTO ties (kind, by_id, to_id, at) SELECT 'rival', 'many-7', 'many-' || n, ${now} - n FROM r;
${rows(30)} INSERT OR IGNORE INTO ties (kind, by_id, to_id, at) SELECT 'mine', 'many-7', 'many-' || (n * 5), ${now} - n FROM r;
INSERT OR IGNORE INTO news (user_id, kind, who_id, at, key, data) SELECT l.author_id, 'like', m.by_id, m.at, 'like:' || l.id || ':' || m.by_id, json_object('lap', l.id) FROM marks m JOIN laps l ON l.id = m.of_id WHERE m.what = 'lap-like' AND m.by_id <> l.author_id;
INSERT OR IGNORE INTO news (user_id, kind, who_id, at, key, data) SELECT l.author_id, 'comment', m.author_id, m.created_at, 'comment:' || m.id, json_object('lap', l.id, 'comment', m.id) FROM comments m JOIN laps l ON l.id = m.lap_id WHERE m.author_id <> l.author_id;
INSERT OR IGNORE INTO news (user_id, kind, who_id, at, key, data) SELECT to_id, 'follow', by_id, at, 'follow:' || by_id, '{}' FROM ties WHERE kind = 'follow';
${city ? `DELETE FROM news WHERE at < ${now - 180 * 864e5};
` : ''}CREATE TABLE duo AS SELECT a, b, at, by, ROW_NUMBER() OVER (ORDER BY at DESC, a) AS n FROM (SELECT id AS a, author_id AS by, created_at AS at, LEAD(id) OVER (PARTITION BY track_id, vehicle_class ORDER BY created_at, id) AS b FROM laps WHERE visibility = 'public' AND id LIKE 'many-%') WHERE b IS NOT NULL; CREATE INDEX duo_n ON duo(n);
INSERT INTO analyses (id, author_id, title, a_id, b_id, notes, visibility, created_at) SELECT 'many-' || n, by, 'Compared ' || n, a, b, '[{"id":"n1","atM":100,"text":"Brakes later here"}]', CASE WHEN n % 10 THEN 'public' ELSE 'followers' END, at + 60000 FROM duo WHERE n % 8 = 0 LIMIT ${5000 * S};
${rows(8000 * S)} INSERT INTO analysis_comments (id, analysis_id, author_id, text, at) SELECT 'many-' || n, id, ${user(30)}, 'Said ' || n, ${now} - ${h(31)} * 3000000 FROM r JOIN analyses ON id = 'many-' || (${h(32)} * 4 / 8 * 8 + 8);
UPDATE analyses SET comments = (SELECT COUNT(*) FROM analysis_comments WHERE analysis_id = analyses.id);
${rows(5000 * S)} INSERT OR IGNORE INTO threads (id, by_id, pair, made_at, last_at) SELECT 'many-' || n, MIN(a, b), MIN(a, b) || '|' || MAX(a, b), ${now} - 5e9, ${now} - ${h(33)} * 100000 - n FROM (SELECT n, CASE WHEN n <= 150 THEN 'many-7' ELSE ${user(34)} END AS a, CASE WHEN n <= 150 THEN 'many-' || (n * 2 + 8) ELSE ${user(35)} END AS b FROM r) WHERE a <> b;
INSERT INTO thread_people (thread_id, user_id, seen_at) SELECT id, substr(pair, 1, instr(pair, '|') - 1), last_at - 1 FROM threads UNION ALL SELECT id, substr(pair, instr(pair, '|') + 1), last_at - LENGTH(id) % 2 FROM threads;
${rows(50000 * S)} INSERT INTO messages (id, thread_id, by_id, at, text) SELECT 'many-' || n, t.id, CASE WHEN n / ${5000 * S} % 2 THEN substr(pair, 1, instr(pair, '|') - 1) ELSE substr(pair, instr(pair, '|') + 1) END, t.last_at - (n / ${5000 * S}) * 3600000, 'Message ' || n FROM r JOIN threads t ON t.id = 'many-' || (n % ${5000 * S} + 1);
${rows(2000)} INSERT INTO messages (id, thread_id, by_id, at, text) SELECT 'many-long-' || n, t.id, CASE WHEN n % 2 THEN substr(pair, 1, instr(pair, '|') - 1) ELSE substr(pair, instr(pair, '|') + 1) END, t.last_at - 4e8 - n * 60000, 'Long ago ' || n FROM r JOIN threads t ON t.id = 'many-1';
${rows(6000 * S)} INSERT INTO stories (id, by_id, at, until, body) SELECT 'many-' || n, by, at, at + 864e5, json_object('attach', json_object('kind', 'lap', 'postId', a), 'words', 'Look') FROM (SELECT r.n, d.by, d.a, ${now} - r.n * ${60000 / S} AS at FROM r JOIN duo d ON d.n = r.n);
${rows(20000 * S)} INSERT OR IGNORE INTO story_seen (story_id, user_id, at) SELECT 'many-' || (${low(36, 6000 * S)} + 1), ${user(37)}, ${now} - n FROM r;
UPDATE stories SET views = (SELECT COUNT(*) FROM story_seen WHERE story_id = stories.id);
${rows(3000 * S)} INSERT INTO duels (id, from_id, to_id, track_id, vehicle_class, format, days, asked_at, answered_at, yes, ends_at) SELECT 'many-' || n, CASE WHEN n <= 20 THEN 'many-7' ELSE x.author_id END, y.author_id, x.track_id, x.vehicle_class, 'best', 14, ${now} - n * 400000, ${now} - n * 390000, 1, ${now} - n * 390000 + 14 * 864e5
  FROM r JOIN (SELECT n AS k, a, b FROM duo) d ON d.k = n * 9 JOIN laps x ON x.id = d.a JOIN laps y ON y.id = d.b WHERE x.author_id <> y.author_id AND y.author_id <> 'many-7';
${rows(1500 * S)} INSERT INTO review_asks (id, by_id, lap_id, ask, corners, anyone, at) SELECT 'many-' || n, l.author_id, l.id, 'Where do I lose it?', '[]', 1, ${now} - n * 1800000 FROM r JOIN laps l ON l.id = ${lap(38)} AND l.visibility = 'public';
${rows(3000 * S)} INSERT INTO reviews (id, ask_id, by_id, at, notes, first, summary) SELECT 'many-' || n, k.id, ${user(39)}, k.at + 1000, '[]', 1, 'Brake later' FROM r JOIN review_asks k ON k.id = 'many-' || (n % ${1500 * S} + 1);
${rows(250 * S)} INSERT INTO clubs (id, name, name_key, home_track_id, made_by, made_at) SELECT 'many-club-' || n, 'Club ' || n, 'club ' || n, 'many-' || n, ${user(40)}, ${now} - 4e9 FROM r;
${rows(8000 * S)} INSERT OR IGNORE INTO club_members (club_id, user_id, joined_at) SELECT 'many-club-' || (${low(41, 250 * S)} + 1), ${user(43)}, ${now} - 4e9 FROM r;
INSERT OR IGNORE INTO club_members (club_id, user_id, joined_at) SELECT 'many-club-1', 'many-7', ${now} - 4e9;
${rows(300 * S)} INSERT INTO challenges (id, title, track_id, vehicle_class, club_id, made_by, made_at, starts_at, ends_at) SELECT 'many-' || n, 'Challenge ' || n, 'many-' || (n % 60 + 1), CASE n % 2 WHEN 0 THEN 'Rental' ELSE 'Senior' END, CASE WHEN n % 3 = 0 THEN 'many-club-' || (n % 50 + 1) END, ${user(44)}, ${now} - 4e9, ${now} - 3e9, ${now} + (n - ${200 * S}) * 864e5 / ${4 * S} FROM r;
${rows(1000 * S)} INSERT INTO collections (id, owner_id, title, visibility, at) SELECT 'many-' || n, CASE WHEN n <= 10 THEN 'many-7' ELSE ${user(45)} END, 'Kept ' || n, 'public', ${now} - n * 1000 FROM r;
${rows(6000 * S)} INSERT OR IGNORE INTO collection_items (collection_id, lap_id, at) SELECT 'many-' || (n % ${1000 * S} + 1), ${lap(46)}, ${now} - n FROM r;
${rows(city ? 120000 : 20000)} INSERT OR IGNORE INTO reactions (of_id, by_id, what, at_m, at) SELECT 'place:' || ${lap(48)} || ':' || (n % 9), ${user(50)}, 'fire', n % 900, ${now} - n FROM r;
${rows(20)} INSERT INTO goals (id, user_id, track_id, vehicle_class, target_s, set_at) SELECT 'many-' || n, 'many-7', 'many-' || n, 'Rental', 45, ${now} - 1e9 FROM r;
${rows(300)} INSERT INTO kept (user_id, c, id, v, at, got_at) SELECT 'many-7', 'drafts', 'k' || n, json_object('id', 'k' || n, 'text', 'Something'), ${now} - n, ${now} - n FROM r;
INSERT OR IGNORE INTO club_members (club_id, user_id, joined_at) SELECT id, made_by, made_at FROM clubs WHERE made_by IS NOT NULL;
${told}DROP TABLE duo;
`
/** One lap everybody has seen, and its thread. */
const popular = () => `${rows(9000)} INSERT OR IGNORE INTO marks (what, of_id, by_id, at) SELECT 'lap-like', 'many-1', 'many-' || (n * 2), ${now} - n * 1000 FROM r;
${rows(4000)} INSERT INTO comments (id, lap_id, author_id, text, created_at, reply_to) SELECT 'many-one-' || n, 'many-1', ${user(52)}, 'Said here ' || n, ${now} - 5e8 + n * 1000, CASE WHEN n % 3 = 0 THEN 'many-one-' || (n - 1) END FROM r;
${rows(40000)} INSERT OR IGNORE INTO marks (what, of_id, by_id, at) SELECT 'comment-like', 'many-one-' || (${low(54, 4000)} + 1), ${user(56)}, ${now} - n * 1000 FROM r;
UPDATE comments SET likes = (SELECT COUNT(*) FROM marks WHERE what = 'comment-like' AND of_id = comments.id) WHERE lap_id = 'many-1';
`
writeFileSync(join(state, 'many.sql'), `
${rows(people)} INSERT INTO users (id, handle, name, avatar_seed, home_track_id, created_at) SELECT 'many-' || n, 'many_' || n, 'Driver ' || char(65 + ${h(1)} % 26) || char(97 + ${h(2)} % 26) || 'v' || n, n % 360, 'many-' || (n % ${tracks} + 1), ${now} - 4e10 FROM r;
${rows(tracks)} INSERT INTO tracks (id, name, name_key, country, length_m, outline, added_at) SELECT 'many-' || n, 'Circuit ' || n, 'circuit ' || n, 'Land ' || (n % 9), CASE WHEN n = 1 THEN (SELECT length_m FROM tracks WHERE sample = 1 LIMIT 1) ELSE 600 + n * 20 END, (SELECT outline FROM tracks WHERE sample = 1 LIMIT 1), ${now} - 4e10 FROM r;
CREATE TABLE pick AS SELECT ROW_NUMBER() OVER (ORDER BY id) - 1 AS k, id, sectors FROM laps; CREATE INDEX pick_k ON pick(k);
${rows(laps)} INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors, media_state, demo)
  SELECT 'many-' || n, 'many-' || (${low(3, people)} + 1), 'many-' || (${low(5, tracks)} + 1), 0, ${now} - ${h(7)} * 6300000 - n, json_extract('["Rental","Rental","Junior","Senior","Shifter","Car","Other"]', '$[' || (${h(8)} % 7) || ']'),
  CASE WHEN ${h(9)} < 7500 THEN 'Dry' WHEN ${h(9)} < 9000 THEN 'Damp' ELSE 'Wet' END, CASE WHEN ${h(10)} < 8500 THEN 'public' WHEN ${h(10)} < 9500 THEN 'followers' ELSE 'private' END, (SELECT sectors FROM pick WHERE k = n % (SELECT COUNT(*) FROM pick)), CASE WHEN ${h(11)} < 2000 THEN 'ready' END, 0 FROM r;
UPDATE laps SET lap_time_s = ROUND(40 + (rowid * 7919 % 10007) / 700.0 + LENGTH(vehicle_class), 3) WHERE id LIKE 'many-%';
INSERT INTO lap_data (lap_id, trace) SELECT l.id, (SELECT trace FROM lap_data WHERE lap_id = (SELECT id FROM pick WHERE k = l.rowid % (SELECT COUNT(*) FROM pick))) FROM laps l WHERE l.id LIKE 'many-%';
DROP TABLE pick;
${rows(city ? 300000 : town ? 60000 : 30000)} INSERT OR IGNORE INTO ties (kind, by_id, to_id, at) SELECT 'follow', ${user(12)}, 'many-' || (${low(13, people)} + 1), ${now} - n FROM r;
${rows(300)} INSERT OR IGNORE INTO ties (kind, by_id, to_id, at) SELECT CASE n % 2 WHEN 0 THEN 'mute' ELSE 'block' END, 'many-' || (n % 30), ${user(14)}, ${now} - n FROM r WHERE n % 30 > 0;
${rows(city ? 760000 : town ? 100000 : 80000)} INSERT OR IGNORE INTO marks (what, of_id, by_id, at) SELECT CASE WHEN n % 5 THEN 'lap-like' ELSE 'lap-save' END, 'many-' || (${low(15, laps)} + 1), ${user(17)}, ${now} - n${city ? ' * 40000' : ''} FROM r;
${city ? popular() : ''}DELETE FROM marks WHERE what LIKE 'lap-%' AND of_id NOT IN (SELECT id FROM laps);
UPDATE laps SET likes = (SELECT COUNT(*) FROM marks WHERE what = 'lap-like' AND of_id = laps.id), saves = (SELECT COUNT(*) FROM marks WHERE what = 'lap-save' AND of_id = laps.id);
${rows(city ? 220000 : 40000)} INSERT INTO comments (id, lap_id, author_id, text, created_at) SELECT 'many-' || n, 'many-' || (${low(18, laps)} + 1), ${user(20)}, 'Said ' || n, ${now} - ${h(21)} * 3000000 FROM r;
UPDATE laps SET comments = (SELECT COUNT(*) FROM comments WHERE lap_id = laps.id);
INSERT INTO clubs (id, name, name_key, made_at) VALUES ('many-club', 'Many', 'many', ${now});
${rows(80)} INSERT INTO club_members (club_id, user_id, joined_at) SELECT 'many-club', 'many-' || n, ${now} FROM r;
${town ? more() : ''}`)
// Straight into the file, as no server is on it: the simulator gives up on a statement after half a minute.
const db = open(databaseAt(state))
// A lap that is shared has two clocks beside its line, and they take more room than it: that of its telemetry (four samples for each of the line's, src/clocks.ts) and, with a film, that of the film.
const once = (f) => { const had = new Map(); return (text) => { if (!had.has(text)) had.set(text, JSON.stringify(f(JSON.parse(text).t.map((t) => Math.round(t * 1e4))))); return had.get(text) } }
db.function('clock_of', once((t) => { const ms = t.flatMap((v, i) => (i ? [1, 2, 3, 4].map((k) => Math.round((t[i - 1] + ((v - t[i - 1]) * k) / 4) / 10) + (k < 4 ? (i * k) % 3 - 1 : 0)) : [0])); return ms.map((v, i) => v - (i ? ms[i - 1] : 0)) }))
db.function('film_of', once((t) => t.map((v, i) => (v + 1234 + (i * 7) % 11) / 1e4)))
db.exec(`PRAGMA synchronous = OFF; ${readFileSync(join(state, 'many.sql'), 'utf8')} INSERT INTO lap_clocks (lap_id, steps) SELECT lap_id, clock_of(trace) FROM lap_data WHERE lap_id LIKE 'many-%';
  UPDATE lap_data SET clip_t = film_of(trace) WHERE lap_id IN (SELECT id FROM laps WHERE media_state = 'ready' AND id LIKE 'many-%'); PRAGMA wal_checkpoint(TRUNCATE)`)
// The record book as a server in use has it: laid in by hand every board waits to be worked out, 200 with each clean-up, and until then each question works out thousands for itself. Measured so, the book read 938,550 rows, not 80,000 (SRV-99).
db.exec(`${/^WITH RECURSIVE s\(.*?;$/ms.exec(readFileSync(join(here, 'migrations/0071_held.sql'), 'utf8'))[0]} PRAGMA wal_checkpoint(TRUNCATE)`)
db.close()
rmSync(join(state, 'many.sql'))
console.log(`${laps} laps in ${state}${city || town ? '. Before anything is measured: `node scripts/cost.mjs --sweep` a few times, for the names are folded by the clean-up' : ''}`)
