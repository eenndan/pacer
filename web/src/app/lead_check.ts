// SRV-100: whether a recording's first page sends the driver the right way: `npm run check -- lead`. 180 made-up drivers with ONE known fault each, or none
// (scripts/faults/make_faults.py: written as GoPro files, read by the real demuxer and analysis, scripts/faults/read.mts), on three tracks that no rule of lead.ts was set
// on. Counted: the right corner, a wrong one, silence; and whether what it is told to do would mend what it does. Wrong advice is worse than none, so that is held closest.
// The limits are what was counted, so that it gets no worse; they are no promise for a real driver. Twice over: with the thirds and spreads, and as the page is for the moment
// before the worker's late message brings them.
import { readFileSync } from 'node:fs'
import type { Session } from '../contracts'
import { firstOf, usually, type Row, startsOf, straightsSays, whyOf, MORE, NONE } from './lead'

let failed = 0, held = 0
const is = (got: unknown, want: unknown, what: string) => { held++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`lead: ${what}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`) } }
const most = (got: number, limit: number, what: string) => { held++; if (got > limit) { failed++; console.error(`lead: ${what}: ${got}, at most ${limit}`) } }

interface Case { id: string; fault: number; size: number; corner: number | null; rows: Row[]; crn: Record<string, [number, [number, number, number] | null]>; exit: string; trend: [string, string] | null; habits?: Record<string, [number, number, number]> }
const FAULTS = ['', 'brakes early', 'brakes softly', 'turns in late', 'too slow at the apex', 'late on the throttle', 'coasts', 'uneven', 'tired at the end', 'one bad lap', 'nothing to mend']
const page = (c: Pick<Case, 'crn' | 'exit' | 'trend' | 'habits'>): Session => ({ coaching: { page: { habits: c.habits } }, stats: { corners: Object.keys(c.crn).map((n) => ({ n: Number(n) })), cellTip: { crn: Object.values(c.crn).map(([half, thirds]) => [0, 0, half, 0, null, thirds]) },
  straights: { note: c.exit }, pace: { rows: c.trend ? [{ caption: c.trend[0], value: c.trend[1] }] : [] } } }) as unknown as Session
// Which words mend which fault, and which neither mend nor harm; any others send the driver to do another thing. Written down before a result was looked at,
// but for the last three, which are lead.ts's own.
type Told = 'brake' | 'apex' | 'throttle' | 'line' | 'same' | 'none' | 'wait' | 'roll' | 'exit'
// SRV-103: with the brakes named first it is still told to carry more speed.
const CARRY = 'Carry more speed there.'
const TOLD: readonly (readonly [string, Told])[] = [['You are off both pedals here', 'none'], ['You are on the brakes here', 'none'], ['You are off both pedals', 'wait'], ['You are still on the brakes', 'roll'], ['You usually leave it', 'exit'], ['Your passes here differ', 'same'], ['Carry ', 'apex'], ['Brake later', 'brake'],
  ['Get back on the throttle', 'throttle'], ["Take your best lap's line", 'line'], ['You lose it a little everywhere', 'none']]
const MENDS: Record<number, Told[]> = { 1: ['brake', 'wait'], 2: ['brake', 'wait'], 3: ['line', 'apex', 'roll'], 4: ['apex', 'roll'], 5: ['throttle', 'exit'], 6: ['throttle', 'wait'], 7: ['same'] }
const IDLE: Record<number, Told[]> = { 1: ['same', 'none'], 2: ['same', 'none', 'roll'], 3: ['same', 'none', 'exit'], 4: ['brake', 'same', 'none', 'exit'], 5: ['line', 'same', 'none', 'roll'], 6: ['brake', 'apex', 'same', 'none', 'roll', 'exit'], 7: ['apex', 'none', 'roll', 'exit'] }

