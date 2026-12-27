/// <reference types="node" />
// WEB-229: a letter in a lap file, as a stranger may have written it: what is right comes through whole, what is not named is gone, and each thing
// that is wrong is refused before anything is kept. The container's own checks (size, seal, parts) with it. Exit 0: all held.   npm run check -- friends
import { registerHooks } from 'node:module'
import type { SharedLap } from '../social/contracts'
import { and, byFile } from './names'
import { shareWords } from './shareWords'
import { insideOf, staysOf, type Packed } from './inside'
import { TURNS_MAX, bounded, merged, voiced, type Turn } from './exchange'
import { NOTE_MAX, checkLetter, personOf, renamed, type Letter } from './letter'

// The pages, their style sheets and the store are nothing here: only what reads and writes a file is.
const none = 'data:text/javascript,export const api = {}, refreshFeed = 0, lineOf = 0, sourceFor = async () => api.from, fromPost = (p) => p, traceOfLap = (_, l) => l.trace, telemetryOfLap = (_, l) => l.telemetry'
registerHooks({ resolve: (spec, ctx, next) => (/\.css$|\/(api|kept|ui|mine|storeLaps|fromSession)$/.test(spec) ? { url: none, shortCircuit: true } : next(spec, ctx)) })
const { checkLap, heard, idOf, ofItsTrack, readLapFile, undated, writeLapFile } = await import('../social/lapFile')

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

{ // Who sends it, where that is no driver of it (WEB-287).
  const from = { handle: 'carla', name: 'Carla', avatarSeed: 7 }
  same('who sent it', checkLetter({ ...good, from: { ...from, mail: 'x', id: 'me' } }, lap, check).from, from)
  same('nobody speaks as the reader', checkLetter({ ...good, from: { ...from, name: 'You' } }, lap, check).from!.name, 'A friend')
  for (const [what, x] of [['no name', { ...from, name: '\u200b' }], ['a tag', { ...from, name: '<b>x</b>' }], ['a handle that is a path', { ...from, handle: '../x' }], ['a colour of no number', { ...from, avatarSeed: 'red' }], ['a text', 'Carla'], ['a name of 10 MB', { ...from, name: 'x'.repeat(1e7) }]] as const) await refused(`a sender with ${what}`, of({ from: x }), /who sent it/)
  const here = (hostname: string) => ({ hostname, origin: `https://${hostname}`, pathname: '/web/' }), dan = { by: 'Dan', lapTimeS: 44.865, is: 'lap' as const }
  same('what a shared file says', shareWords(dan, here('pacer.example')), 'Dan, 0:44.865. Can you beat it? The file opens in Pacer, an app in the browser that compares laps: https://pacer.example/web/ (there choose Create, then Open a lap file; on a phone, Add video).')
  for (const h of ['localhost', '127.0.0.1', '[::1]', '192.168.1.7', '10.0.0.2', 'mac.local', 'x.localhost']) same(`no address of ${h}`, shareWords(dan, here(h)), "Dan, 0:44.865. Can you beat it? The file opens in Pacer, an app in the browser that compares laps: there choose Create, then Open a lap file; on a phone, Add video. If you don't have it, ask Dan.")
  same('nor a lap of others as mine', shareWords({ ...dan, by: 'Carla', is: 'laps', notes: true }, here('pacer.example')).startsWith('Carla looked at your laps'), true)
  same('whom a file is for', [and([]), and(['Dan']), and(['Dan', 'Mia']), and(['Dan', 'Mia', 'Carl']), byFile({ id: 'f:dan:Dan' }), byFile({ id: 'me' })], ['', 'Dan', 'Dan and Mia', 'Dan, Mia and Carl', true, false])
}
const d = l.analysis!.notes[0]!.drawing!
same('a drawing goes to the lap it is on', renamed(d, (i) => (i === '1' ? 'u-7' : undefined))?.layers[0]?.postId, 'u-7')
same('and nowhere when that lap is not here', renamed(d, () => undefined), undefined)

{ // A talk (WEB-252): its events in the letter, its sound a part of its own.
  const look = { view: 'side', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'br', big: 0 }, zoom: { k: 1, x: 0, y: 0 } }
  const talk = { v: 1, ms: 9000, first: { f: 0, playing: false, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }, events: [{ at: 5, f: 0.1, playing: true }, { at: 9, f: 0.2, ink: [0, 1] }], ink: drawing, words: 'Brake later', sound: 'audio/webm' }
  const w = (x: object) => of({ analysis: { ...good.analysis, talk: { ...talk, ...x } } }), had = w({})() as Letter, sound = new Blob(['a voice'])
  same('a talk', had.analysis!.talk, talk)
  same('its sound', await (await readLapFile(await writeLapFile({ lap, letter: had, sound }))).sound?.text(), 'a voice')
  for (const [what, f, why] of [
    ['a talk that is none', of({ analysis: { ...good.analysis, talk: 'x' } }), /talk/], ['a talk of an hour', w({ ms: 36e5 }), /talk/], ['a talk drawn on a third lap', w({ ink: { ...drawing, layers: [{ ...drawing.layers[0], postId: '2' }] } }), /talk/], ['a tag in its words', w({ words: '<img src=x>' }), /HTML/],
    ['a talk without its sound', () => writeLapFile({ lap, letter: had }), /missing/], ['a sound without its talk', () => writeLapFile({ lap, letter: l, sound }), /missing/],
  ] as [string, () => unknown, RegExp][]) await refused(what, f, why)
}

