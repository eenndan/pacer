// The sample's drivers, tracks and laps as rows (they are invented, web/src/social/synthetic.ts), so that a new server has somebody in it.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { SEED, POSTS, makeWorld } from '../../web/src/social/synthetic'
import { plain } from '../../web/src/social/maths'

const out = process.argv[2]!, w = makeWorld(SEED, POSTS, Date.now() - 36e5), rows: string[] = []
const v = (x: unknown): string => (x === null || x === undefined ? 'NULL' : typeof x === 'number' ? String(x) : typeof x === 'boolean' ? String(+x) : `'${(typeof x === 'string' ? x : JSON.stringify(x)).replace(/'/g, "''")}'`)
const put = (table: string, o: Record<string, unknown>) => rows.push(`INSERT OR IGNORE INTO ${table} (${Object.keys(o).join(', ')}) VALUES (${Object.values(o).map(v).join(', ')});`)
const start = Date.now() - 200 * 864e5
for (const u of w.users) put('users', { id: u.id, handle: u.handle, name: u.name, avatar_seed: u.avatarSeed, bio: u.bio, home_track_id: u.homeTrackId, vehicle_class: u.vehicleClass, kart: u.kart, created_at: start, sample: 1, messages_for: 'everyone' })
for (const t of w.tracks) put('tracks', { id: t.id, name: t.name, name_key: plain(t.name), country: t.country, length_m: t.lengthM, outline: t.outline, added_at: start, sample: 1 })
for (const p of w.posts) {
  const { weightKg, weightFor, ...setup } = p.setup ?? {}
  put('laps', { id: p.id, author_id: p.author.id, track_id: p.track.id, lap_time_s: p.lapTimeS, created_at: p.createdAt, vehicle_class: p.vehicleClass, conditions: p.conditions, visibility: 'public', caption: p.caption, setup: Object.keys(setup).length ? setup : null,
    weight_kg: weightKg, weight_for: weightFor ?? 'public', sectors: p.sectorsS, session: p.session, level_s: p.levelS })
  put('lap_data', { lap_id: p.id, trace: p.trace })
}
for (const k of w.comments) put('comments', { id: k.id, lap_id: k.postId, author_id: k.author.id, text: k.text, created_at: k.createdAt, at_m: k.atM })
rows.push('UPDATE laps SET comments = (SELECT COUNT(*) FROM comments x WHERE x.lap_id = laps.id) WHERE EXISTS (SELECT 1 FROM comments x WHERE x.lap_id = laps.id);')
// Two of the clubs of web/src/social/groups.ts, and rounds about now: one over, two on, one to come. Nobody made them.
const DAY = 864e5, now = Date.now()
for (const [id, name, about, home, of] of [['c-six-speed', 'Six-Speed Social', 'Gearbox karts at the Hollow. A table every week, and tea after.', 'tinder-hollow', [4, 8, 12]], ['c-early-grid', 'Quillmere Early Grid', 'First on track, last to agree on tyre pressures.', 'quillmere', [1, 5, 9, 10]]] as const) {
  put('clubs', { id, name, name_key: plain(name), about, home_track_id: home, made_at: start, sample: 1 })
  for (const [i, n] of of.entries()) if (w.users[n - 1]) put('club_members', { club_id: id, user_id: `s-${n}`, joined_at: start + i * DAY })
}
for (const [id, title, track, cls, club, from, to] of [['x-week-was', 'Six-Speed weekly, the last', 'tinder-hollow', 'Shifter', 'c-six-speed', -11, -4], ['x-week', 'Six-Speed weekly', 'tinder-hollow', 'Shifter', 'c-six-speed', -4, 3], ['x-week-next', 'Six-Speed weekly, the next', 'tinder-hollow', 'Shifter', 'c-six-speed', 3, 10], ['x-month', 'Marrow Bay monthly', 'marrow-bay', 'Junior', null, -20, 10]] as const)
  put('challenges', { id, title, track_id: track, vehicle_class: cls, club_id: club, made_at: now + from * DAY, starts_at: now + from * DAY, ends_at: now + to * DAY, sample: 1, told: to < 0 ? 2 : 0 })

mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, rows.join('\n'))
console.log(`${w.users.length} drivers, ${w.tracks.length} tracks, ${w.posts.length} laps`)
