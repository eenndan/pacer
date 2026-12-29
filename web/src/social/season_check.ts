// SRV-100: a season in the library (`npm run check -- season`). What is typed finds the day and no other; and where the kept laps run out of room, one's own best at each track gives its up last.
import { type SessionRecord, bests, uncache } from '../store/sessions'
import { finds } from './libraryWork'

let held = 0, failed = 0
const is = (a: unknown, b: unknown, what: string): void => { if (JSON.stringify(a) === JSON.stringify(b)) held++; else { failed++; console.error(`season: ${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`) } }

const t = 'GX0190 GX0190 Ben Hollow Mill Aug 30, 2026 August 30 GX010190.MP4'
for (const [typed, yes] of [['', true], ['30 August', true], ['aug 30,', true], ['30. august 2026', true], ['9 august', false], ['aug 3', false], ['19', false], ['0190', true], ['hollow ben', true], ['12 laps', true], ['2 laps', false], ['mill 12 laps', true], ['lap', false]] as const) is(finds(typed)(t, 12), yes, `"${typed}"`)

const rec = (id: string, savedAt: number, fastestS: number, more: Partial<SessionRecord> = {}): SessionRecord => ({ id, savedAt, fastestS, track: 'A', provisional: false, cached: true, ...more }) as SessionRecord
const all = [rec('best', 1, 40), rec('friend', 2, 39, { driver: 'Ben' }), rec('guess', 3, 38, { provisional: true }), rec('torn', 4, 37, { sum: { idealS: null, trust: 'dropout', way: 0 } }), rec('b', 5, 50, { track: 'B' }), rec('new', 6, 41), rec('newer', 7, 42), rec('nowhere', 8, 30, { track: null })]
is([...bests(all)].sort(), ['b', 'best'], 'the bests')
const gone = (keep: number): string[] => uncache(all, keep, 'newer').flatMap((w) => (w.store === 'cache' ? [w.del as string] : []))
is(gone(4), ['torn', 'guess', 'friend'], 'with room for four beside the open one')
is(gone(1), ['best', 'nowhere', 'new', 'torn', 'guess', 'friend'], 'with room for one')
is(gone(0).length, 7, 'with none the bests go too')
console.log(`season: ${held} held, ${failed} failed`)
process.exit(failed ? 1 : 0)
