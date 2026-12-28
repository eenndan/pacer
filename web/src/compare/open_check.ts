// How far a lap's time is known, as it goes with the lap (SRV-34): what is kept, what is refused, what is level by it, and that nobody gains a place, a record or a duel by saying it.
import { levelIn, aheadOf } from '../duels/score'
import { judge, stand, unsure } from '../store/pbMark'
import type { PbRow } from '../store/pbs'
import { traceHolds } from '../social/checks'
import { checkLap } from '../social/lapCheck'
import type { LapPost, LapTrace } from '../social/contracts'
import { honoursOf } from '../social/maths'
import { toldOf } from '../social/win'
import { type Timed, asked, isLevel, lapLevel, ownLevel, placeFor as placeFor_, placeLevel as placeLevel_ } from './level'

/** Two whose lines say nothing. */
type At = Timed & { lapTimeS: number }
const placeLevel = (a: At, b: At): number => placeLevel_(a, b, 0), placeFor = (a: At, b: At): { levelS?: number } => placeFor_(a, b, 0)

let held = 0
const bad: string[] = [], ok = (what: string, is: boolean): void => { if (is) held++; else { bad.push(what); console.error(`FAIL ${what}`) } }
const N = 201, at = (f: (q: number) => number): number[] => Array.from({ length: N }, (_, i) => f(i / (N - 1))), S = 50
const line = (openMs?: number): LapTrace => ({ lengthM: 2 * Math.PI * 100, t: at((q) => q * S), speed: at(() => 12.5), x: at((q) => 100 * Math.cos(2 * Math.PI * q)), y: at((q) => 100 * Math.sin(2 * Math.PI * q)), minSpeed: 12.5, maxSpeed: 12.5, ...(openMs === undefined ? {} : { openMs }) })
const lap = (lapTimeS: number, openMs?: number) => ({ lapTimeS, ...(openMs ? { openMs } : {}) })

// What may be said of it: whole ms, 1 to 2000.
for (const v of [1, 400, 2000]) ok(`${v} ms is held`, traceHolds(line(v), S))
for (const v of [0, -5, 1.5, 2001, 1e9, NaN, Infinity, '400', null, true, [400], {}]) ok(`${JSON.stringify(v)} is refused`, !traceHolds({ ...line(), openMs: v } as unknown as LapTrace, S))
const file = (openMs: unknown) => ({ author: { handle: 'bo', name: 'Bo', avatarSeed: 1 }, track: { name: 'Bowl', country: '', lengthM: line().lengthM, outline: line().x.slice(0, -1).map((x, i) => [x, line().y[i]]) }, lapTimeS: S, sharedAt: Date.UTC(2026, 5, 1), vehicleClass: 'Senior', conditions: 'Dry', visibility: 'public', caption: '', trace: { ...line(), ...(openMs === undefined ? {} : { openMs }) } })
const reads = (openMs: unknown): number | undefined | 'refused' => { try { return checkLap(file(openMs), 'x').trace.openMs } catch { return 'refused' } }
ok('a file brings it', reads(400) === 400 && reads(undefined) === undefined)
ok('a file with a wrong one is refused', [0, 2001, 1.5, '400', null].every((v) => reads(v) === 'refused'))

// An old lap, without it: as it was.
ok('nothing is kept of a lap that says nothing', !Object.keys(asked(line())).length && asked(line(400)).openMs === 400)
ok('0.07 s between two that say nothing', lapLevel(lap(50), lap(51)) === 0.07 && placeLevel(lap(50), lap(51)) === 0.07 && ownLevel(lap(50), lap(51)) === 0)
// Two that are looked at side by side: either one leaves it open.
ok('either side', lapLevel(lap(50, 400), lap(50.2)) === 0.4 && lapLevel(lap(50), lap(50.2, 400)) === 0.4)

