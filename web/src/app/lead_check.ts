// SRV-100: whether a recording's first page sends the driver the right way: `npm run check -- lead`. 180 made-up drivers with ONE known fault each, or none
// (scripts/faults/make_faults.py: written as GoPro files, read by the real demuxer and analysis, scripts/faults/read.mts), on three tracks that no rule of lead.ts was set
// on. Counted: the right corner, a wrong one, silence; and whether what it is told to do would mend what it does. Wrong advice is worse than none, so that is held closest.
import { readFileSync } from 'node:fs'
import type { Session } from '../contracts'
import { firstOf, type Row, startsOf, whyOf } from './lead'

let failed = 0, held = 0
const is = (got: unknown, want: unknown, what: string) => { held++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`lead: ${what}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`) } }
const most = (got: number, limit: number, what: string) => { held++; if (got > limit) { failed++; console.error(`lead: ${what}: ${got}, at most ${limit}`) } }

interface Case { id: string; fault: number; size: number; corner: number | null; rows: Row[]; crn: Record<string, [number, [number, number, number] | null]>; exit: string; trend: [string, string] | null }
const FAULTS = ['', 'brakes early', 'brakes softly', 'turns in late', 'too slow at the apex', 'late on the throttle', 'coasts', 'uneven', 'tired at the end', 'one bad lap', 'nothing to mend']
const page = (c: Pick<Case, 'crn' | 'exit' | 'trend'>): Session => ({ stats: { corners: Object.keys(c.crn).map((n) => ({ n: Number(n) })), cellTip: { crn: Object.values(c.crn).map(([half, thirds]) => [0, 0, half, 0, null, thirds]) },
  straights: { note: c.exit }, pace: { rows: c.trend ? [{ caption: c.trend[0], value: c.trend[1] }] : [] } } }) as unknown as Session
// Which words mend which fault, and which neither mend nor harm; any others send the driver to do another thing. Written down before a result was looked at,
// but for the last three, which are lead.ts's own.
type Told = 'brake' | 'apex' | 'throttle' | 'line' | 'same' | 'none' | 'wait' | 'roll' | 'exit'
const TOLD: readonly (readonly [string, Told])[] = [['You are off both pedals', 'wait'], ['You are still on the brakes', 'roll'], ['You usually leave it', 'exit'], ['Your passes here differ', 'same'], ['Carry more apex speed', 'apex'], ['Brake later', 'brake'],
  ['Get back on the throttle', 'throttle'], ["Take your best lap's line", 'line'], ['You lose it a little everywhere', 'none']]
const MENDS: Record<number, Told[]> = { 1: ['brake', 'wait'], 2: ['brake', 'wait'], 3: ['line', 'apex', 'roll'], 4: ['apex', 'roll'], 5: ['throttle', 'exit'], 6: ['throttle', 'wait'], 7: ['same'] }
const IDLE: Record<number, Told[]> = { 1: ['same', 'none'], 2: ['same', 'none', 'roll'], 3: ['same', 'none', 'exit'], 4: ['brake', 'same', 'none', 'exit'], 5: ['line', 'same', 'none', 'roll'], 6: ['brake', 'apex', 'same', 'none', 'roll', 'exit'], 7: ['apex', 'none', 'roll', 'exit'] }

const all = JSON.parse(readFileSync(new URL('../../scripts/faults/fresh.json', import.meta.url), 'utf8')) as Case[], n: Record<string, number> = {}, by: Record<string, number>[] = FAULTS.map(() => ({}))
for (const c of all) {
  const { lead, fades } = firstOf(page(c), c.rows), told = lead && TOLD.find(([w]) => lead.why.startsWith(w))?.[1], count = (k: string) => { by[c.fault]![k] = (by[c.fault]![k] ?? 0) + 1; n[k] = (n[k] ?? 0) + 1 }
  if (lead && !told) is(lead.why, 'words this check knows', c.id)
  if (fades) count(c.fault === 8 ? 'fades' : 'fades, and does not')
  if (c.fault > 7) count(lead ? 'named for nothing' : 'rightly silent')
  else if (!lead) count('silent')
  else if (lead.n !== c.corner) count('wrong')
  else { count('right'); count(MENDS[c.fault]!.includes(told!) ? 'mends' : IDLE[c.fault]!.includes(told!) ? 'idle' : 'harms') }
}
console.log(`lead: ${'the driver'.padEnd(22)}right wrong silent | what it is told: mends, does nothing, harms`)
for (let f = 1; f <= 10; f++) { const g = (k: string) => String(by[f]![k] ?? 0).padStart(5); console.log(`lead: ${FAULTS[f]!.padEnd(22)}${f > 7 ? `rightly silent ${g('rightly silent')}, a corner named ${g('named for nothing')}${f === 8 ? `, the fade named ${g('fades')}` : ''}` : `${g('right')} ${g('wrong')} ${g('silent')}  |${g('mends')} ${g('idle')} ${g('harms')}`}`) }
is(all.length, 180, 'the drivers are all there')
// Before lead.ts it was 30, 14 and 36 of the same drivers, with 80 right.
most(n.wrong ?? 0, 4, 'another corner than the one that costs'); most(n.harms ?? 0, 1, 'told what would not mend it'); most(n['named for nothing'] ?? 0, 7, 'a corner named where there is nothing to mend')
most(n['fades, and does not'] ?? 0, 0, 'called tired and is not'); most(78 - (n.right ?? 0), 0, 'fewer than 78 right corners, by'); most(6 - (n.fades ?? 0), 0, 'fewer than 6 of the tired told so, by')

