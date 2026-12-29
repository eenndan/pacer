/// <reference types="node" />
// WEB-252: a talk's clock. What the player showed while somebody spoke is what it shows again, at any moment and in any order; and a list a
// stranger wrote is made anew or refused. Exit 0: all held.   npm run check -- talk
import type { Drawing, Shape } from '../compare/drawing'
import { atFraction, fractionAt } from '../social/maths'
import { onSound } from './onSound'
import { Tape, clockOf, drawnAt, inkAt, momentAt, readTalk, soundKind, type Moment, type Talk } from './clock'

let bad = 0
const fail = (s: string) => { bad++; console.log(`FAIL ${s}`) }
const same = (what: string, a: unknown, b: unknown) => { const [x, y] = [a, b].map((v) => JSON.stringify(v)); if (x !== y) fail(`${what}: ${x?.slice(0, 200)}, not ${y?.slice(0, 200)}`) }

// A lap of 40 s that is slow in the middle.
const t = Array.from({ length: 201 }, (_, i) => { const f = i / 200; return 40 * (f + 0.06 * Math.sin(2 * Math.PI * f) * -1) })
const look: Moment['look'] = { view: 'side', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'br', big: 0 }, zoom: { k: 1, x: 0, y: 0 } }
const first: Moment = { f: 0.1, playing: false, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }

// A player that does what a person does, 100 pictures a second; its clock runs 1 % off, as a film's does.
const arrow: Shape = { k: 'arrow', p: [[0.1, 0.1], [0.4, 0.4]], c: 'white', w: 0.009 }, ring: Shape = { k: 'circle', at: [0.5, 0.5], rx: 0.1, ry: 0.1, c: 'a' }, line: Shape = { k: 'line', p: [[0, 0], [1, 1]], c: 'b', w: 0.009 }
const drew = (...l: [string, Shape[]][]): Drawing => ({ v: 1, at: 0.3, holdS: 2, layers: l.map(([postId, shapes]) => ({ postId, clipS: 1, shapes })) })
const tape = new Tape(first, t), truth: Moment[] = [], now = { ...first } as { -readonly [K in keyof Moment]: Moment[K] }
const DO: Record<number, () => void> = {
  1000: () => { now.playing = true }, 6000: () => { now.rate = 0.5 }, 9000: () => { now.f = 0.6 }, 12000: () => { now.playing = false }, 13000: () => { now.f = 0.33333333 },
  14000: () => { now.ink = tape.inkOf(drew(['s1', [arrow]])) }, 15000: () => { now.ink = tape.inkOf(drew(['s1', [arrow]], ['s2', [ring]])) }, 16000: () => { now.ink = tape.inkOf(drew(['s1', [arrow, line]], ['s2', [ring]])) },
  18000: () => { now.ink = []; now.playing = true; now.span = [0.3, 0.4]; now.look = { ...look, view: 'wipe', wipe: 0.2 } }, 26000: () => { now.playing = false }, 27000: () => { now.ink = tape.inkOf(drew(['s2', [ring]])) },
}
for (let ms = 0; ms < 30_000; ms += 10) {
  if (now.playing) { now.f = fractionAt(t, atFraction(t, now.f) + 0.01 * now.rate * 1.01); if (now.f >= now.span[1]) now.f = now.span[0] }
  DO[ms]?.()
  if (DO[ms] || ms % 100 === 0) tape.note(ms, now)
  truth.push({ ...now })
}
const talk = tape.end(30_000)
let worst = 0
for (const i of truth.map((_, i) => (i * 1777) % truth.length)) {   // in no order: a hand on the bar
  const m = momentAt(talk, i * 10, t), w = truth[i]!, off = Math.abs(atFraction(t, m.f) - atFraction(t, w.f))
  // A turn of the loop is written down a tenth of a second later at the most.
  const turned = truth.slice(Math.max(0, i - 11), i).some((x) => x.f > w.f + 0.02) && w.playing
  if (!turned) worst = Math.max(worst, off)
  if (m.playing !== w.playing || m.rate !== w.rate || m.span[0] !== w.span[0] || m.look.view !== w.look.view || m.ink.length !== w.ink.length) { fail(`at ${i * 10} ms: ${JSON.stringify(m)}, not ${JSON.stringify(w)}`); break }
}
if (worst > 0.07) fail(`a place ${worst.toFixed(3)} s off`)
if (talk.events.length > 60) fail(`${talk.events.length} events for eleven presses`)
same('its marks', drawnAt(talk), [14000, 27000])
same('what is drawn on whom', inkAt(talk, momentAt(talk, 16500, t).ink)?.layers.map((l) => [l.postId, l.shapes.map((s) => s.k)]), [['s1', ['arrow', 'line']], ['s2', ['circle']]])
same('one shape again', inkAt(talk, momentAt(talk, 29000, t).ink)?.layers.map((l) => [l.postId, l.shapes.length]), [['s2', 1]])
same('nothing drawn', inkAt(talk, momentAt(talk, 20000, t).ink), null)
same('the clock', [0, 999, 1000, 60_000, -5].map(clockOf), ['0:00', '0:00', '0:01', '1:00', '0:00'])