// Places: what a page says of its lap takes from that lap's lead, and never lifts it to a quicker one.
for (let a = 0; a <= 1000; a += 50) for (const open of [100, 400, 2000]) {
  const other = lap(50.5), mine = 50 + a / 1000, was = isLevel(mine - 50.5, placeLevel(lap(mine), other)), now = isLevel(mine - 50.5, placeLevel(lap(mine, open), other))
  ok(`a lap ${Math.round(mine * 1000 - 50500)} ms from another, ${open} ms open`, mine < 50.5 ? now || !was : now === was)
}
for (const x of [50, 50.3, 50.5]) for (const y of [50, 50.3, 50.5]) for (const open of [100, 400, 2000]) {
  const win = (l: { lapTimeS: number }) => aheadOf('best', [l.lapTimeS, y], levelIn('best', [l, lap(y)], [null, null])), was = win(lap(x)), now = win(lap(x, open))
  ok(`a duel at ${x} to ${y}`, now === was || (was === 'from' && now === 'level'))
  const by = (l: { lapTimeS: number }) => { const g = [51 - l.lapTimeS, 51 - y] as [number, number]; return aheadOf('improved', g, levelIn('improved', [l, lap(y)], [lap(51), lap(51)])) }
  ok(`a duel of gains, ${x} to ${y}`, by(lap(x, open)) === by(lap(x)) || (by(lap(x)) === 'from' && by(lap(x, open)) === 'level'))
}
const post = (id: string, who: string, s: number, n: number, openMs?: number): LapPost => ({ id, author: { id: who }, track: { id: 't' }, vehicleClass: 'Senior', visibility: 'public', createdAt: n, lapTimeS: s, trace: line(openMs), ...(openMs ? { openMs } : {}) } as unknown as LapPost)
const book = (openMs?: number, slow?: number) => honoursOf([post('a', 'anna', 50.3, 1, slow), post('b', 'bo', 50, 2, openMs)]).honours
ok('the quicker lap holds the record, level or not', book().get('b')?.kind === 'record' && book(400).get('b')?.kind === 'record' && !!book(400).get('b')?.stands && !book(400).get('a')?.stands)
ok('level is said where its own time is open, not where the beaten one says so', book(400).get('b')?.levelS === 0.4 && book().get('b')?.levelS === undefined && book(undefined, 2000).get('b')?.levelS === undefined)
ok('and a slower one makes no record', !honoursOf([post('a', 'anna', 50, 1), post('b', 'bo', 50.01, 2, 2000)]).honours.get('b'))
ok('the field is absent at 0.07 s', !('levelS' in placeFor(lap(50), lap(51, 2000))))

// Personal bests: one that is not sure is one, without its hundredths.
const row = (timeS: number, n: number, openMs?: number): PbRow => ({ key: `GX01000${n}`, timeS, startMs: Date.UTC(2026, 5, 1 + n, 12), way: 1, laps: 9, ...(openMs ? { openMs } : {}) }), was = row(50.3, 1)
const mark = (me: PbRow, ...rows: PbRow[]) => judge([...rows, me], me)
ok('a sure one', / · −0\.30 s vs /.test(mark(row(50, 2), was)) && !unsure(stand([was, row(50, 2)], row(50, 2))!))
ok('one that is not', /^NEW PB vs \d+ \w+$/.test(mark(row(50, 2, 400), was)) && /^NEW PB vs /.test(mark(row(50, 2), row(50.3, 1, 400))) && unsure(stand([was, row(50, 2, 400)], row(50, 2, 400))!))
ok('one far enough all the same', / · −0\.30 s/.test(mark(row(50, 2, 200), was)))
ok('under 0.07 s: none, whatever is open', mark(row(50.25, 2, 400), was) === '')
ok('a slower one within it is level', stand([was, row(50.5, 2, 400)], row(50.5, 2, 400))!.kind === 'level' && stand([was, row(50.5, 2)], row(50.5, 2))!.kind === 'behind')

// As it is posted.
const told = (s: number, open?: number) => toldOf({ ...post('n', 'me', s, 3, open), honour: { kind: 'best', byS: 0.3, stands: true } }, { best: post('o', 'me', 50.3, 1), rank: 2, drivers: 3 } as never)
ok('a best with its gain', told(50).text.startsWith('0.300 s quicker') && told(50).won)
ok('a best by less than is known', told(50, 400).won && !/\d/.test(told(50, 400).text))
ok('a slower one within it is level, not praised', !told(50.5, 400).won && told(50.5, 400).text.includes('too close for GPS'))
console.log(`open: ${held} hold`)
if (bad.length) { console.error(`${bad.length} failed`); process.exit(1) }