const all = JSON.parse(readFileSync(new URL('../../scripts/faults/last.json', import.meta.url), 'utf8')) as Case[]
function count(cases: readonly Case[]): [Record<string, number>, Record<string, number>[]] {
  const n: Record<string, number> = {}, by: Record<string, number>[] = FAULTS.map(() => ({}))
  for (const c of cases) {
    const { lead, fades } = firstOf(page(c), c.rows), told = lead && (lead.why.endsWith(CARRY) ? 'apex' : TOLD.find(([w]) => lead.why.startsWith(w))?.[1]), one = (k: string) => { by[c.fault]![k] = (by[c.fault]![k] ?? 0) + 1; n[k] = (n[k] ?? 0) + 1 }
    if (lead && !told) is(lead.why, 'words this check knows', c.id)
    if (fades) one(c.fault === 8 ? 'fades' : 'fades, and does not')
    if (c.fault > 7) one(lead ? 'named for nothing' : 'rightly silent')
    else if (!lead) one('silent')
    else if (lead.n !== c.corner) one('wrong')
    else { one('right'); one(MENDS[c.fault]!.includes(told!) ? 'mends' : IDLE[c.fault]!.includes(told!) ? 'idle' : 'harms') }
  }
  return [n, by]
}
const [n, by] = count(all), [soon] = count(all.map((c) => ({ ...c, crn: Object.fromEntries(Object.keys(c.crn).map((k) => [k, [null, null]])) as unknown as Case['crn'], trend: null })))
console.log(`lead: ${'the driver'.padEnd(22)}right wrong silent | what it is told: mends, does nothing, harms`)
for (let f = 1; f <= 10; f++) { const g = (k: string) => String(by[f]![k] ?? 0).padStart(5); console.log(`lead: ${FAULTS[f]!.padEnd(22)}${f > 7 ? `rightly silent ${g('rightly silent')}, a corner named ${g('named for nothing')}${f === 8 ? `, the fade named ${g('fades')}` : ''}` : `${g('right')} ${g('wrong')} ${g('silent')}  |${g('mends')} ${g('idle')} ${g('harms')}`}`) }
is(all.length, 180, 'the drivers are all there')
// One more than on the day `last` was opened: the straight to the start line had been left out by mistake, which no count of these showed.
// Said as before lead.ts, of the same drivers: 80 right, 34 wrong; 38 told what mends it, 20 what would not; 39 of 54 with nothing to mend sent to a corner.
for (const [when, k] of [['', n], [' before the late message', soon]] as const) {
  most(k.wrong ?? 0, 9, `another corner than the one that costs${when}`); most(k.harms ?? 0, 2, `told what would not mend it${when}`); most(k['named for nothing'] ?? 0, 7, `a corner named where there is nothing to mend${when}`)
  most(81 - (k.right ?? 0), 0, `fewer than 81 right corners${when}, by`)
}
most(67 - (n.mends ?? 0), 0, 'fewer than 67 told what mends it, by'); most(n['fades, and does not'] ?? 0, 1, 'called tired and is not'); most(8 - (n.fades ?? 0), 0, 'fewer than 8 of the tired told so, by')

// the words, one by one
const row = (why: string, lost = '+0.20 s'): Row => [5, lost, '1 of 12 laps', why, 1], none = { crn: {}, exit: '', trend: null }
is(whyOf(row('back to throttle sooner (~0.90 s longer coasting), and it carries to entry. It is to your second-quickest pass here, level with your best lap (within 0.07 s).'), null, null),
  'You are off both pedals ~0.90 s longer on the way in than on your best lap. Brake later, and go from the brake to the throttle without a wait.', 'coasting before the corner is braking early')