// ---- a stranger's list
const mine = (id: string) => id === 's1' || id === 's2', good: Talk = { ...talk, words: 'Brake later', sound: 'audio/webm' }, read = (x: object) => readTalk(JSON.parse(JSON.stringify({ ...good, ...x })), mine)
same('there and back', read({}), good)
same('a thing nobody named', JSON.stringify(readTalk({ ...good, url: 'x', first: { ...good.first, on: 1 }, events: good.events.map((e) => ({ ...e, html: 'x' })) }, mine)), JSON.stringify(good))
const ev = (x: object) => ({ events: [{ at: 5, f: 0.5, ...x }] })
for (const [what, x] of Object.entries({
  'another version': { v: 2 }, 'two minutes': { ms: 120_000 }, 'no length': { ms: 0 }, 'half a ms': { ms: 10.5 }, 'no start': { first: {} }, 'no events': { events: {} }, 'too many': { events: Array(5000).fill({ at: 1, f: 0 }) }, 'time that goes back': { events: [{ at: 9, f: 0 }, { at: 8, f: 0 }] },
  'after the end': ev({ at: 40_000 }), 'off the lap': ev({ f: 1.5 }), 'a place that is none': ev({ f: null }), 'a rate of 100': ev({ rate: 100 }), 'a rate of 0': ev({ rate: 0 }), 'another lock': ev({ lock: 'x' }), 'playing 1': ev({ playing: 1 }), 'a stretch backwards': ev({ span: [0.5, 0.4] }), 'a stretch of three': ev({ span: [0, 0.4, 1] }),
  'a view nobody has': ev({ look: { ...look, view: 'url(x)' } }), 'a zoom of 1000': ev({ look: { ...look, zoom: { k: 1000, x: 0, y: 0 } } }), 'ink that is not there': ev({ ink: [77] }), 'ink of a half': ev({ ink: [0.5] }), 'a drawing on another lap': { ink: drew(['s9', [arrow]]) }, 'a text nobody sees': { ink: drew(['s1', [{ k: 'text', at: [0, 0], s: '\u200b', c: 'a' }, arrow]]) },
  'words of 1 MB': { words: 'x'.repeat(1e6) }, 'words that are none': { words: 5 }, 'another sound': { sound: 'text/html' },
})) if (read(x)) fail(`${what}: taken`)
for (const v of [null, [], 'x', 5, { __proto__: null }]) if (readTalk(v, mine)) fail(`${JSON.stringify(v)}: taken`)
same('signs nobody sees', read({ words: 'An\u202ena' })?.words, 'Anna')
const bytes = (...s: string[]) => new Uint8Array(s.join('').split('').map((c) => c.charCodeAt(0)))
same('sounds', [bytes('\x1a\x45\xdf\xa3xx'), bytes('OggS'), bytes('\0\0\0\x18ftypisom'), bytes('<html>'), bytes('')].map(soundKind), ['audio/webm', 'audio/ogg', 'audio/mp4', null, null])

// Moved onto its sound's clock: by as much as that is longer, and not by what is no late start.
const said: Talk = { ...talk, ms: 5000, events: [{ at: 0, f: 0.1 }, { at: 4990, f: 0.2 }] }, times = (t: Talk) => [t.ms, ...t.events.map((e) => e.at)]
same('a late start', [5137.4, 5000, 4400, 10_000, 10_001].map((ms) => times(onSound(said, ms, 5000))), [[5137, 137, 5127], [5000, 0, 4990], [5000, 0, 4990], [10_000, 5000, 9990], [5000, 0, 4990]])
same('... is a talk as any other', !!readTalk(JSON.parse(JSON.stringify(onSound(talk, talk.ms + 137, talk.ms))), () => true), true)
same('no longer than a minute', times(onSound({ ...said, ms: 59_900, events: [{ at: 59_000, f: 0.1 }, { at: 59_890, f: 0.2 }] }, 60_400, 59_900)), [60_000, 59_500])
same('stopped by itself, a little past the minute', times(onSound({ ...said, ms: 60_000, events: [{ at: 59_990, f: 0.1 }] }, 60_350, 60_350)), [60_000, 59_990])

console.log(bad ? `${bad} failed` : `a talk: 3,000 moments in no order, ${(worst * 1000).toFixed(0)} ms off at the most, ${talk.events.length} events`)
process.exit(bad ? 1 : 0)
