// tsx src/clubs/check.ts: a club's days and its week's corner, on laps typed here (WEB-256).
import assert from 'node:assert/strict'
import { bestIn, holders, keyOf, meetOf, meetsOf, placesIn, standing, weekOf, weekStart, type DayLap, type Pass } from './rules'

const lap = (id: string, who: string, on: string, s: number, more: Partial<DayLap> = {}): DayLap => ({ id, who, on, s, track: 'q', vehicleClass: 'Senior', conditions: 'Dry', ...more })
const same = [lap('1', 'a', '2026-12-20', 40), lap('2', 'a', '2026-12-20', 39), lap('3', 'b', '2026-12-20', 39.5), lap('4', 'c', '2026-12-12', 38)]
assert.deepEqual(meetsOf(same).map((m) => [m.from, m.to]), [['2026-12-20', '2026-12-20']])          // one lone lap is no meeting
assert.deepEqual(bestIn(same, meetsOf(same)[0]!).map((l) => l.id), ['2', '3'])                       // each driver's best, once
const near = [lap('1', 'a', '2026-12-20', 40), lap('2', 'b', '2026-12-15', 40), lap('3', 'b', '2026-12-10', 40), lap('4', 'c', '2026-12-01', 40)]
assert.deepEqual(meetsOf(near).map((m) => [m.from, m.to]), [['2026-12-15', '2026-12-20'], ['2026-12-01', '2026-12-10']])   // the shortest that has them all
assert.equal(meetsOf([near[0]!, lap('9', 'b', '2026-12-06', 40)]).length, 0)                         // two weeks apart is not together
assert.equal(meetsOf([near[0]!, lap('9', 'b', '2026-12-20', 40, { conditions: 'Wet' })]).length, 0)  // nor is dry beside wet
const key = keyOf(meetsOf(same)[0]!)
assert.deepEqual(meetOf(key), meetsOf(same)[0])
for (const bad of ['', 'q', key + '~x', key.replace('2026-12-20', '2026-13-40'), 'q~Senior~Dry~2026-12-20~2026-12-01']) assert.equal(meetOf(bad), null, bad)

const w = weekOf(Date.UTC(2026, 11, 24)), at = weekStart(w)
assert.equal(new Date(at).toISOString(), '2026-12-21T00:00:00.000Z')
const pass = (id: string, who: string, when: number, ms: number): Pass => ({ id, who, at: when, ms, level: 100 })
const rows = standing([pass('1', 'a', at - 5, 4300), pass('2', 'b', at - 9, 4500), pass('3', 'b', at + 5, 4350), pass('4', 'c', at + 6, 4600), pass('5', 'c', weekStart(w + 1), 4000)], w)
assert.deepEqual(rows.map((r) => [r.who, r.rank, r.gapMs, r.fresh, r.gainMs]), [['a', 1, 0, false, undefined], ['b', 2, 50, true, 150], ['c', 3, 300, true, undefined]])   // next week's lap is next week's
assert.deepEqual(holders(rows).map((r) => r.who), ['a', 'b'])                                       // 0.05 s is not told apart
assert.deepEqual(standing([], w), [])

// A club whose first laps came in the week itself: its corner stays where it is until Monday, whoever comes, and is last week's after it (SRV-42).
const now = weekOf(Date.now()), t0 = weekStart(now)
const said = (n: number, who: string, track: string, at: number) => ({ id: String(n), who, track, s: 40, on: '', vehicleClass: 'Senior', conditions: 'Dry', post: { createdAt: at, track: { id: track, name: track }, vehicleClass: 'Senior' } })
const came = [said(1, 'a', 'x', t0 + 1), said(2, 'b', 'x', t0 + 2), said(3, 'a', 'c', t0 + 3), said(4, 'b', 'c', t0 + 4), said(5, 'd', 'c', t0 + 5)]
const at2 = (laps: typeof came, week: number) => placesIn({ club: {}, laps } as unknown as Parameters<typeof placesIn>[0], week).map((p) => p.track)
assert.deepEqual([at2(came.slice(0, 1), now), at2(came.slice(0, 2), now), at2(came, now)], [[], ['x'], ['x']])
const before = came.map((l) => ({ ...l, post: { ...l.post, createdAt: l.post.createdAt - 7 * 864e5 } }))
assert.deepEqual([at2(before, now - 1), at2(before, now), at2(before, now - 2)], [['x'], ['c', 'x'], []])
console.log('clubs: ok')

// The places of a day (SRV-101): two of one time have one place, and the next is not moved up for it. Which are too near is asked of neighbours alone.
import { nearPairs, placesOf } from './order'
const timed = (...all: number[]) => all.map((lapTimeS, i) => ({ id: `${i}`, lapTimeS, trace: null }) as unknown as Parameters<typeof nearPairs>[0][number])
assert.deepEqual(placesOf(timed(32.5, 32.5, 32.6, 32.6004, 32.7)), [1, 1, 3, 3, 5])
assert.deepEqual(nearPairs(timed(32.5, 32.52, 33, 33.05)).map((p) => p.map((x) => x.id)), [['0', '1'], ['2', '3']])
console.log('clubs, places: ok')
