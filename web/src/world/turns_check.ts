// Whose second of film is drawn next (turns.ts): `npm run check -- films`.
import { type Turn, hole, nextOf } from './turns'

const G = 30, S = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i)
let n = 0
const is = (got: unknown, want: unknown, what: string) => { n++; if (got !== want) throw new Error(`${what}: ${String(got)}, not ${String(want)}`) }
const lap = (name: string, drawn: number[], more: Partial<Turn> = {}): Turn & { name: string } => {
  const chunks: unknown[] = Array(48 * G).fill(null)
  for (const s of drawn) for (let i = 0; i < G; i++) chunks[s * G + i] = 1
  return { name, watched: 1, aims: [], at: 0, plays: false, next: 0, total: 48 * G, chunks, ...more }
}
const first = (...laps: (Turn & { name: string })[]) => nextOf(laps, G)?.name

is(hole(lap('', S(0, 3)), 0, G), 3 * G, 'the first second that is not there')
is(hole(lap('', S(0, 48)), 5 * G, G), -1, 'all there')
// As it was seen on a slow machine: the film on the screen stands at 0.98 s, its next second not drawn, 17 others drawn; the lap after it has 8.
const seen = lap('seen', [0, ...S(18, 34)], { aims: [G] }), after = lap('after', [0, ...S(23, 30)], { at: 23 * G })
is(first(after, seen), 'seen', 'one that waits goes before one with less drawn')
is(first(after, { ...seen, aims: [] }), 'seen', 'and the one with less to play from where it stands')
is(first(seen, lap('new', [], { aims: [23 * G], at: 23 * G })), 'new', 'both wait: the one with nothing at its place')
is(first(lap('next', [], { aims: [23 * G], at: 23 * G }), lap('seen', S(0, 9), { aims: [9 * G], at: 9 * G, plays: true })), 'seen', 'both wait: the one that is to play')
is(first(lap('next', S(23, 25), { at: 23 * G }), lap('seen', S(0, 9), { plays: true })), 'seen', 'neither waits: the one that is to play')
is(first(lap('all there from here', S(20, 48), { at: 20 * G }), lap('short', S(0, 30))), 'short', 'one that can play to its end has time')
is(first(lap('unseen', [], { watched: 0, aims: [0] }), after), 'after', 'nobody looks at it: last')
is(first(lap('a', [0], { watched: 0, next: G }), lap('b', S(0, 5), { watched: 0, next: 5 * G })), 'b', 'of two unseen the one begun is finished')
is(first(), undefined, 'nothing to do')
console.log(`films: ${n} answers to whose second is drawn next`)