is(whyOf(row('back to throttle sooner (~0.60 s longer coasting) — most of it on exit'), [0.01, 0.03, 0.2], 0.05), 'Get back on the throttle sooner (~0.60 s longer off both pedals) — most of it on exit.', 'and after it, being late on the throttle')
is(whyOf(row('brake later / shorter (~0.68 s longer on the brakes) — most of it on entry'), [0.11, 0.03, 0.01], 0.05), 'Brake later, or for less long: you are on the brakes ~0.68 s longer than on your best lap — most of it on entry.', 'braking softly stays so')
is(whyOf(row('brake later / shorter (~1.22 s longer on the brakes), and it carries to exit'), [0, 0.07, 0.2], 0.19), 'You are still on the brakes in the corner, ~1.22 s longer than on your best lap, and the time goes on the way out. Be done with the brakes sooner, and let the kart roll.', 'on the brakes where it does not pay: no later still')
const carry = row('carry more apex speed (−9.4 km/h)')
is(whyOf(carry, [-0.01, 0.09, 0.19], 0.1, [9.4, 0.85, 0]), 'You are still on the brakes in the corner, ~0.85 s longer than on your best lap, and 9 km/h slower at the slowest point. Be done with the brakes sooner, and let the kart roll.', 'the brakes are why it is slow: they lead, the speed follows')
is(whyOf(carry, [0.06, 0.19, 0.1], 0.1, [9.4, 0.35, 0]), 'You are on the brakes here ~0.35 s longer than on your best lap, and 9 km/h slower at the slowest point. Carry more speed there.', 'where some is lost on the way in too, what is measured and the advice as it was')
is(whyOf(carry, [0.06, 0.19, 0.1], 0.1, [9.4, 0.25, 0]), 'Carry 9 km/h more at the slowest point.', 'no longer on them than somebody who is only too slow')
const early = 'Brake later, or for less long: you are on the brakes ~0.60 s longer than on your best lap, and 9 km/h slower at the slowest point.', only = 'You are on the brakes here ~0.60 s longer than on your best lap, and 9 km/h slower at the slowest point.'
is([whyOf(carry, [0.17, 0.05, 0.02], 0.1, [9.4, 0.6, 0]), whyOf(row(`${carry[3]}\nBraking earlier went with quicker passes here (12 laps)`), [0.17, 0.05, 0.02], 0.1, [9.4, 0.6, 0]), whyOf(carry, [0, 0.1, 0.2], 0.1, [9.4, 0.6, 0.6])], [early, `${only} Carry more speed there.`, `${only} Carry more speed there.`], 'lost on the way in; against what the laps say; and off both pedals as long')
is([whyOf(carry, null, 0.1, [9.4, 0.6, 0]), whyOf(row(`${carry[3]}, and it carries to exit`), null, 0.1, [9.4, 0.6, 0]).slice(0, 27)], [only, 'You are still on the brakes'], 'before the thirds are there nothing is told that they turn round')
is(whyOf(row('carry more apex speed (−5.0 km/h)', '+0.49 s'), [0.1, 0.3, 0.2], 0.73).slice(0, 88), 'Your passes here differ a lot: the middle half of them are spread over 0.73 s. Get the g', 'an uneven corner')
is(firstOf(page(none), [row('carry more apex speed (−1.6 km/h)', '+0.08 s')]).none, `${NONE} The most you lose is 0.08 s, in corner 5: one lucky lap makes as much. ${MORE}`, 'too small to start with, and said')
// SRV-100: where a usual lap loses, though no corner is weak
const even = (...c5: number[]) => ({ summary: { fastestN: 1, spreadS: 0.2 }, corners: { list: [{ n: 4 }, { n: 5 }] }, laps: [2, ...c5].map((timeS, i) => ({ n: i + 1, clean: true, corners: [{ timeS: 3 + (i ? 0.02 : 0) }, { timeS }] })) }) as never
const uoff = 'Your usual lap is 0.20 s off your best, '
is(['2.06,2.05,2.07,2.06', '2.15,2.14,2.15,2.16', '2.15,2.14,2.05,2.16', '2.02,2.02,2.02,2.02'].map((t) => { const { says, at } = usually(even(...t.split(',').map(Number)))!; return { says, at } }), [{ says: `${uoff}the most in corner 5: 0.06 s. One lucky lap makes as much. `, at: [5] },
  { says: `${uoff}the most in corner 5: 0.15 s. No other lap came near your best there, so it may have been luck. `, at: [5] }, { says: `${uoff}the most in corner 5: 0.15 s. On 1 other lap you came near your best there. `, at: [5] }, { says: `${uoff}with no corner to name. `, at: [] }], 'where it goes')