{ // The talk so far (WEB-287).
  const id = (k: string, n: number) => `${k}-${n.toString(16).padStart(32, '0')}`, people = [{ handle: 'anna', name: 'Anna', avatarSeed: 1 }, { handle: 'carla', name: 'Carla', avatarSeed: 7 }]
  const look = { view: 'side', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'br', big: 0 }, zoom: { k: 1, x: 0, y: 0 } }, spoken = { ...good.analysis, talk: { v: 1, ms: 9000, first: { f: 0, playing: false, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }, events: [], words: 'Later', sound: 'audio/webm' } }
  const turns = [{ id: id('t', 1), by: 0, at: Date.UTC(2026, 11, 20), note: 'Where do I lose it?', lap: 0 }, { id: id('t', 2), by: 1, at: Date.UTC(2026, 11, 21), note: '', analysis: spoken, voice: 1 }], exchange = { id: id('x', 9), turn: id('t', 3), people, turns }
  const w = (x: object) => of({ exchange: { ...exchange, ...x } }), t1 = (x: object) => w({ turns: [{ ...turns[0], ...x }, turns[1]] }), t2 = (x: object) => w({ turns: [turns[0], { ...turns[1], ...x }] }), had = w({})() as Letter, voice = new Blob(['her voice'])
  same('what was said before', had.exchange, exchange)
  const back = await readLapFile(await writeLapFile({ lap, letter: had, voices: [voice] }))
  same('there and back, with a voice', [checkLetter(back.letter, lap, check).exchange, await back.voices.get(1)?.text()], [exchange, 'her voice'])
  same('a file from before', l.exchange, undefined)
  // A field of a newer app stays with its turn, once and again; one that is too big does not.
  const newer = (t1({ mood: { stars: 5 } })() as Letter).exchange!
  same("a newer app's field", newer.turns[0]!.more, '{"mood":{"stars":5}}')
  same('and once more', (w(newer)() as Letter).exchange, newer)
  same('not one of 10 KB', (t1({ mood: 'x'.repeat(1e4) })() as Letter).exchange!.turns[0]!.more, undefined)
  for (const [what, f, why] of [
    ['none', of({ exchange: [] }), /talk so far/], ['an id that is a path', w({ id: '../x' }), /talk so far/], ['nine people', w({ people: Array(9).fill(people[0]) }), /too many people/], ['nobody', w({ people: [{}, people[1]] }), /nobody/], ['thirteen turns', w({ turns: Array(TURNS_MAX + 1).fill(turns[0]) }), /too much/],
    ['one turn twice', w({ turns: [turns[0], turns[0]] }), /something said/], ['the name of this very turn', t1({ id: exchange.turn }), /something said/], ['said by nobody', t1({ by: 2 }), /nobody/], ['said by -1', t1({ by: -1 }), /nobody/], ['in the year 9999', t1({ at: 1e15 }), /out of range/], ['a tag', t1({ note: '<img src=x>' }), /HTML/], ['a note without end', t1({ note: 'x'.repeat(501) }), /too long/],
    ['a lap that is not in it', t1({ lap: 2 }), /no lap/], ['notes about no lap', t2({ analysis: { ...spoken, a: 7 } }), /no lap/], ['a voice of nobody', t1({ voice: 2 }), /of nobody/], ['a fourth voice', t2({ voice: 4 }), /not one/], ['a voice that is missing', t2({ voice: undefined }), /missing/],
    ['a voice that is not written', () => writeLapFile({ lap, letter: had }), /missing/], ['a voice too many', () => writeLapFile({ lap, letter: l, voices: [voice] }), /missing/],
  ] as [string, () => unknown, RegExp][]) await refused(`a talk so far: ${what}`, f, why)
  const all = had.exchange!.turns, long = Array.from({ length: 20 }, (_, i): Turn => ({ ...all[1]!, id: id('t', 10 + i) })), fit = bounded(long, 9000)
  same('no more than fits', [JSON.stringify(fit.turns).length <= 9000, fit.turns.at(-1)!.id, fit.turns.length <= TURNS_MAX, fit.less > 0], [true, id('t', 29), true, true])
  same('a short one is left alone', bounded(all), { turns: all, less: 0 })
  const heard = voiced(long.slice(0, 5), new Map(long.map((t) => [t.id, t.id])))
  same('the newest three voices', [heard.voices, heard.turns.map((t) => [t.voice, t.analysis!.talk!.sound])], [[id('t', 14), id('t', 13), id('t', 12)], [[undefined, undefined], [undefined, undefined], [3, 'audio/webm'], [2, 'audio/webm'], [1, 'audio/webm']]])
  const as = (s: string) => [...s].map((k) => ({ id: k, said: s })), put = (a: string, b: string) => merged(as(a), as(b)).map((x) => x.id).join('')
  same('what came is put to what is here', [put('', 'ab'), put('ab', 'abc'), put('abd', 'abcd'), put('bc', 'abc'), put('ab', 'xy'), put('abc', 'abc')], ['ab', 'abc', 'abcd', 'abc', 'abxy', 'abc'])
  same('and never says it anew', merged(as('ab'), as('abc')).map((x) => x.said), ['ab', 'ab', 'abc'])
}

