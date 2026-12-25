// What a full store costs: `node scripts/many.mjs` fills a state folder of its own (.many, or --state <folder>) with 20,000 laps of 1,000 drivers at 60 tracks,
// beside the sample's; then `npm run dev -- --no-build --port 8804 --state .many`, and `PACER_SERVER=http://127.0.0.1:8804 node scripts/many.mjs --time` says how long the lists take.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { as } from './client.mjs'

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
const here = new URL('..', import.meta.url).pathname, state = resolve(of('--state', join(here, '.many'))), laps = +of('--laps', 20000), now = Date.now()
if (existsSync(state)) { console.error(`${state} is there already.`); process.exit(1) }
mkdirSync(state, { recursive: true })
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', DO_NOT_TRACK: '1', CI: '1' }, run = (cmd, a) => { const r = spawnSync(cmd, a, { cwd: here, env, stdio: ['ignore', 'ignore', 'inherit'] }); if (r.status) process.exit(r.status) }
const wrangler = join(here, 'node_modules/.bin/wrangler'), d1 = (file) => run(wrangler, ['d1', 'execute', 'pacer', '--local', '--persist-to', state, '--file', file])
run(wrangler, ['d1', 'migrations', 'apply', 'pacer', '--local', '--persist-to', state])
run(join(here, '../web/node_modules/.bin/tsx'), ['scripts/seed.ts', join(state, 'seed.sql')])
d1(join(state, 'seed.sql'))
// The same every time: `h(k)` is a number from 0 to 9999 made of the row's own.
const h = (k, n = 'n') => `((${n} * ${7919 + k * 104} + ${k * 31337}) * 48271 % 2147483647 % 10000)`, rows = (n) => `WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r WHERE n < ${n})`
writeFileSync(join(state, 'many.sql'), `
${rows(1000)} INSERT INTO users (id, handle, name, avatar_seed, home_track_id, created_at) SELECT 'many-' || n, 'many_' || n, 'Driver ' || char(65 + ${h(1)} % 26) || char(97 + ${h(2)} % 26) || 'v' || n, n % 360, 'many-' || (n % 60 + 1), ${now} - 4e10 FROM r;
${rows(60)} INSERT INTO tracks (id, name, name_key, country, length_m, outline, added_at) SELECT 'many-' || n, 'Circuit ' || n, 'circuit ' || n, 'Land ' || (n % 9), 600 + n * 20, (SELECT outline FROM tracks WHERE sample = 1 LIMIT 1), ${now} - 4e10 FROM r;
CREATE TABLE pick AS SELECT ROW_NUMBER() OVER (ORDER BY id) - 1 AS k, id, sectors FROM laps; CREATE INDEX pick_k ON pick(k);
${rows(laps)} INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors, media_state, demo)
  SELECT 'many-' || n, 'many-' || (${h(3)} * ${h(4)} / 100000 % 1000 + 1), 'many-' || (${h(5)} * ${h(6)} / 1700000 % 60 + 1), 0, ${now} - ${h(7)} * 6300000 - n, json_extract('["Rental","Rental","Junior","Senior","Shifter","Car","Other"]', '$[' || (${h(8)} % 7) || ']'),
  CASE WHEN ${h(9)} < 7500 THEN 'Dry' WHEN ${h(9)} < 9000 THEN 'Damp' ELSE 'Wet' END, CASE WHEN ${h(10)} < 8500 THEN 'public' WHEN ${h(10)} < 9500 THEN 'followers' ELSE 'private' END, (SELECT sectors FROM pick WHERE k = n % (SELECT COUNT(*) FROM pick)), CASE WHEN ${h(11)} < 2000 THEN 'ready' END, 0 FROM r;
UPDATE laps SET lap_time_s = ROUND(40 + (rowid * 7919 % 10007) / 700.0 + LENGTH(vehicle_class), 3) WHERE id LIKE 'many-%';
INSERT INTO lap_data (lap_id, trace) SELECT l.id, (SELECT trace FROM lap_data WHERE lap_id = (SELECT id FROM pick WHERE k = l.rowid % (SELECT COUNT(*) FROM pick))) FROM laps l WHERE l.id LIKE 'many-%';
DROP TABLE pick;
${rows(30000)} INSERT OR IGNORE INTO ties (kind, by_id, to_id, at) SELECT 'follow', 'many-' || (${h(12)} % 1000 + 1), 'many-' || (${h(13)} % 1000 + 1), ${now} - n FROM r;
${rows(300)} INSERT OR IGNORE INTO ties (kind, by_id, to_id, at) SELECT CASE n % 2 WHEN 0 THEN 'mute' ELSE 'block' END, 'many-' || (n % 30), 'many-' || (${h(14)} % 1000 + 1), ${now} - n FROM r WHERE n % 30 > 0;
${rows(80000)} INSERT OR IGNORE INTO marks (what, of_id, by_id, at) SELECT CASE WHEN n % 5 THEN 'lap-like' ELSE 'lap-save' END, 'many-' || (${h(15)} * ${h(16)} / 5000 % ${laps} + 1), 'many-' || (${h(17)} % 1000 + 1), ${now} - n FROM r;
DELETE FROM marks WHERE what LIKE 'lap-%' AND of_id NOT IN (SELECT id FROM laps);
UPDATE laps SET likes = (SELECT COUNT(*) FROM marks WHERE what = 'lap-like' AND of_id = laps.id), saves = (SELECT COUNT(*) FROM marks WHERE what = 'lap-save' AND of_id = laps.id);
${rows(40000)} INSERT INTO comments (id, lap_id, author_id, text, created_at) SELECT 'many-' || n, 'many-' || (${h(18)} * ${h(19)} / 5000 % ${laps} + 1), 'many-' || (${h(20)} % 1000 + 1), 'Said ' || n, ${now} - ${h(21)} * 3000000 FROM r;
UPDATE laps SET comments = (SELECT COUNT(*) FROM comments WHERE lap_id = laps.id);
INSERT INTO clubs (id, name, name_key, made_at) VALUES ('many-club', 'Many', 'many', ${now});
${rows(80)} INSERT INTO club_members (club_id, user_id, joined_at) SELECT 'many-club', 'many-' || n, ${now} FROM r;
`)
d1(join(state, 'many.sql'))
console.log(`${laps} laps in ${state}`)
