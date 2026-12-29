// The mark of the reader's ties and own laps (SRV-99; src/marked.ts, migrations/0086_marked.sql): with one that is still good the part is not even worked out, so whatever its answer is made of has to
// make it another. Each such thing is changed here, and what the page then has by its old mark is held against the whole asked for anew.
import { readFileSync } from 'node:fs'
import { BASE, as, done, ok, sampleDrive } from '../client.mjs'

const run = Date.now().toString(36).slice(-6), at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid, K = 'more/circle/known', S = (m) => `social/${m}`
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql.slice(0, 200)}: ${a.errors[0].message}`); return a.result[0].results.rows }
const name = (x) => `mk_${x}${run}`, [a, b, d, e, boss] = await Promise.all(['a', 'b', 'd', 'e', 'boss'].map(async (x) => { const p = await as(name(x)); return Object.assign(p, { id: (await p.ask(S('me'))).id, h: name(x) }) }))
await db(`UPDATE users SET staff = 1 WHERE id = '${boss.id}'`)
const given = await sampleDrive(), T = 60
const paced = (s) => { const l = given.trace, k = s / l.t.at(-1), speed = l.speed.map((v) => v / k); return { ...l, t: l.t.map((t, i) => (i === l.t.length - 1 ? s : Math.round(t * k * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) } }
const share = (p, s, more = {}) => p.ask(S('share'), { track: { name: `Marked ${run}` }, lapTimeS: s, trace: paced(s), vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })

const flat = (v) => JSON.stringify(v), fields = new Set()
/** Every field of an answer by its way there, and what is in it. */
const shape = (v, at) => { if (Array.isArray(v)) for (const x of v) shape(x, `${at}[]`); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) shape(x, `${at}.${k}`); else if (v !== null) fields.add(`${at}:${typeof v}`) }
/** What the page has of a part, and by which mark. */
const has = {}
const look = async (p) => { const got = (await a.ask(K, { [p]: has[p]?.v ?? '' }))[p]; has[p] = { v: got.v, is: got.is ?? has[p].is, came: got.is !== undefined }; shape(has[p].is, p); return has[p] }
/** `moves`: whether the answer is another then; where it is not, that is said. */
async function after(what, p, f, moves = true) {
  const was = flat((await look(p)).is), given = await f(), now = await look(p), whole = (await a.ask(K, { [p]: '' }))[p]
  ok(`${p}: ${what}`, flat(now.is) === flat(whole.is) && (flat(now.is) !== was) === moves && now.came === moves)
  if (flat(now.is) !== flat(whole.is)) console.log(`     has ${flat(now.is).slice(0, 700)}\n     is  ${flat(whole.is).slice(0, 700)}`)
  else if ((flat(now.is) !== was) !== moves) console.log(`     ${moves ? 'nothing moved' : 'it moved'}: ${flat(now.is).slice(0, 700)}`)
  // And then it rests, once the clean-up, which another part may have set going, has worked out what it does.
  let v = now.v, rest
  for (let n = 0; n < 4; n++) { rest = (await a.ask(K, { [p]: v }))[p]; if (rest.v === v) break; v = rest.v }
  if (rest.v !== v || rest.is) ok(`${p}: ${what}: the mark rests`, false)
  return given
}

// Shutting somebody out signs them out too.
const letIn = async () => { await boss.ask('more/staff/ban', b.h, false); await b.ask('more/account/local', b.h) }

// ---- ties
await after('following somebody', 'ties', () => a.ask(S('follow'), b.h, true))
await after('followed by somebody', 'ties', () => b.ask(S('follow'), a.h, true))
await after('one follower less', 'ties', () => b.ask(S('follow'), a.h, false))
await after('and more', 'ties', async () => { await d.ask(S('follow'), a.h, true); await e.ask(S('follow'), a.h, true); await a.ask(S('follow'), e.h, true) })
await after('whom they follow is shut out', 'ties', () => boss.ask('more/staff/ban', b.h, true, 'Not here'))
await after('and let in again', 'ties', letIn)
await after('blocked by one who followed', 'ties', () => d.ask(S('block'), a.h, true))
await d.ask(S('block'), a.h, false)
await after('blocking one', 'ties', () => a.ask(S('block'), e.h, true))
await a.ask(S('block'), e.h, false)
const still = (await look('ties')).v
await db(`INSERT INTO ties (kind, by_id, to_id, at) VALUES ('block', '${e.id}', '${a.id}', 1)`)
ok('ties: that somebody else blocked them is not told, nor to be seen by the mark', (await look('ties')).v === still)
await db(`DELETE FROM ties WHERE kind = 'block' AND by_id = '${e.id}'`)

// ---- their own laps
const L = await after('a lap', 'own', () => share(a, T)), track = L.track.id
await after('another word under it', 'own', () => a.ask(S('editPost'), L.id, { caption: `with @${b.h}` }))
await after('whoever is named has another name', 'own', () => b.ask(S('updateMe'), { handle: b.h, name: 'Somebody Else' }))
await after('or blocks them', 'own', () => b.ask(S('block'), a.h, true))
await after('or not any more', 'own', () => b.ask(S('block'), a.h, false))
await after('or is shut out', 'own', () => boss.ask('more/staff/ban', b.h, true, 'Not here'))
await after('or let in', 'own', letIn)
await after('another class', 'own', () => a.ask(S('editPost'), L.id, { vehicleClass: 'Junior' }))
await after('and back', 'own', () => a.ask(S('editPost'), L.id, { vehicleClass: 'Senior', setup: { weightKg: 70 } }))
await after('no weight', 'own', () => a.ask(S('unweigh')))
await after('for followers', 'own', () => a.ask(S('setVisibility'), L.id, 'followers'))
await after('for nobody', 'own', () => a.ask(S('setVisibility'), L.id, 'private'))
await after('for everybody', 'own', () => a.ask(S('setVisibility'), L.id, 'public'))
await after('liked by themselves', 'own', async () => { await a.ask(S('like'), L.id, true) })
await after('and not', 'own', () => a.ask(S('like'), L.id, false))
await after('saved', 'own', () => a.ask(S('save'), L.id, true))
await after('and not', 'own', () => a.ask(S('save'), L.id, false))
await after('liked by another, which is not in it', 'own', () => d.ask(S('like'), L.id, true), false)
await after('a comment, which is not in it', 'own', () => d.ask(S('comment'), L.id, 'Well driven'), false)
await after('a quicker one', 'own', () => share(a, 58.9))
await after('a goal to beat one of them', 'own', () => db(`INSERT INTO goals (id, user_id, track_id, vehicle_class, target_s, set_at, lap_id) VALUES ('mk-${run}', '${a.id}', '${track}', 'Senior', 58, 1, '${L.id}')`))
await after('which is about another lap now', 'own', () => db(`UPDATE goals SET lap_id = NULL WHERE id = 'mk-${run}'`))
await after('or of the first again', 'own', () => db(`UPDATE goals SET lap_id = '${L.id}' WHERE id = 'mk-${run}'`))
await after('and dropped', 'own', () => a.ask(S('dropGoal'), `mk-${run}`))

// ---- the record by which their laps have their honours
const quick = await after('a quicker lap by another', 'own', () => share(b, 57))
await after('its driver keeps it to themselves', 'own', () => b.ask(S('setVisibility'), quick.id, 'private'))
await after('shows it again', 'own', () => b.ask(S('setVisibility'), quick.id, 'public'))
await after('it is hidden by staff', 'own', () => boss.ask('more/staff/hide', 'lap', quick.id, true, 'Not here'))
await after('and put back', 'own', () => boss.ask('more/staff/hide', 'lap', quick.id, false))
await after('the holder blocks them', 'own', () => b.ask(S('block'), a.h, true))
// The book of everybody does not do for them now.
const second = await after('then one quicker than theirs, slower than whom they do not see', 'own', () => share(d, 58))
await after('and that is deleted', 'own', () => d.ask(S('remove'), second.id))
// Of whoever they do not see nobody is told: they stood there alone (SRV-98).
await after('a slower one there: they are alone no more', 'own', () => share(d, 61))
await after('no block any more', 'own', () => b.ask(S('block'), a.h, false))
await after('the holder is shut out', 'own', () => boss.ask('more/staff/ban', b.h, true, 'Not here'))
await after('and let in', 'own', letIn)
await after('the record is another by a file on the disk', 'own', () => db(`UPDATE laps SET lap_time_s = 56.5 WHERE id = '${quick.id}'`))
await after('a lap of theirs that does not rank', 'own', () => share(a, 56, { visibility: 'private', vehicleClass: 'Rental' }))
await after('is measured by the first that ranks there', 'own', () => share(d, 55, { vehicleClass: 'Rental' }))

// ---- what the lines of two laps say (SRV-97): a list takes what is there, and whoever opens the lap puts it there
const mid = (v) => { const m = (Math.min(...v) + Math.max(...v)) / 2; return v.map((x) => x - m) }, bent = (s) => { const l = paced(s), n = l.t.length - 1; return { ...l, x: mid(l.x.map((x, i) => x + 3 * Math.sin((2 * Math.PI * i) / n + 1))), y: mid(l.y.map((y, i) => y + 3 * Math.sin((4 * Math.PI * i) / n + 2))) } }
await share(d, 70.1, { vehicleClass: 'Shifter', trace: bent(70.1), track: { id: track } })
const between = await share(b, 70.05, { vehicleClass: 'Shifter', trace: bent(70.05), track: { id: track } }), beat = await share(a, 70, { vehicleClass: 'Shifter', track: { id: track } })
const levelS = async () => (await look('own')).is.posts.find((p) => p.id === beat.id).honour.levelS
await after('whom they beat is another, and what the two lines say was never asked', 'own', () => b.ask(S('setVisibility'), between.id, 'private'))
ok('own: it is not said to be level', (await levelS()) === undefined)
const nobody = await as()
await after('somebody opens that lap, and it is', 'own', () => nobody.ask(S('post'), beat.id))
ok('own: it is said to be level', (await levelS()) > 0.1)
// Not taken away: another part's question may have it there again at once.
await after('they say nothing', 'own', () => db(`UPDATE laps_between SET ms = 0 WHERE '${beat.id}' IN (a_id, b_id)`))
await after('several are written at once', 'own', () => db(`INSERT INTO laps_between (a_id, b_id, ms) SELECT MIN(id, '${beat.id}'), MAX(id, '${beat.id}'), 400 FROM laps WHERE track_id = '${track}' AND vehicle_class = 'Shifter' AND id <> '${beat.id}' ON CONFLICT DO UPDATE SET ms = excluded.ms`))
const figure = async () => (await db(`SELECT CAST(own_turn AS TEXT) FROM users WHERE id = '${a.id}'`))[0][0], stood = await figure()
await db(`DELETE FROM laps_between WHERE '${beat.id}' IN (a_id, b_id)`)
ok('own: and with one that is taken away the figure is another', (await figure()) !== stood)

// ---- alone on a leaderboard (SRV-100): whoever comes there more slowly is in no history of its record
const only = await after('the only one of a class there', 'own', () => share(a, T, { track: { id: track }, vehicleClass: 'Car' })), lone = async () => (await look('own')).is.posts.find((p) => p.id === only.id).alone
ok('own: it is said to be', (await lone()) === true)
const slower = await after('somebody slower comes', 'own', () => share(b, T + 5, { track: { id: track }, vehicleClass: 'Car' }))
ok('own: it is not said any more', (await lone()) === undefined)
await after('who came blocks them', 'own', () => b.ask(S('block'), a.h, true))
ok('own: of whom they do not see nothing is told', (await lone()) === true)
const latest = await after('a third one comes, slower too', 'own', () => share(d, T + 6, { track: { id: track }, vehicleClass: 'Car' }))
ok('own: nor are they alone then', (await lone()) === undefined)
await after('that one goes', 'own', () => d.ask(S('remove'), latest.id))
await after('no block', 'own', () => b.ask(S('block'), a.h, false))
await after('and goes', 'own', () => b.ask(S('remove'), slower.id))

// ---- who they are, and the tracks
await after('another name', 'own', () => a.ask(S('updateMe'), { handle: a.h, name: 'Marked A' }))
const hers = await share(b, 50, { track: { name: `Hers ${run}` }, visibility: 'private' })
await db(`UPDATE users SET home_track_id = '${hers.track.id}' WHERE id = '${a.id}'`)
await after('a home track they do not see', 'own', async () => {}, false)
await after('and then do', 'own', () => b.ask(S('setVisibility'), hers.id, 'public'))
await after('which has another name', 'own', () => b.ask(S('renameTrack'), hers.track.id, `Hers too ${run}`))
await after('and is gone again', 'own', () => b.ask(S('setVisibility'), hers.id, 'private'))
await after('a track of theirs has another name', 'own', () => a.ask(S('renameTrack'), track, `Marked too ${run}`))

// ---- files, films, and what goes
const third = Math.round(49000 / 3) / 1000, page = (await a.ask(S('track'), track)).track
const { post: copy } = await after('a lap out of a file', 'own', () => a.ask(S('importPost'), { author: { handle: 'fileonly', name: 'Only In A File', avatarSeed: 4 }, track: { name: page.name, country: page.country, lengthM: page.lengthM, outline: page.outline }, lapTimeS: 49, sharedAt: Date.now() - 1000, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', sectorsS: [third, third, Math.round((49 - 2 * third) * 1000) / 1000], trace: paced(49) }))
await after('which goes', 'own', () => a.ask(S('remove'), copy.id))
const film = await after('one whose video is on its way', 'own', () => share(a, 59.5, { video: true }))
await after('and does not come', 'own', () => a.ask(S('setMedia'), film.id, { state: 'failed', line: 'It stopped.' }))
await after('is deleted', 'own', () => a.ask(S('remove'), film.id))
await after('whoever is named closes their account, and with it goes the record', 'own', () => b.ask('more/account/close', b.h, true))

await after('all else a lap can have, and its driver', 'own', async () => { await a.ask(S('updateMe'), { handle: a.h, name: 'Marked A', bio: 'Here', vehicleClass: 'Senior', kart: 'A kart' }); await db(`UPDATE laps SET drove_on = '2026-05-01', level_s = 0.2, open_ms = 300, poster_key = 'none', media_state = 'ready', setup = '{"tyres":"New"}', session = '{"bestN":1,"laps":[{"n":1,"timeS":60},{"n":2,"timeS":61}]}' WHERE id = '${L.id}'`) })
await after('one of the demo', 'own', () => db(`UPDATE laps SET demo = 1 WHERE id = '${L.id}'`))

// ---- nothing that comes later is forgotten
const NOT = ['likes', 'comments', 'saves', 'tele_key', 'media_at', 'open_at', 'tags'], quiet = []
for (const [col] of await db("SELECT name FROM pragma_table_info('laps')")) {
  const turn = async () => (await db(`SELECT CAST(own_turn AS TEXT) FROM users WHERE id = '${a.id}'`))[0][0], was = await turn()
  await db(`UPDATE laps SET ${col} = ${col} WHERE id = '${L.id}'`)
  if ((await turn() === was) !== NOT.includes(col)) quiet.push(col)
}
ok(`own: every column of a lap turns the mark, but ${NOT.join(', ')}`, !quiet.length)
if (quiet.length) console.log(`     ${quiet.join(', ')}: into turn_relap by a migration, or, where no list has it, in here`)
// Where somebody else's change falls between its two readings a mark comes without its key (src/marked.ts), and other parts write meanwhile: then it is asked for again.
let before = await look('own')
for (let n = 0; n < 20 && !before.v.includes('.'); n++) before = await look('own')
ok('own: a mark of another person is none', (await d.ask(K, { own: before.v })).own.is !== undefined)
ok('own: a mark from before the marks: not sent again, and a new one with it', await (async () => { for (let n = 0; n < 20; n++) { const w = await look('own'), r = w.v.includes('.') && (await a.ask(K, { own: w.v.split('.')[1] })).own; if (r && r.v === w.v && r.is === undefined) return true } return false })())

// ---- the form of the answer, by the number in src/marked.ts: with another form comes another number, or pages keep what they had over a release
const FORMS = { 2: `own.people[].avatarSeed:number own.people[].bio:string own.people[].byFile:boolean own.people[].handle:string own.people[].homeTrackId:string own.people[].id:string own.people[].kart:string own.people[].name:string own.people[].vehicleClass:string own.posts[].alone:boolean own.posts[].author:string own.posts[].caption:string own.posts[].conditions:string own.posts[].createdAt:number own.posts[].demo:boolean own.posts[].droveOn:string own.posts[].editedAt:number own.posts[].goal:string own.posts[].honour.byS:number own.posts[].honour.kind:string own.posts[].honour.levelS:number own.posts[].honour.stands:boolean own.posts[].id:string own.posts[].lapTimeS:number own.posts[].levelS:number own.posts[].likedByMe:boolean own.posts[].media.line:string own.posts[].media.posterUrl:string own.posts[].media.state:string own.posts[].mentions[].handle:string own.posts[].mentions[].user.handle:string own.posts[].mentions[].user.id:string own.posts[].mentions[].user.name:string own.posts[].openMs:number own.posts[].savedByMe:boolean own.posts[].sectorsS[]:number own.posts[].session.bestN:number own.posts[].session.laps[].n:number own.posts[].session.laps[].timeS:number own.posts[].setup.tyres:string own.posts[].setup.weightFor:string own.posts[].setup.weightKg:number own.posts[].source:string own.posts[].toRecordS:number own.posts[].track:string own.posts[].vehicleClass:string own.posts[].visibility:string own.tracks[].country:string own.tracks[].id:string own.tracks[].lengthM:number own.tracks[].name:string ties.followers[]:string ties.follows[]:string` }
const form = /const FORM = (\d+)/.exec(readFileSync(new URL('../../src/marked.ts', import.meta.url), 'utf8'))[1], known = (FORMS[form] ?? '').split(' '), is = [...fields].sort(), other = [...is.filter((f) => !known.includes(f)).map((f) => `+${f}`), ...known.filter((f) => !fields.has(f)).map((f) => `-${f}`)]
ok(`the fields of ties and own laps are those of form ${form}`, !other.length)
if (other.length) console.log(`     ${other.join(' ')}\n     Raise FORM in src/marked.ts by one, and write the fields here under that number: \n     ${is.join(' ')}`)
done()