is([usually(even(2.1)), usually(page(none))], [null, null], 'too few laps, or none')
is(firstOf(page(none), []), { lead: null, fades: '', none: '' }, 'nothing known of corners, nothing said')
const note = "Slow exit costing the most: C4. Your usual exit is 7.0 km/h under your best lap's, and the C4 → C5 straight after it takes 0.31 s longer than its best."
is([firstOf(page({ ...none, exit: note }), [row('x')]).lead?.n, firstOf(page({ ...none, exit: note }), [row('x', '+0.40 s')]).lead?.n], [4, 5], 'a slow way out leads where it costs more, and not where it does not')
is(firstOf(page({ ...none, exit: note.replace('7.0', '0.6') }), []).lead, null, 'one GPS cannot tell leads nothing')
is(firstOf(page({ ...none, trend: ['trend · fading', '+0.05 s/lap'] }), []).fades, '0.05 s', 'slower and slower')
// what the second reader of this found
const off = (n: number, lost: string, why: string): Row => [n, lost, '1 of 12 laps', why, 0], says = (rows: Row[], c: Parameters<typeof page>[0] = none) => { const f = firstOf(page(c), rows); return f.lead ? [f.lead.n, f.lead.why.slice(0, 27)] : f.none }
const once = off(1, '+0.35 s', 'Not ranked: only your best lap has been this quick here, and your typical pass is within 0.07 s of your next-quickest, so there is no repeatable target to aim at.')
is(says([[2, '+0.09 s', '', 'carry more apex speed (−1.6 km/h)', 1], once]), `${NONE} Once, on your best lap, you were 0.35 s quicker than usual in corner 1; no other lap came near that. ${MORE}`, 'a corner it does not rank lost the most')
is(says([off(1, '+0.30 s', 'Not ranked: the 0.30 s on offer is inside your own lap-to-lap spread here — the middle half of your laps spans 0.83 s.')]), [1, 'Your passes here differ a lo'.slice(0, 27)], 'one left out for its spread is the uneven one')
is(says([off(1, '+0.30 s', 'Not ranked: only 2 clean laps could be matched on track through this corner — too few to call.')]), 'You usually lose 0.30 s in corner 1, but too few laps could be followed there to say why.', 'too few laps')
const brakes = 'brake later / shorter (~0.42 s longer on the brakes)', on = 'You are on the brakes here ~0.42 s longer than on your best lap.'
is([[0.077, 0.085, 0.047], [0.085, 0.077, 0.047]].map((of) => whyOf(row(brakes), of as [number, number, number], 0.05)), [on, on], '8 ms turn no advice round')
is(whyOf(row(`${brakes}\nBraking later went with quicker passes here (20 laps)`), [0.02, 0.03, 0.09], 0.05), on, 'nor is one given against what the laps say')
is(whyOf(row('back to throttle sooner (~0.90 s longer coasting)\nBraking earlier went with quicker passes here (20 laps)'), [0.2, 0.02, 0.01], 0.05), 'You are off both pedals ~0.90 s longer on the way in than on your best lap. Go from the brake to the throttle without a wait.', 'nor "brake later" where earlier was quicker')
is(firstOf({ ...page({ ...none, exit: note }), laps: [{ clean: true }, { clean: true }] } as unknown as Session, []).lead, null, 'a slow way out over two laps is none')
is(says([[5, '+0.17 s', '', 'back to throttle sooner (~1.80 s longer coasting), and it carries to entry', 1]], { ...none, exit: note.replace('7.0', '3.4') }), [5, 'You are off both pedals ~1.8'.slice(0, 27)], 'braking early for a corner is not the way out of the one before')
is(firstOf(page({ ...none, exit: note.replace('7.0', '2.1') }), []).lead, null, 'nor is a straight lost by 2 km/h')
{ // One corner driven right once, and the straight after it with it: 0.13 s stood over 0.38 s of the same corner, and Compare said 0.50 (SRV-100).
  const n = Number(/most: C(\d+)/.exec(note)![1]), s = Number(/takes ([\d.]+) s/.exec(note)![1]), f = (lost: string) => firstOf(page({ ...none, exit: note }), [[n, lost, once[2], once[3], 0]]).lead
  is([f('+0.20 s')?.lost, f('+0.20 s')?.whole, f('+0.20 s')?.n, f('+0.08 s')?.whole], [`${(s + 0.2).toFixed(2)} s`, true, n, undefined], 'what is lost in a corner and after it is one figure, where both are worth naming')
}
is(says([], { ...none, exit: "Slow exit costing the most: C7. Your usual exit is 8.0 km/h under your best lap's, and the C7 → S/F straight after it takes 0.35 s longer than its best." }), [7, 'You usually leave it 8 km/h'], 'the straight to the line has no corner at its end')
is(straightsSays(`${note} C4 is also where the Coaching tab starts.`, firstOf(page(none), [[4, '+0.08 s', '', 'x', 1]])), note, 'nor to one Coaching no longer starts with')
const long = `${note} The Coaching tab starts with C5: it ranks the time lost inside the corners, and a straight is outside every corner.`
is([straightsSays(long, firstOf(page({ ...none, exit: note }), [row('x')])), straightsSays(long, firstOf(page(none), [row('x')]))], [note, long], 'Stats does not send to where Coaching no longer starts')
is(startsOf(firstOf(page({ ...none, exit: note }), [row('x', '+0.12 s')]), [row('x', '+0.12 s')], [5]), [5], 'a way out is not kept as a corner to work on')
is(startsOf(firstOf(page(none), [row('x'), [7, '+0.08 s', '', '', 1], [2, '+0.12 s', '', '', 1]]), [row('x'), [7, '+0.08 s', '', '', 1], [2, '+0.12 s', '', '', 1]], [5, 2, 7]), [5, 2], 'none under the floor is put into focus')
console.log(failed ? `lead: ${failed} of ${held} failed` : `lead: ${held} hold`)
process.exit(failed ? 1 : 0)
