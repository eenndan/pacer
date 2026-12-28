// What the lines of two laps show of their two receivers, where laps have places (SRV-83.5): a leaderboard, a record, a challenge and a duel call two level by it, and no time, place or holder changes.
import { as, done, ok, sampleDrive } from '../client.mjs'

const C = 'community/', run = Date.now().toString(36), h = ['a', 'b', 'c'].map((x) => `lined_${x}${run}`), [a, b, c] = await Promise.all(h.map((x) => as(x))), nobody = await as(), given = await sampleDrive()
delete given.trace.openMs
delete given.trace.drift
const base = given.lapTimeS, mid = (v) => { const m = (Math.min(...v) + Math.max(...v)) / 2; return v.map((x) => x - m) }
/** The sample's lap in another time, by a receiver that is `m` off, here to one side and there to the other. */
const drive = (s, m) => { const l = given.trace, k = s / l.t.at(-1), speed = l.speed.map((v) => v / k), n = l.t.length - 1, off = (f) => l.t.map((_, i) => m * Math.sin((2 * Math.PI * f * i) / n + f))
  return { ...l, t: l.t.map((t, i) => (i === n ? s : Math.round(t * k * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed), x: mid(l.x.map((x, i) => x + off(1)[i])), y: mid(l.y.map((y, i) => y + off(2)[i])) } }
const share = (p, s, m, track) => p.ask('social/share', { track, lapTimeS: s, trace: drive(s, m), vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
const at = (s) => Math.round(s * 1000) / 1000, first = await share(a, base, 0, { name: `Lined ${run}` }), track = first.track.id
const near = await share(b, at(base + 0.12), 3, { id: track }), far = await share(c, at(base + 9), 3, { id: track })
const { items } = await nobody.ask('more/boards/board', track, {}, null), again = await nobody.ask('more/boards/board', track, {}, null), whole = await nobody.ask('social/leaderboard', track, {})
ok('the second is level with the first by their lines, though not by what its clock says', items[1].lined?.[0] > 0.12 && items[1].lined[0] === items[1].lined[1] && !items[1].post.levelS && !items[1].post.openMs)
ok('nothing of the first, nor of one far behind', !items[0].lined && !items[2].lined)
ok('times and places are those of before', JSON.stringify(items.map((e) => [e.rank, e.gapS, e.post.id])) === JSON.stringify(whole.map((e) => [e.rank, e.gapS, e.post.id])) && items.map((e) => e.post.id).join() === [first, near, far].map((l) => l.id).join())
ok('asked again, the same', JSON.stringify(again.items) === JSON.stringify(items))
const book = async () => (await nobody.ask('social/recordBook', track))[0].classes.find((r) => r.vehicleClass === 'Senior')
let r = await book()
ok('the record: whose it was, its margin, and level with the second', r.lap.id === first.id && r.marginS === 0.12 && r.levelS === items[1].lined[0])
const d = await a.ask(`${C}duels/askDuel`, { handle: h[1], trackId: track, vehicleClass: 'Senior', format: 'best', days: 3 })
await b.ask(`${C}duels/answerDuel`, d.id, true)
const on = await nobody.ask(`${C}duels/duel`, d.id), [g] = (await a.ask(`${C}duels/grounds`, h[1])).filter((x) => x.trackId === track)
ok('a duel of the two is as open', on.levelS === items[1].lined[0] && on.from.score === base && on.to.score === near.lapTimeS)
ok('and so is where they could have one', g.levelS === items[1].lined[0] && g.mineS === base && g.theirsS === near.lapTimeS)
const now = await share(b, at(base - 0.1), 3, { id: track })
r = await book()
ok('a record by less than the lines show: the quicker one has it, level with the one before', r.lap.id === now.id && now.honour.kind === 'record' && r.history[0].byS === 0.1 && r.history[0].levelS > 0.1)
await Promise.all([a, b, c].map((p, i) => p.ask('more/account/close', h[i], true)))
ok('gone with their drivers', !(await nobody.ask('social/recordBook')).some((x) => x.track.id === track))
done()