// the words, one by one
const row = (why: string, lost = '+0.20 s'): Row => [5, lost, '1 of 12 laps', why, 1], none = { crn: {}, exit: '', trend: null }
is(whyOf(row('back to throttle sooner (~0.90 s longer coasting), and it carries to entry. It is to your second-quickest pass here, level with your best lap (within 0.07 s).'), null, null),
  'You are off both pedals ~0.90 s longer on the way in than on your best lap. Brake later, and go from the brake to the throttle without a wait.', 'coasting before the corner is braking early')
is(whyOf(row('back to throttle sooner (~0.60 s longer coasting) — most of it on exit'), [0.01, 0.03, 0.2], 0.05), 'Get back on the throttle sooner (~0.60 s longer off both pedals) — most of it on exit.', 'and after it, being late on the throttle')
is(whyOf(row('brake later / shorter (~0.68 s longer on the brakes) — most of it on entry'), [0.11, 0.03, 0.01], 0.05), 'Brake later, or for less long: you are on the brakes ~0.68 s longer than on your best lap — most of it on entry.', 'braking softly stays so')
is(whyOf(row('brake later / shorter (~1.22 s longer on the brakes), and it carries to exit'), [0, 0.07, 0.2], 0.19), 'You are still on the brakes in the corner, ~1.22 s longer than on your best lap, and the time goes on the way out. Be done with the brakes sooner, and let the kart roll.', 'on the brakes where it does not pay: no later still')
is(whyOf(row('carry more apex speed (−5.0 km/h)', '+0.49 s'), [0.1, 0.3, 0.2], 0.73).slice(0, 88), 'Your passes here differ a lot: the middle half of them are spread over 0.73 s. Get the g', 'an uneven corner')
is(firstOf(page(none), [row('carry more apex speed (−1.6 km/h)', '+0.08 s')]).none, 'No corner stands out. The most you lose is 0.08 s, in corner 5: one lucky lap makes as much.', 'too small to start with, and said')
is(firstOf(page(none), []), { lead: null, fades: '', none: '' }, 'nothing known of corners, nothing said')
const note = "Slow exit costing the most: C4. Your usual exit is 7.0 km/h under your best lap's, and the C4 → C5 straight after it takes 0.31 s longer than its best."
is([firstOf(page({ ...none, exit: note }), [row('x')]).lead?.n, firstOf(page({ ...none, exit: note }), [row('x', '+0.40 s')]).lead?.n], [4, 5], 'a slow way out leads where it costs more, and not where it does not')
is(firstOf(page({ ...none, exit: note.replace('7.0', '0.6') }), []).lead, null, 'one GPS cannot tell leads nothing')
is(firstOf(page({ ...none, trend: ['trend · fading', '+0.05 s/lap'] }), []).fades, '0.05 s', 'slower and slower')
is(startsOf(firstOf(page(none), [row('x'), [7, '+0.08 s', '', '', 1], [2, '+0.12 s', '', '', 1]]), [row('x'), [7, '+0.08 s', '', '', 1], [2, '+0.12 s', '', '', 1]], [5, 2, 7]), [5, 2], 'none under the floor is put into focus')
console.log(failed ? `lead: ${failed} of ${held} failed` : `lead: ${held} hold`)
process.exit(failed ? 1 : 0)
