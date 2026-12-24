/// <reference types="node" />
// WEB-229: a letter in a lap file, as a stranger may have written it: what is right comes through whole, what is not named is gone, and each thing
// that is wrong is refused before anything is kept. The container's own checks (size, seal, parts) with it. Exit 0: all held.   npm run check -- friends
import { registerHooks } from 'node:module'
import type { SharedLap } from '../social/contracts'
import { NOTE_MAX, checkLetter, renamed, type Letter } from './letter'

// The pages, their style sheets and the store are nothing here: only what reads and writes a file is.
const none = 'data:text/javascript,export const api = {}, refreshFeed = 0, lineOf = 0'
registerHooks({ resolve: (spec, ctx, next) => (/\.css$|\/(api|kept|ui)$/.test(spec) ? { url: none, shortCircuit: true } : next(spec, ctx)) })
const { checkLap, idOf, readLapFile, writeLapFile } = await import('../social/lapFile')

let bad = 0
const same = (what: string, got: unknown, want: unknown) => { const [g, w] = [got, want].map((v) => JSON.stringify(v)); if (g !== w) { bad++; console.log(`FAIL ${what}: ${g?.slice(0, 300)}, not ${w?.slice(0, 300)}`) } }
const refused = async (what: string, f: () => unknown, why: RegExp) => { try { await f(); bad++; console.log(`FAIL ${what}: taken`) } catch (e) { const m = (e as Error).message; if (!why.test(m)) { bad++; console.log(`FAIL ${what}: "${m}"`) } } }

const N = 201, R = 100, LEN = 2 * Math.PI * R
const lapOf = (name: string, timeS: number, r = R): SharedLap => {
  const f = Array.from({ length: N }, (_, i) => i / (N - 1)), x = f.map((k) => r * Math.cos(2 * Math.PI * k)), y = f.map((k) => r * Math.sin(2 * Math.PI * k)), v = (2 * Math.PI * r) / timeS
  return { author: { handle: name.toLowerCase(), name, avatarSeed: 3 }, track: { name: 'Ring', country: '', lengthM: LEN * (r / R), outline: x.slice(0, -1).map((k, i) => [k, y[i]!]) }, lapTimeS: timeS, sharedAt: Date.UTC(2026, 11, 24),
    vehicleClass: 'Rental', conditions: 'Dry', caption: '', visibility: 'private', sectorsS: [timeS / 3, timeS / 3, timeS / 3], trace: { lengthM: LEN * (r / R), t: f.map((k) => (k === 1 ? timeS : k * timeS)), speed: f.map(() => v), x, y, minSpeed: v, maxSpeed: v } }
}
const lap = checkLap(lapOf('Anna', 50)), other = lapOf('Bob', 51), check = (v: unknown) => checkLap(v)
const drawing = { v: 1, at: 0.4, holdS: 2, layers: [{ postId: '1', clipS: 3, shapes: [{ k: 'arrow', p: [[0.1, 0.1], [0.5, 0.5]], c: 'a', w: 0.009 }, { k: 'text', at: [0.2, 0.2], s: 'late apex', c: 'white' }] }] }
const good = { note: 'Beat this', drivenOn: '2026-12-20', answers: `f-${'a'.repeat(32)}`, others: [other], analysis: { title: 'C4', text: 'Look at the exit', a: 1, b: 0, notes: [{ atM: 100, toM: 160, text: 'Later on the power', mark: { shape: 'ring', x: 1, y: 2 }, drawing }] } }
const of = (x: object) => () => checkLetter({ ...good, ...x }, lap, check), note = (x: object) => of({ analysis: { ...good.analysis, notes: [{ ...good.analysis.notes[0], ...x }] } })