{ // What the sheet says is in a file is what the file has when it is read (WEB-308).
  const me = { handle: 'anna', name: 'Anna' }, ascii = (s: string) => new TextEncoder().encode(s), box = (kind: string, ...in_: Uint8Array[]) => { const n = 8 + in_.reduce((k, b) => k + b.length, 0), b = new Uint8Array(n); new DataView(b.buffer).setUint32(0, n); b.set(ascii(kind), 4); let at = 8; for (const x of in_) { b.set(x, at); at += x.length } return b }
  const film = (...kinds: string[]) => new Blob([box('ftyp', ascii('isom')), box('moov', ...kinds.map((k) => box('hdlr', new Uint8Array(8), ascii(k)))), box('free', new Uint8Array(64))]), loud = film('vide', 'soun'), mute = film('vide')
  const g = { across: Array(N).fill(0), along: Array(N).fill(0), source: 'accl' }, full = checkLap({ ...lapOf('Anna', 50), telemetry: { ...lapOf('Anna', 50).trace, g }, caption: 'Mine', setup: { kartType: 'Gearbox', weightKg: 180 }, session: { bestN: 1, laps: [{ n: 1, timeS: 50 }] } }), again = checkLap(lapOf('Anna', 50.5)), figures: any = { bytes: loud.size, width: 2, height: 2, durationS: 51, t: other.trace.t }
  const talk: any = { v: 1, ms: 9000, first: {}, events: [], sound: 'audio/webm' }, sound = new Blob(['a voice']), said: any = { ...good.analysis }
  const all: [string, Packed, RegExp[], RegExp[]][] = [
    ['a lap alone', { lap }, [/line and speeds/], [/video|note|weight|g-force|caption|other|said before|you drove/]],
    ['all of a lap, without its film', { lap: full, letter: { note: 'Hi', drivenOn: '2026-12-20', others: [] } }, [/g-forces/, /captions/, /weight/, /kart type/, /all laps that day/, /your note/, /day you drove it/], [/video/]],
    ['its film', { lap, clip: loud }, [/the video with its sound/], []], ['a film without a sound', { lap, clip: mute }, [/the video, which has no sound/], [/with its sound/]],
    ["a friend's lap beside mine", { lap, letter: { note: '', others: [other] } }, [/Bob's lap/], [/your other|video|your note/]], ['two more of mine', { lap, letter: { note: '', others: [again, checkLap(lapOf('Anna', 52))] } }, [/2 more of your laps, without video/], [/the video/]],
    ['my other lap and its film', { lap, letter: { note: '', others: [again], clip: figures }, other: { clip: loud } }, [/your other lap, and its video with its sound/], [/the video/]],
    ['notes', { lap, letter: { note: '', others: [other], analysis: said } }, [/your notes and drawings/], [/talk|voice/]], ['a voice', { lap, letter: { note: '', others: [other], analysis: { ...said, notes: [], text: '', talk } }, sound }, [/your talk, with your voice/], [/your notes/]],
    ["friends' laps, sent back by somebody else", { lap: checkLap(lapOf('Dan', 49)), letter: { note: '', from: { ...me, avatarSeed: 1 }, others: [other] } }, [/Dan's lap, with their name and face/, /Bob's lap/], [/video|your other/]],
    ['for somebody who is not in it', { lap, letter: { note: '', others: [], exchange: { id: `x-${'0'.repeat(32)}`, turn: `t-${'0'.repeat(32)}`, people: [{ ...me, avatarSeed: 1 }, { handle: 'mia', name: 'Mia', avatarSeed: 2 }], turns: [] } } }, [/Mia's name/], [/said before/]],
  ]
  for (const [what, f, yes, no] of all) {
    const says = await insideOf(f, me, heard), got = await readLapFile(await writeLapFile(f as Parameters<typeof writeLapFile>[0])), read = await insideOf(got as Packed, me, heard), line = says.join(', ')
    same(`${what}: said, and read out of the file`, read, says)
    same(`${what}: ${line}`, [yes.filter((r) => !r.test(line)).map(String), no.filter((r) => r.test(line)).map(String)], [[], []])
  }
  const here = { films: [{ mine: true, went: false }], weight: true, day: true }, base = ['GPS positions', 'the recording and its name']
  same('what stays', [staysOf({ lap }, here), staysOf({ lap: full, letter: { note: '', drivenOn: '2026-12-20', others: [] } }, { ...here, films: [{ mine: true, went: true }] }), staysOf({ lap }, { films: [{ mine: false, went: false }, { mine: false, went: false }], weight: false, day: false })], [[...base, 'your video', 'your weight', 'the day you drove it'], base, [...base, 'their videos']])
}

const file = await writeLapFile({ lap, letter: l as Letter }), back = await readLapFile(file)
same('there and back', checkLetter(back.letter, checkLap(back.lap), check), l)
same('the same lap has the same name', await idOf(checkLap(back.lap)), await idOf(lap))
{ // WEB-283: what each lap was driven with, in the lap and in the one beside it; as a stranger may have written it.
  const setup = { kartType: 'Gearbox', tyres: { n: 3, of: 'sessions' }, weightKg: 181.5 } as const, mine = checkLap({ ...lapOf('Anna', 50), setup }), got = await readLapFile(await writeLapFile({ lap: mine, letter: { note: '', others: [checkLap({ ...other, setup })] } }))
  same('a setup, there and back', [checkLap(got.lap).setup, checkLetter(got.letter, mine, check).others[0]!.setup, 'setup' in lap], [setup, setup, false])
  same('of a newer Pacer', checkLap({ ...lapOf('Anna', 50), setup: { kartType: 'Hydrogen', tyres: { n: 3, of: 'hours', set: 'B' }, seat: 1, weightFor: 'public' } }).setup, undefined)
  for (const s of [null, [], 'x', 5, { weightKg: '9' }, { weightKg: -1 }, { weightKg: 1e9 }, { weightKg: null }, { kartType: 7 }, { tyres: 3 }, { tyres: { n: 1.5, of: 'laps' } }, { tyres: { n: 1 } }]) await refused(`a setup of ${JSON.stringify(s)}`, () => checkLap({ ...lapOf('Anna', 50), setup: s }), /driven with/)
}
{ // WEB-298: one lap has one logger. A file that says so of half of it, or of the lap beside it, is held to the widest limits all the same.
  const { lapLevel, LAP_LEVELS } = await import('../compare/level'), raw = lapOf('Anna', 50), tele = { ...raw.trace }, half = checkLap({ ...raw, trace: { ...raw.trace, logger: true }, telemetry: tele }), other_ = checkLap({ ...raw, telemetry: { ...tele, logger: true } })
  same('a logger, said of the line alone or of the telemetry alone', [half, other_].map((l) => [l.trace.logger, l.telemetry!.logger]), [[true, true], [true, true]])
  same('its limit', lapLevel(other_, lap), LAP_LEVELS[3])
}
{ // WEB-283 with WEB-284: more of my laps in the file, one I shared and one only its recording has. My weight is in none of them unless I say so.
  const { api } = await import('../social/api'), { moreLaps, plain } = await import('./more'), setup = { kartType: 'Gearbox', tyres: { n: 3, of: 'sessions' }, weightKg: 181.5, weightFor: 'public' } as const, { weightKg, weightFor: _, ...rest } = setup
  const post = (id: string, timeS: number, more: object = {}) => { const l = lapOf('Anna', timeS); return { ...l, id, createdAt: 0, mine: true, track: { id: 'ring', name: 'Ring' }, setup, ...more } }
  const main = post('a', 50), shared = post('b', 51), posts = [main, shared, post('c', 52, { mine: false, source: 'file' })], raw = lapOf('Anna', 53)
  Object.assign(api, { post: async (id: string) => posts.find((p) => p.id === id), myLaps: async () => [main, shared], telemetry: async () => undefined, track: async () => ({ track: raw.track }), from: { s: { laps: [{ n: 4, timeS: 53, clean: true, trace: raw.trace, telemetry: raw.trace }] } } })
  const laps = await moreLaps(main as never, [])
  same('more laps, and the weight each would bring', laps.map((l) => [l.timeS, l.setup?.weightKg]), [[51, weightKg], [53, weightKg]])
  for (const weight of [false, true]) {
    const others: SharedLap[] = []
    for (const l of laps) others.push(await l.make(raw.sharedAt, weight))
    const f = await writeLapFile({ lap: checkLap({ ...lapOf('Anna', 50), setup: rest }), letter: { note: '', others } }), text = await f.text(), got = await readLapFile(f)
    same(`extra laps, weight ${weight}`, checkLetter(got.letter, checkLap(got.lap), check).others.map((l) => l.setup), laps.map(() => (weight ? { ...rest, weightKg } : rest)))
    same(`the word of it in the file, weight ${weight}`, [text.includes('weightKg'), text.includes('weightFor')], [weight, false])
    same(`a friend's lap, weight ${weight}`, (await plain(posts[2] as never, raw.sharedAt, weight)).setup, rest)
  }
}
same('a file without a letter', (await readLapFile(await writeLapFile({ lap }))).letter, undefined)
{ // The other lap's own video (WEB-238): its figures in the letter, its bytes a part of their own.
  const film = new Blob(['the other film']), clip = { bytes: film.size, width: 1280, height: 720, durationS: 51, t: other.trace.t }, with1 = checkLetter({ ...good, clip }, lap, check)
  same("the other lap's video comes through", with1.clip, clip)
  same('and not in the lap itself', with1.others[0]!.clip, undefined)
  const got = await readLapFile(await writeLapFile({ lap, letter: with1, other: { clip: film, poster: new Blob(['p']) } }))
  same('its bytes', [await got.other.clip!.text(), await got.other.poster!.text(), got.clip], ['the other film', 'p', undefined])
  same('none, where there is none', back.other, {})
  for (const [what, f, why] of [
    ['a video of no lap', of({ others: [], clip }), /no lap/], ['with too few times', of({ clip: { ...clip, t: [0, 1] } }), /out of range/], ['with a time that goes back', of({ clip: { ...clip, t: clip.t.map((v, i) => (i === 7 ? 0 : v)) } }), /out of order/], ['of 1 TB', of({ clip: { ...clip, bytes: 1e12 } }), /out of range/], ['100 000 px wide', of({ clip: { ...clip, width: 1e5 } }), /out of range/], ['that is none', of({ clip: 'x' }), /missing/],
    ['figures without their video', () => writeLapFile({ lap, letter: with1 }), /missing/], ['a video without its figures', () => writeLapFile({ lap, letter: l, other: { clip: film } }), /missing/],
  ] as [string, () => unknown, RegExp][]) await refused(`the other lap's video: ${what}`, f, why)
}
const bytes = new Uint8Array(await file.arrayBuffer()), hurt = bytes.slice()
hurt[900]! ^= 1
await refused('one bit turned', () => readLapFile(new Blob([hurt])), /damaged/)
await refused('cut short', () => readLapFile(new Blob([bytes.slice(0, 4000)])), /cut short|damaged/)
await refused('a letter too long to be written', () => writeLapFile({ lap, letter: { ...l, note: 'x'.repeat(2 ** 20) } }), /too much/)

// ---- WEB-235: a file that is well made, and a stranger's all the same ------------------------------------------------------------------------
{
  // The container, with its seal right: a length nobody has, parts beside the file, a text that is none.
  const seal = async (b: Uint8Array<ArrayBuffer>) => { const sha = async (x: BufferSource) => new Uint8Array(await crypto.subtle.digest('SHA-256', x)); return new Blob([b, await sha(await sha(b))]) }
  const made = (text: string, size?: number, major = 1) => { const t = new TextEncoder().encode(text), b = new Uint8Array(16 + t.length), v = new DataView(b.buffer); b.set(new TextEncoder().encode('PACERLAP')); v.setUint16(8, major, true); v.setUint32(12, size ?? t.length, true); b.set(t, 16); return seal(b) }
  const deep = `${'['.repeat(3e5)}${']'.repeat(3e5)}`
  for (const [what, text, why, size, major] of [
    ['4 GB of text', '{}', /damaged/, 0xffffffff], ['a text longer than the file', '{}', /cut short/, 1e6], ['a newer version', '{}', /newer/, 2, 2], ['a text that is none', '{"lap":', /damaged/], ['a list', '[]', /damaged/], ['17 parts', JSON.stringify({ parts: Array(17).fill({ name: 'x', bytes: 0 }) }), /damaged/],
    ['a part of 9e15 bytes', '{"parts":[{"name":"clip","bytes":9e15}]}', /cut short/], ['a part of less than nothing', '{"parts":[{"name":"clip","bytes":-1}]}', /damaged/], ['two clips', '{"parts":[{"name":"clip","bytes":0},{"name":"clip","bytes":0}]}', /damaged/], ['two other clips', '{"parts":[{"name":"clip-1","bytes":0},{"name":"clip-1","bytes":0}]}', /damaged/], ['a part that is a path', '{"parts":[{"name":"../x","bytes":0}]}', /damaged/],
  ] as [string, string, RegExp, number?, number?][]) await refused(what, async () => readLapFile(await made(text, size, major)), why)
  const from = performance.now()
  await refused('lists in lists, 300 000 deep', async () => { const f = await readLapFile(await made(`{"parts":[],"lap":${deep}}`)); checkLap(f.lap) }, /missing|damaged/)
  await refused('a drawing as deep', note({ drawing: { ...drawing, x: JSON.parse(deep) } }), /drawing/)
  if (performance.now() - from > 3000) { bad++; console.log('FAIL a deep file takes seconds') }

  // The figures: what no JSON number is, and columns that are not one lap.
  const raw = lapOf('Anna', 50), trace = (x: object) => () => ofItsTrack(checkLap({ ...raw, trace: { ...raw.trace, ...x } })), T = raw.trace.t
  for (const [what, f, why] of [
    ['a time that is no number', trace({ t: T.map((v, i) => (i === 7 ? NaN : v)) }), /out of range/], ['a time without end', trace({ t: T.map((v, i) => (i === 7 ? Infinity : v)) }), /out of range/], ['a time that goes back', trace({ t: T.map((v, i) => (i === 7 ? 0 : v)) }), /lap time/], ['one point', trace({ t: [0], speed: [1], x: [0], y: [0] }), /1 samples/],
    ['a column too short', trace({ x: raw.trace.x.slice(1) }), /out of range/], ['a place on another planet', trace({ x: raw.trace.x.map((v) => v * 1e6) }), /out of range/], ['1 002 points', trace(Object.fromEntries(['t', 'speed', 'x', 'y'].map((k) => [k, Array(1002).fill(0)]))), /1002 samples/],
    ['the other way round', trace({ x: [...raw.trace.x].reverse(), y: [...raw.trace.y].reverse() }), /other way/], ["another track's line", trace({ x: raw.trace.x.map((v) => v * 3), y: raw.trace.y.map((v) => v / 3) }), /track it names/], ['a line that goes nowhere', trace({ x: raw.trace.x.map(() => 0), y: raw.trace.y.map(() => 0) }), /track it names/],
    ['half as long', trace({ lengthM: LEN / 2 }), /track it names/], ['two points for a lap', trace({ t: [0, 50], speed: [12, 12], x: [100, 100], y: [0, 0] }), /track it names/], ['a clock that stands still, then jumps', trace({ t: T.map((v, i) => (i < N / 2 ? 0 : v)) }), /speeds/], ['200 m/s on a slow lap', trace({ speed: T.map(() => 200) }), /speeds/], ['never moving', trace({ speed: T.map(() => 0) }), /speeds/],
  ] as [string, () => unknown, RegExp][]) await refused(what, f, why)
  await refused('a lap of another track is not written either', () => writeLapFile({ lap: checkLap({ ...raw, trace: { ...raw.trace, x: [...raw.trace.x].reverse(), y: [...raw.trace.y].reverse() } }) }), /can't go in a file.*other way/)
  for (const s of ['<img src=x onerror=alert(1)>', 'a<svg/onload=x>', '</p><script>']) await refused(`a driver called ${s}`, () => checkLap({ ...raw, author: { ...raw.author, name: s } }), /HTML/)

  // The sample's laps are all of their tracks: what is refused is no lap a person has.
  const { SEED, worldInSteps } = await import('../social/synthetic'), steps = worldInSteps(SEED, new Map())
  let step = steps.next()
  while (!step.done) step = steps.next()
  for (const p of step.value.posts) try { ofItsTrack({ track: step.value.tracks.find((t) => t.id === p.track.id)!, trace: p.trace }) } catch (e) { bad++; console.log(`FAIL the sample's ${p.id}: ${(e as Error).message}`) }

  // The moment a clip was made is not in what is written; every other byte is.
  const box = (kind: string, ...b: number[]) => { const n = b.length + 8; return [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255, ...[...kind].map((c) => c.charCodeAt(0)), ...b] }, head = (v: number, when: number) => [v, 0, 0, 7, ...Array(v ? 16 : 8).fill(when), ...Array(12).fill(5)]
  const index = (when: number) => box('moov', ...box('mvhd', ...head(0, when)), ...box('trak', ...box('tkhd', ...head(1, when)), ...box('mdia', ...box('mdhd', ...head(0, when)), ...box('hdlr', 0, 0))))
  // As export/longMp4.ts makes them: the film first written, index and all, inside the one that plays.
  const film = (when: number) => new Blob([Uint8Array.from([...box('ftyp', 1, 2, 3, 4), ...index(when), ...box('free', 3), ...[0, 0, 0, 1], ...box('mdat').slice(4), 0, 0, 0, 0, 0, 0, 0, 16 + 12 + index(0).length + 9, ...box('ftyp', 1, 2, 3, 4), ...index(when), ...box('mdat', 9)])]), bytesOf = async (b: Blob) => [...new Uint8Array(await b.arrayBuffer())]
  same('a clip without its date', await bytesOf(await undated(film(0xe6))), await bytesOf(film(0)))
  same('what is no MP4 is left alone', await bytesOf(await undated(new Blob(['PACER']))), await bytesOf(new Blob(['PACER'])))
}
// Who a lap is from: taken in as a page does it, into a store that is a list.
{
  Object.assign(globalThis, { self: globalThis, location: { search: '', hash: '' }, addEventListener: () => {} })   // what the store's module asks a page for
  const { importPost, known } = await import('../social/inOut'), recs: any[] = [], sample = { id: 's-1', handle: 'anna', name: 'Anna' }, me = { id: 'me', handle: 'me', name: 'Me' }
  const mine = { id: 'u-1', author: me, lapTimeS: 61, trace: { ...lapOf('Me', 61).trace }, mine: true }
  const all = () => recs.flatMap((r) => (r.put?.post ? [{ ...r.put.post, author: r.put.post.by, trace: recs.find((q) => q.put?.id === `~trace:${r.put.post.id}`)!.put.trace }] : []))
  const a: any = { reader: 'me', state: async () => ({ me, own: [mine], posts: [...all(), mine], tracks: recs.flatMap((r) => (r.put?.track ? [r.put.track] : [])), friends: all().map((p) => p.author), people: [me, sample], acts: { block: new Map() } }), dress: async (p: unknown) => p, post: async (id: string) => [...all(), mine].find((p) => p.id === id), keep: async (ops: unknown[]) => void recs.push(...ops), notKept: (e: unknown) => { throw e } }
  const anna = await importPost(a, lapOf('Anna', 50)), kept = JSON.stringify(recs)
  same("a sample driver's handle gets a number, and the lap is nobody's record", [anna.added, anna.post.author.handle, anna.post.author.id, anna.post.source, anna.post.mine], [true, 'anna_2', 'f:anna:Anna', 'file', undefined])
  same('the same again is the one that is here', [(await importPost(a, lapOf('Anna', 50))).added, JSON.stringify(recs) === kept], [false, true])
  await refused("another's name on it", () => importPost(a, { ...lapOf('Anna', 50), author: lapOf('Bob', 50).author }), /here already, from Anna/)
  await refused('a lap of another track, taken in', () => importPost(a, { ...lapOf('Bob', 50), track: lapOf('Bob', 50, 300).track }), /track it names/)
  same('nothing of either is kept', JSON.stringify(recs) === kept, true)
  same('my own lap sent back is mine, and no copy', [(await importPost(a, lapOf('Me', 61))).post.id, JSON.stringify(recs) === kept], ['u-1', true])
  same("a third person's lap: the one that is here, or none", [(await known(a, lapOf('Anna', 50)))?.id, await known(a, lapOf('Carl', 50)), await known(a, lapOf('Carl', 49))], [anna.post.id, null, null])
}

// WEB-288: whose a file is. Two people are never made one, nor one two, without the reader's word.
{
  const { doubtOf, earlier, rawOf, whoOf } = await import('./person'), dan = { id: 'f:dan:Dan', name: 'Dan', avatarSeed: 11 }, none = new Map<string, string>()
  const a = { id: 'a', author: dan, seed: 11 }, b = { id: 'b', author: dan, seed: 11 }, c = { id: 'c', author: dan, seed: 22 }, d = { id: 'd', author: { id: 'f:danny:Danny', name: 'Danny', avatarSeed: 11 }, seed: 11 }, e = { id: 'e', author: { id: 'f:mia:Mia', name: 'Mia', avatarSeed: 5 }, seed: 5 }
  same('name, handle and helmet alike: one driver', [rawOf(a), rawOf(b), doubtOf(b, [a], none)], ['f:dan:Dan', 'f:dan:Dan', null])
  same('another helmet: two until it is said', [rawOf(c), doubtOf(c, [a, b], none)], ['f:dan:Dan#22', { as: 'f:dan:Dan', name: 'Dan', why: 'helmet' }])
  same('another name in that helmet: two until it is said', doubtOf(d, [a], none), { as: 'f:dan:Dan', name: 'Dan', why: 'name' })
  same('nobody like it', doubtOf(e, [a, b, c, d], none), null)
  const said = new Map([['f:dan:Dan#22', 'f:dan:Dan'], ['f:danny:Danny', 'f:danny:Danny']])
  same('said: one, and not one', [whoOf(rawOf(c), said), doubtOf(c, [a], said), whoOf(rawOf(d), said), doubtOf(d, [a], said)], ['f:dan:Dan', null, 'f:danny:Danny', null])
  same('round and round is no way out', whoOf('x', new Map([['x', 'y'], ['y', 'x']])).length, 1)
  const you = (id: string) => ({ id, author: { id: 'f:you:You', name: 'A friend', avatarSeed: 7 }, seed: 7 })
  same('those without a name are nobody in particular', [rawOf(you('1')) === rawOf(you('2')), doubtOf(you('2'), [you('1')], none)], [false, null])
  same('by the day driven, else sent, else opened', [{ createdAt: 2, at: 1, drivenOn: '2026-12-01' }, { createdAt: 1, at: 3, drivenOn: '2026-12-02' }, { createdAt: 2, at: 4 }].sort(earlier).map((x) => x.at), [1, 3, 4])
}
// A lap that came beside another in one file is no visit: the lap it came with has none before it, nor is it the one before the next.
{
  const { lapBefore } = await import('./letters'), of = (id: string, who: string, track: string, sent: boolean): any => ({ lap: { id, author: { id: who }, track: { id: track } }, ...(sent ? { letter: {} } : {}) })
  const all = [of('beside', 'dan', 't', false), of('first', 'dan', 't', true), of('mia', 'mia', 't', true), of('far', 'dan', 'u', true), of('beside2', 'dan', 't', false), of('second', 'dan', 't', true)]
  same('the lap before', ['first', 'second', 'beside2', 'mia', 'far', 'none'].map((id) => lapBefore(all, id)?.lap.id ?? null), [null, 'first', null, null, null, null])
}
// Two sessions of one day are no two days.
{
  const { otherSays } = await import('./otherDay'), at = new Date(2026, 11, 20, 15).getTime(), h = 3600e3
  same('a morning and the day before', [at - 5 * h, at - 20 * h].map((then) => otherSays(then, at)), [{ title: 'Another session', before: 'An earlier session' }, { title: 'Another day', before: 'An earlier day' }])
}
// What became of a note: the corners noted, three at most, and no more than was measured.
{
  const { cornersOf, moved } = await import('./moved'), at = (n: number) => n / 10, corners = [1, 2, 3, 4, 5].map((n) => ({ n, enter: at(n), apex: at(n) + 0.03, exit: at(n) + 0.06, part: n - 1 }))
  const ms = [[5000, 5300, 5050], [5000, 5200, 5150], [5000, 5100, 4700], [5000, 5400, 5400], [5000, 5000, 4000]], laps = [0, 1, 2].map(() => ({ lap: { lengthM: 1000 }, real: true })), hole = { holes: [] as [number, number][] }
  const cmp: any = { laps, corners, parts: corners.map((c, i) => ({ name: `C${c.n}`, corner: c.n, from: c.enter, to: c.exit, ms: ms[i], level: [100, 100, 100] })), spans: [hole, hole, hole] }, note = (atM: number, toM?: number) => ({ id: 'n', atM, ...(toM ? { toM } : {}), text: `at ${atM}` })
  same('a note is about its corner; one over the whole lap about none', [...cornersOf(cmp, [note(130), note(200, 260), note(0, 900)] as any)], [[1, 'at 130'], [2, 'at 200']])
  const all = new Map(corners.slice(0, 4).map((c) => [c.n, '']))
  same('three, by what was lost then; level under what the part asks for; C5 is not read', moved(cmp, all, { old: 1, now: 2, other: 0 }).map((c) => [c.n, c.ms, c.level]), [[1, -250, false], [2, -50, true], [4, 0, true]])
  same('nothing where GPS was away', moved({ ...cmp, spans: [hole, hole, { holes: [[0.1, 0.12]] }] }, new Map([[1, '']]), { old: 1, now: 2, other: 0 }), [])
  same('nothing where the laps were not matched', moved({ ...cmp, laps: [laps[0], laps[1], { ...laps[2], real: false }] }, all, { old: 1, now: 2, other: 0 }), [])
}

{
  const n60 = 'n'.repeat(60), called = (name: string) => { const l: any = lapOf('Anna', 50); return checkLap({ ...l, author: { ...l.author, name } }) }, refused = (() => { try { called(`${n60}n`); return false } catch { return true } })()
  same('a name of 60 letters, in a lap and in a letter; none of 61', [called(n60).author.name === n60, refused, personOf({ handle: 'nn', name: n60, avatarSeed: 1 })?.name === n60, personOf({ handle: 'nn', name: `${n60}n`, avatarSeed: 1 })], [true, true, true, null])
}

console.log(bad ? `${bad} did not hold` : 'a letter in a lap file, right and wrong: all held')
process.exit(bad ? 1 : 0)
