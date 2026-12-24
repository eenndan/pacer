// tsx src/badges/check.ts: the badges on laps typed here (WEB-216).
import assert from 'node:assert/strict'
import type { LapPost } from '../social/contracts'
import { badgesOf, monthsDriven, regulars, running } from './earn'
const lap = (id: string, who: string, track: string, s: number, at: string, more: Partial<LapPost> = {}) => ({ id, author: { id: who }, track: { id: track, name: track }, lapTimeS: s, createdAt: new Date(at).getTime(), vehicleClass: 'Senior', conditions: 'Dry', visibility: 'public', ...more }) as LapPost
const a = [lap('1', 'a', 'q', 40, '2026-01-02T12:00'), lap('2', 'a', 'q', 39, '2026-01-09T12:00'), lap('3', 'a', 'q', 38, '2026-02-02T12:00'), lap('4', 'a', 'q', 37.5, '2026-02-03T12:00')]
assert.equal(running(a).n, 3)
assert.equal(running([...a.slice(0, 2), lap('x', 'a', 'q', 41, '2026-01-20T12:00'), a[2]!]).n, 1)   // a slower day ends the run
assert.equal(running([a[0]!, lap('y', 'a', 'q', 39, '2026-01-02T15:00')]).n, 0)                     // one day is one day
assert.equal(monthsDriven(a), 2)
assert.equal(monthsDriven([...a, lap('d', 'a', 'q', 1, '2026-05-05T12:00', { demo: true })]), 2)
const now = new Date('2026-02-10T12:00').getTime(), r = regulars([...a, lap('b1', 'b', 'q', 30, '2026-02-01T12:00'), lap('b2', 'b', 'q', 30, '2026-02-01T15:00')], now)
assert.deepEqual(r.get('q'), { who: 'a', days: 4, name: 'q' })
const got = (l: LapPost[]) => badgesOf({ id: 'a', posts: l, comments: [], now }).filter((b) => b.got).map((b) => b.kind)
assert.deepEqual(got(a), ['regular', 'running'])
assert.deepEqual(got(a.slice(0, 1)), [])   // what was deleted takes its badge with it
assert.deepEqual(got([lap('w', 'a', 'q', 50, '2026-01-02T12:00', { conditions: 'Wet' })]), ['rain'])
console.log('badges: ok')