const l = checkLetter(good, lap, check)
same('a right letter', { ...l, others: l.others.length }, { ...good, others: 1 })
same('no more than a note', checkLetter({ note: 'Hi' }, lap, check), { note: 'Hi', others: [] })
const more = checkLetter({ ...good, lat: 1, analysis: { ...good.analysis, id: 'x', notes: [{ ...good.analysis.notes[0], html: 'x', drawing: { ...drawing, src: 'x', layers: [{ ...drawing.layers[0], url: 'x', shapes: [{ ...drawing.layers[0]!.shapes[0], on: 'x' }] }] } }] }, others: [{ ...other, gps: [1], session: { bestN: 1, laps: [{ n: 1, timeS: 51 }] } }] }, lap, check)
same('what is not named is not kept', /"(lat|html|src|url|on|gps|session)"/.test(JSON.stringify(more)), false)
same('signs nobody sees', checkLetter({ note: 'An\u202ena\u200b' }, lap, check).note, 'Anna')
for (const [what, f, why] of [
  ['no letter', () => checkLetter([], lap, check), /letter/], ['no note', of({ note: 1 }), /note is missing/], ['a note without end', of({ note: 'x'.repeat(NOTE_MAX + 1) }), /too long/], ['a note of 10 MB', of({ note: 'x'.repeat(1e7) }), /too long/], ['a tag', of({ note: '<img src=x>' }), /HTML/],
  ['a day that is none', of({ drivenOn: '2026-02-31' }), /day/], ['a day with a script', of({ drivenOn: '2026-12-20T<b>' }), /day/], ['a day as a number', of({ drivenOn: 20261220 }), /day/], ['an answer to a path', of({ answers: '../x' }), /answers/],
  ['five laps', of({ others: [other, other, other, other] }), /too many laps/], ['laps that are none', of({ others: { length: 1 } }), /too many laps/], ['another lap broken', of({ others: [{ ...other, lapTimeS: -1 }] }), /lap time/], ["another's video", of({ others: [{ ...other, clip: { bytes: 1, width: 2, height: 2, durationS: 51, t: other.trace.t } }] }), /video/],
  ['a lap of another track', of({ others: [lapOf('Bob', 90, 200)] }), /one track/], ['notes about no lap', of({ analysis: { ...good.analysis, a: 7 } }), /no lap/], ['about half a lap', of({ analysis: { ...good.analysis, a: 0.5 } }), /no lap/], ['about one alone', of({ analysis: { ...good.analysis, a: 0 } }), /alone/],
  ['a hundred notes', of({ analysis: { ...good.analysis, notes: Array(100).fill(good.analysis.notes[0]) } }), /too many notes/], ['no title', of({ analysis: { ...good.analysis, title: '\u200b' } }), /title/], ['a tag in a title', of({ analysis: { ...good.analysis, title: '<script>x</script>' } }), /HTML/],
  ['a note behind the finish', note({ atM: 1e9 }), /no place/], ['a note over the line', note({ toM: 50 }), /no place/], ['a note nowhere', note({ atM: NaN }), /no place/], ['a tag in a note', note({ text: '<b>x</b>' }), /HTML/], ['a mark far away', note({ mark: { shape: 'ring', x: 1e300, y: 0 } }), /mark/], ['a mark of its own', note({ mark: { shape: 'url(x)', x: 1, y: 0 } }), /mark/],
  ['a drawing on a lap that is not there', note({ drawing: { ...drawing, layers: [{ ...drawing.layers[0], postId: '3' }] } }), /drawing/], ["a drawing on somebody's post", note({ drawing: { ...drawing, layers: [{ ...drawing.layers[0], postId: 'u-1' }] } }), /drawing/], ['a drawing of 100 000 points', note({ drawing: { ...drawing, layers: [{ ...drawing.layers[0], shapes: [{ k: 'pen', c: 'a', w: 0.01, p: Array(1e5).fill([0, 0]) }] }] } }), /drawing/], ['a drawing that is a text', note({ drawing: 'x' }), /drawing/],
] as [string, () => unknown, RegExp][]) await refused(what, f, why)

const d = l.analysis!.notes[0]!.drawing!
same('a drawing goes to the lap it is on', renamed(d, (i) => (i === '1' ? 'u-7' : undefined))?.layers[0]?.postId, 'u-7')
same('and nowhere when that lap is not here', renamed(d, () => undefined), undefined)

const file = await writeLapFile({ lap, letter: l as Letter }), back = await readLapFile(file)
same('there and back', checkLetter(back.letter, checkLap(back.lap), check), l)
same('the same lap has the same name', await idOf(checkLap(back.lap)), await idOf(lap))
same('a file without a letter', (await readLapFile(await writeLapFile({ lap }))).letter, undefined)
const bytes = new Uint8Array(await file.arrayBuffer()), hurt = bytes.slice()
hurt[900]! ^= 1
await refused('one bit turned', () => readLapFile(new Blob([hurt])), /damaged/)
await refused('cut short', () => readLapFile(new Blob([bytes.slice(0, 4000)])), /cut short|damaged/)
await refused('a letter too long to be written', () => writeLapFile({ lap, letter: { ...l, note: 'x'.repeat(2 ** 20) } }), /too much/)

console.log(bad ? `${bad} did not hold` : 'a letter in a lap file, right and wrong: all held')
process.exit(bad ? 1 : 0)
