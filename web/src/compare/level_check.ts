// SRV-97.1: where Compare says "Level, GPS can't tell", no other place says that one lap is quicker. Two halves. `npm run check -- level`; what the server answers: server/scripts/try/level.mjs.
// 1. Every place that says who is quicker by a function of its own is asked about the same made-up pairs of two drivers as Compare (twoTruth.ts), and has to say what Compare does.
// 2. The source is read for places: a file that holds two lap times against each other has to ask compare/level.ts, or stand below with what it does with them. So a new place is red by itself. That
//    `placeLevel` and `placeFor` are not asked without the two lines the types see to.
import { readFileSync, readdirSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { NONE } from '../boards/lined'
import { loadCore } from '../core'
import { type DayPage } from '../community/types'
import { levelIn } from '../duels/score'
import type { ActivityItem, LapPost, User } from '../social/contracts'
import { exploreOf, nearest, sharedTracks } from '../social/discover'
import { itemsOf } from '../social/items'
import type { LocalApi, State } from '../social/localApi'
import { honoursOf, rankLaps, recordBook } from '../social/maths'
import { score } from '../social/score'
import { learnFromOf, standingOf } from '../social/standing'
import { sinceSaid, wayOf } from '../social/came'
import { withOwn } from '../social/strive'
import { toldOf } from '../social/win'
import * as lines from './apart'
import { isLevel, lapLevel, placeLevel, slotLevel } from './level'
import { type Receiver, TRACKS, circuitOf } from './truth'
import { driverOf, pairOf } from './twoTruth'

// The page round it: there, and nothing comes of asking it (as days/recap_check.ts has it).
const none: object = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? [][Symbol.iterator] : k === 'then' ? undefined : none), apply: () => none, set: () => true })
for (const k of ['document', 'matchMedia', 'localStorage']) Object.defineProperty(globalThis, k, { configurable: true, value: none })
Object.assign(globalThis, { Path2D: class {}, self: globalThis })
const [{ paintDay }, { challenge, challenges, withChallenges }] = await Promise.all([import('../days/recap'), import('../social/groups')])

let failed = 0, held = 0
const holds = (is: boolean, what: string): void => { held++; if (!is) { failed++; console.error(`level: ${what}`) } }
const linesOf = lines.linesOf ?? NONE, NOW = Date.now(), DAY = 864e5, nobody: User[] = [], track = { id: 't', name: 'T', country: '', lengthM: 1000, outline: [] as [number, number][] }
const user = (id: string): User => ({ id, handle: id, name: id, avatarSeed: 1, bio: '', homeTrackId: null }), [anna, bo] = [user('anna'), user('bo')], even = (by: number | null | undefined, s?: number): boolean => by != null && isLevel(by, s)
const state = (posts: LapPost[]): State => ({ me: anna, posts, own: [], tracks: [track], people: [anna, bo], acts: new Proxy({}, { get: () => new Map() }), recs: [{ id: 'challenge:x', challenge: { title: 'X', trackId: 't', vehicleClass: 'Senior', startsAt: NOW - 9 * DAY, endsAt: NOW + DAY } }] }) as unknown as State
/** What a picture has written on it. */
const written = (paint: (c: never) => void): string => { const said: string[] = [], grad = () => ({ addColorStop() {} }), own: Record<string, unknown> = { measureText: (t: string) => ({ width: t.length * 20 }), fillText: (t: string) => void said.push(t), createLinearGradient: grad, createRadialGradient: grad }; paint(new Proxy(own, { get: (o, k: string) => o[k] ?? (() => {}), set: (o, k: string, v) => { o[k] = v; return true } }) as never); return said.join(' ') }
type Asks = (slow: LapPost, quick: LapPost, own: LapPost) => boolean | Promise<boolean>
/** The slower lap is anna's, posted first, and she reads; the quicker is bo's; `own`: the quicker one, had it been hers. */
const PLACES: Record<string, Asks> = {
  'wherever two laps are shown side by side': (a, b) => isLevel(a.lapTimeS - b.lapTimeS, lapLevel(a, b)),
  'the badge under a lap: a record': (a, b) => { const h = honoursOf([a, b]).honours.get(b.id)!; return even(h.byS, h.levelS) },
  'the badge under a lap: a personal best': (a, _, o) => { const h = honoursOf([a, { ...a, id: 'first', createdAt: 1, lapTimeS: 20, author: bo }, o]).honours.get(o.id)!; return h.kind === 'best' && even(h.byS, h.levelS) },
  'Home and Explore: the record that fell': (a, b) => { const all = [a, b], { honours } = honoursOf(all); for (const p of all) p.honour = honours.get(p.id); const [r] = exploreOf({ posts: all, comments: [], now: NOW, saves: () => 0, tracks: [], drivers: [], hides: () => false }).records; return even(r!.byS, r!.levelS) },
  'the record book': (a, b) => { const r = recordBook([a, b], linesOf)[0]!.classes[0]!; return even(r.marginS, r.levelS) && even(r.history[0]!.byS, r.history[0]!.levelS) },
  'a leaderboard': (a, b) => { const [one, two] = rankLaps([a, b]); return isLevel(two!.gapS, placeLevel(one!.post, two!.post, linesOf(one!.post, two!.post))) },
  'Activity: a record lost': (a, b) => said(itemsOf(anna.id, [a, b], [], [], [], () => false, [], () => false), 'beaten'),
  'Activity: a rival got ahead': (a, b) => said(withOwn([], anna, [a, b], [], new Map([[bo.id, 0]]), () => false), 'rival'),
  'Activity: passed in a challenge': (a, b) => said(withChallenges(state([a, b]), []), 'passed'),
  'the list of challenges': async (a, b) => { const [c] = await challenges({ state: async () => state([a, b]) } as unknown as LocalApi); return !!c!.level },
  'the list of challenges: the reader among them': async (a, b) => { const [c] = await challenges({ state: async () => state([a, b]) } as unknown as LocalApi); return !!c!.me!.level },
  'a challenge': async (a, b) => { const c = await challenge({ state: async () => state([a, b]) } as unknown as LocalApi, 'x'); return !!c.level },
  'Two drivers: the score': (a, b) => score([{ a, b }]).join() === '0,0',
  'Two drivers: the one line': (a, b) => nearest(sharedTracks([a, b], anna.id, bo.id))!.level,
  'whose lap to learn from': (a, b) => { const l = learnFromOf(anna.id, [a, b], [], () => false)!; return isLevel(l.laps[0]!.byS, lapLevel(l.laps[0]!.post, l.mine)) },
  // The slower on the first day, the quicker on the next: both are one driver's.
  'how far somebody came: Progress, My drivers, a review': (a, _, o) => { for (const p of [a, o]) lines.showLine(p.id, p.trace); return !sinceSaid(wayOf([a, o])!).moved },
  'what is said as a lap is posted': (a, _, o) => /too close|less than GPS/.test(toldOf(o, { ...standingOf(o, [a, o]), goals: [] }).text),
  'a duel on the best lap': (a, b) => isLevel(a.lapTimeS - b.lapTimeS, levelIn('best', [a, b], [null, null], linesOf)),
  'the picture of a day': (a, b) => /LEVEL/.test(written((c) => paintDay(c, 1350, { track, date: '2026-12-01', people: nobody } as unknown as DayPage, [b, a], null))),
}
const said = (all: ActivityItem[], kind: ActivityItem['kind']): boolean => { const i = all.find((x) => x.kind === kind); if (!i) throw new Error(`nothing is told of ${kind}`); return even(i.lap!.lapTimeS - i.by!.lapTimeS, i.levelS) }

const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url))), sky = (roamM: number): Receiver => ({ gps: 'GPS9', noise: 1.9, driftS: roamM ? 30 : 90, lagS: 0.46, roamM })
const tally = new Map(Object.keys(PLACES).map((k) => [k, { quicker: 0, level: 0, n: 0 }]))
let asks = 0, open = 0
for (const roamM of [0, 2, 4]) for (const [k, legs] of Object.values(TRACKS).entries()) {
  const c = circuitOf(legs), q = 31000 + 1000 * k + roamM, [x, y] = [driverOf(core, c, q + 1, sky(roamM), 6), driverOf(core, c, q + 2, sky(roamM), 6)]
  for (const [i, j] of [[1, 2], [3, 1], [2, 3]] as const) {
    const one = x.laps[i], two = y.laps[j]
    if (!one || !two) continue
    // A lap's own word on its time (openMs) counts of both in Compare and of the quicker one alone where laps have places (SRV-34.2): left out, so that one rule is asked of all.
    const bare = (t: typeof one.tele) => { const { openMs: _, ...rest } = t; return rest }, [ta, tb] = [bare(one.tele), bare(two.tele)], pair = pairOf({ ...one, tele: ta }, { ...two, tele: tb }, []), limit = slotLevel(pair.a)
    for (const g of [0.05, 0.12, 0.2, 0.3, 0.45, 0.7, 1.1]) {
      const id = `${roamM}-${k}-${i}`, post = (of: User, n: number, lapTimeS: number, trace: LapPost['trace']): LapPost => ({ id: `${id}-${of.id}-${n}`, author: of, track, lapTimeS, createdAt: NOW - (3 - n) * DAY, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', sectorsS: [], trace, likeCount: 0, commentCount: 0, likedByMe: false })
      const a = post(anna, 1, 50 + g, ta), b = post(bo, 2, 50, tb), o = post(anna, 2, 50, tb), here = isLevel(g, limit)
      asks++; if (here) open++
      for (const [name, ask] of Object.entries(PLACES)) { const t = tally.get(name)!, is = await ask({ ...a }, { ...b }, { ...o }); t.n++; if (here && !is) t.quicker++; if (!here && is) t.level++ }
    }
  }
}
const pct = (n: number): string => `${((100 * n) / asks).toFixed(1)} %`
console.log(`level: ${asks} pairs of two drivers, 0.05 to 1.1 s apart, of which Compare calls ${open} level. Of all: says "quicker" where Compare says "level" / "level" where Compare does not`)
for (const [name, t] of tally) { console.log(`level: ${pct(t.quicker).padStart(7)} ${pct(t.level).padStart(7)}  ${name}`); holds(t.quicker <= 0.01 * asks && t.level <= 0.02 * asks, `${name}: says another than Compare`) }
holds(open > asks / 4 && open < (3 * asks) / 4, `Compare calls ${open} of ${asks} level: too few or too many to tell anything`)

// ---- every place there is
/** Files that hold two lap times against each other and ask nobody how level they are, for they do not say who is quicker. */
const LET: Record<string, string> = {
  'reviews/since.ts': 'takes no lap that is quicker than the one the server counts; how far two are apart it says of a corner alone, by that corner’s own level',
  'reviews/facts.ts': 'which lap to hold it against as well: how far the two are apart is told corner by corner, with its limit',
  'compare/ownLaps.ts': 'whether two of one’s own are the very same lap, shared and as recorded',
  'drivers/words.ts': 'whom it says is behind, and how sure, is social/came.ts’s', 'social/MyTracks.tsx': 'the same', 'social/cameLines.ts': 'finds which pairs are to be read',
  'watch/Lap.tsx': 'whom it says is quicker, and how sure, is social/quicker.ts’s', 'social/Activity.tsx': 'of those that lost something (activityRows.tsx `lost`)', 'social/Left.tsx': 'which of one’s own laps to lead to', 'social/openHero.tsx': 'how far apart, and of nobody that they were quicker',
  'badges/earn.ts': 'the best of a day; that a best is one is celebrated, sure or not (SRV-34.4)', 'boards/lined.ts': 'finds which pairs are to be asked about',
  'community/api/days.ts': 'an order', 'community/api/puzzle.ts': 'pairs to choose from: which is quicker is read off Compare’s answer', 'community/scenes.ts': 'the sample’s drivers', 'community/scenes/analyses.scene.ts': 'the sample’s drivers',
  'community/scenes/messages.scene.ts': 'the sample’s drivers', 'community/scenes/reviews.scene.ts': 'the sample’s drivers', 'community/scenes/threads.ts': 'the sample’s drivers', 'compare/CompareStart.tsx': 'which lap goes first', 'compare/Picker.tsx': 'finds the next one to offer', 'compare/RaceLadder.tsx': 'the figure alone, in Compare',
  'compare/Always.tsx': 'whose lap is looked at', 'compare/cardMeasure.ts': 'which lap to open beside it', 'compare/store.ts': 'the figure alone, in Compare', 'friends/letters.ts': 'each one’s best',
  'clubs/Result.tsx': 'an order, and figures; which are too near is said under it (clubs/order.ts)', 'pages/ClubDayPage.tsx': 'an order, and figures; how near they are is said under it (clubs/order.ts)', 'recap/work.ts': 'the best of a month', 'social/LapPage.tsx': 'which lap goes first, and whether a goal is offered', 'social/OwnRecordings.tsx': 'which lap goes first', 'social/Progress.tsx': 'where a figure is drawn', 'social/localApi.ts': 'the distance to the record, a figure',
  'social/reactions.ts': 'the sample’s drivers', 'social/standing.ts': 'an order, and figures', 'social/taste.ts': 'a pair to show', 'social/SideBySide.tsx': 'which lap goes first', 'watch/around.ts': 'who is next',
}
const src = fileURLToPath(new URL('..', import.meta.url)), files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !/check|hostile|Truth\.ts$/i.test(f)), TWO = /lapTimeS\W{0,4}\s*[-<>]=?\s*[^;\n]{0,24}?lapTimeS/, ASKS = /\b(isLevel|lapLevel|placeLevel|placeFor|levelFor|gainLevel|slotLevel|ownLevel)\(/
/** Without what puts laps in order: a list says nothing by that. */
const text = (f: string): string => readFileSync(src + f, 'utf8').split('\n').map((l) => { const i = l.indexOf('.sort('); return i < 0 ? l : l.slice(0, i) }).join('\n')
const two = files.filter((f) => TWO.test(text(f))), quiet = two.filter((f) => !ASKS.test(readFileSync(src + f, 'utf8')))
for (const f of quiet) holds(f in LET, `${f} holds two lap times against each other and does not ask compare/level.ts whether they are level. Ask \`lapLevel\`, or say in level_check.ts what it does with them`)
for (const f of Object.keys(LET)) holds(two.includes(f), `${f} is let off in level_check.ts, but holds no two lap times against each other any more`)
// A gap is coloured by its sign unless it is told under what it is level.
for (const f of files) for (const [tag] of readFileSync(src + f, 'utf8').matchAll(/<DeltaPill\b[^\n]*?\/>/g)) if (TWO.test(tag)) holds(/\blevel=/.test(tag), `${f}: a gap of two laps without \`level\`: ${tag.slice(0, 90)}`)
// And whatever says so in words says close by when they are level: a claim may rest on a figure that came from elsewhere (`byS`, `leader`).
const CLAIM = /\bleads\b(?! to)|\bs (quicker|slower|ahead|behind)\b|ahead of you|\bis quicker\b|Won by/, OR = /level|\beven\b|less than GPS|too close|UNSURE|whoSaid|besideSaid|lost\(i\)|'A draw|= leadOf|chase\b/i
/** Said of something else: file, and words of the line. */
// clubs/race.ts: heats a timekeeper timed, and one driver against themselves; no GPS is in it.
const SAID: [string, string][] = [['clubs/race.ts', 'quicker in heat'], ['social/Goals.tsx', 'Reached on'], ['recap/words.ts', 'than on lap'], ['stories/StoryScene.tsx', 'of the votes'],
  ['pages/PuzzlePage.tsx', 'a.totalMs'], ['recap/picture.ts', 'quicker there'], ['social/Challenges.tsx', 'won.length > 1'], ['social/Challenges.tsx', '<Board rows'], ['social/Goals.tsx', 'none to look for'], ['social/Goals.tsx', 'than that already'], ['social/Versus.tsx', 'd.won[0]'], ['social/localApi.ts', 'is quicker already']]
const words = files.filter((f) => !/^(analysis|app|compare|video|export)\//.test(f)).flatMap((f) => { const l = readFileSync(src + f, 'utf8').split('\n'); return l.flatMap((x, i) => (!/^\s*(\/?\*|\/\/)/.test(x) && CLAIM.test(x.replace(/\/\/ .*|\/\*.*?\*\/|(who|which lap) is quicker/gi, '')) && !OR.test(l.slice(Math.max(0, i - 4), i + 1).join('\n')) ? [[f, x.trim()] as const] : [])) })
for (const [f, x] of words) holds(SAID.some(([g, w]) => g === f && x.includes(w)), `${f} says who is quicker, and nothing close by of when they are level: ${x.slice(0, 160)}`)
for (const [g, w] of SAID) holds(words.some(([f, x]) => f === g && x.includes(w)), `${g} ("${w}") is let off in level_check.ts and says no such thing any more`)
// Who was quicker is one sentence with a name and a figure, and of two too near it says "by the clock" and that it is not sure; nothing beside it says otherwise (SRV-97.5, .6). The words of Activity, drawn: no call to beat, no sign.
// A page's styles are nothing here, and a build's settings are none.
registerHooks({ resolve: (spec, c, next) => (spec.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true } : next(spec, c)), load: (url, c, next) => { const r = next(url, c); return url.includes('/src/social/activityRows') ? { ...r, source: String(r.source).replace(/import\.meta\.env/g, '({})') } : r } })
Object.assign(globalThis, { location: { search: '', hash: '', pathname: '/', href: 'http://pacer.test/' }, addEventListener: () => {} })
const { LOOKS, lost } = await import('../social/activityRows'), flat = (v: unknown): string => (v == null || typeof v === 'boolean' ? '' : Array.isArray(v) ? v.map(flat).join('') : typeof v === 'object' ? flat((v as { props?: { children?: unknown } }).props?.children) : String(v))
const { whoSaid, besideSaid, thanSaid } = await import('../social/quicker')
const SAYS: [string, string][] = [[whoSaid('Ivo', 'you', -0.146, 0.07), 'Ivo was 0.146 s quicker than you'], [whoSaid('Ivo', 'you', 0.146, 0.07), 'You were 0.146 s quicker than Ivo'], [whoSaid('you', 'Ivo', -0.146, 0.07), 'You were 0.146 s quicker than Ivo'], [whoSaid('Ivo', 'Hana', 0.162), 'Hana was 0.162 s quicker than Ivo'],
  [whoSaid('Hana', 'you', 0.016), 'By the clock you were 0.016 s quicker than Hana, too close for GPS to be sure'], [whoSaid('Ivo', 'Hana', -0.016), 'By the clock Ivo was 0.016 s quicker than Hana, too close for GPS to be sure'], [whoSaid('Ivo', 'Hana', -0.5, 0.07, 'T'), 'Ivo was 0.500 s quicker than Hana at T'], [whoSaid('Ivo', 'you', 0), 'You and Ivo: the same time'], [besideSaid(-0.146, 0.07, 'you'), '0.146 s quicker than you'], [besideSaid(0.3, 0.07, 'you'), '0.300 s slower than you'], [besideSaid(-0.016, 0.07, 'you'), '0.016 s quicker than you, too close for GPS to be sure'], [besideSaid(0.3, 0.07, 'you', 'T'), '0.300 s slower than you at T'],
  [thanSaid(0.146, 0.07), '0.146 s slower'], [thanSaid(-0.016), '0.016 s quicker, not sure'], [thanSaid(0), 'Same time']]
for (const [is, was] of SAYS) holds(is.replace(/\u00a0/g, ' ') === was, `"${is}", not "${was}"`)
for (const kind of ['beaten', 'rival', 'passed'] as const) for (const [byS, near] of [[0.016, true], [0.9, false]] as const) {
  const lap = { id: 'a', trackName: 'T', vehicleClass: 'Senior' as const, lapTimeS: 50 + byS }, i: ActivityItem = { id: kind, kind, at: 0, who: bo, lap, by: { id: 'b', lapTimeS: 50 }, challenge: { id: 'x', title: 'X' }, levelS: 0.2 }, look = LOOKS[kind]!, act = look.act!(i)!, said = `${flat(look.text({ key: '', kind, items: [i], at: 0 }))} [${act.label}]`.replace(/\u00a0/g, ' ')
  holds(/too close for GPS/i.test(said) === near && /was 0\.900 s quicker than/.test(said) !== near && said.includes(`${byS.toFixed(3)} s`) && /beat/i.test(act.label) !== near && !!act.strong !== near, `Activity, ${kind} by ${byS} s: ${said}`)
}
holds(!lost({ kind: 'beaten', lap: { lapTimeS: 50.016 }, by: { lapTimeS: 50 }, levelS: 0.2 } as ActivityItem) && lost({ kind: 'corner-lost', lap: { lapTimeS: 50.016 }, by: { lapTimeS: 50 }, levelS: 0.2 } as ActivityItem) && (readFileSync(src + 'social/Activity.tsx', 'utf8').match(/&& lost\(i\)/g) ?? []).length === 2, 'the head of Activity: a place is lost, or somebody to be beaten, though they are level; or a corner lost is not')
const people = files.filter((f) => !/^(compare|app|analysis|analyses|export|clubs|days|reviews|talk|store|recap|video)\//.test(f)), signs = (f: string): boolean => /<DeltaPill\b|\bgap\((?!\))[^)]/.test(readFileSync(src + f, 'utf8').replace(/^import .*$/gm, ''))
/** What calls to beat somebody says close by what it is when they are too near. */
for (const f of files) for (const x of readFileSync(src + f, 'utf8').split('\n')) if (/['">]Beat (it|this week)\b/.test(x) && !["'corner-lost':", '{chase ?'].some((w) => x.includes(w))) holds(/\beven\b|level\b[^`'"]*\?/i.test(x), `${f} calls to beat somebody who may be too near to say: ${x.trim().slice(0, 140)}`)
/** A figure beside two people that is said by hand has its doubt on the same line. Not the clock while they drive (watchHud): the page says of the whole lap how sure it is. */
for (const f of people.filter((f) => !/^(social\/quicker|kit\/marks|watch\/|social\/watchHud)/.test(f)).concat('recap/picture.ts', 'pages/RecapPage.tsx')) for (const x of readFileSync(src + f, 'utf8').split('\n')) if (/(\bsecs\(|byS\.toFixed\(3\)).*(ahead|behind|quicker than|\bapart\b|\bfrom\b)/.test(x)) holds(/to be sure|to tell|\$\{FAR\}|lost\(i\)|\{chase \?|slower than the record|own \?|from lap /.test(x), `${f} gives a gap of two and no doubt: ${x.trim().slice(0, 140)}`)
/** Outside Compare and what is worked out of one's own recording: no sign, no arrow, and no "level" beside two people. A column keeps its +; tables of corners are Compare's. */
const SIGNED: Record<string, string> = { 'boards/Board.tsx': 'the column of a list in order of time', 'social/LapMore.tsx': 'the same', 'social/Corners.tsx': 'a table of corners', 'social/Versus.tsx': '', 'social/Progress.tsx': 'one driver’s own', 'social/Library.tsx': 'one’s own recordings', 'social/SessionPage.tsx': 'laps of one session', 'social/MineCompare.tsx': 'one’s own two laps', 'social/draw.ts': 'under a chart', 'watch/begin.ts': 'what a corner costs', 'watch/Two.tsx': 'what a corner costs', 'pages/RecapPage.tsx': 'one’s own gain', 'pages/CardPage.tsx': 'one corner', 'stories/StoryScene.tsx': 'the votes of a poll', 'cards/DuoClip.tsx': 'under a film', 'cards/paint.ts': 'a picture’s table', 'social/Goals.tsx': 'what is left to a goal', 'social/Logbook.tsx': 'one’s own', 'kit/marks.tsx': 'draws it', 'kit/dev.tsx': 'shows it' }
delete SIGNED['social/Versus.tsx']
for (const f of people) if (signs(f)) holds(f in SIGNED, `${f} gives how far apart two are with a sign or an arrow: say it with social/quicker.ts, or why not in level_check.ts`)
for (const f of Object.keys(SIGNED)) holds(signs(f), `${f} is let off in level_check.ts and signs nothing any more`)
for (const f of people) for (const [w] of readFileSync(src + f, 'utf8').replace(/\/\/ .*|\/\*.*?\*\//g, '').matchAll(/Dead level|dead heat|[Tt]oo close (?!for GPS to (tell|be sure)|to be sure)(to|for)[^`'"<]{0,24}|(?<=['"`>])(is |are )?[Ll]evel (with|at) [^'"`<]{0,20}/g)) holds(/^social\/(Goals|lesson)/.test(f), `${f}: "${w}": how near two are is said by social/quicker.ts`)
console.log(`level: ${two.length} files hold two lap times against each other, ${two.length - quiet.length} of them ask how level they are, ${quiet.length} say of nobody that they are quicker`)
console.log(failed ? `level: ${failed} of ${held} failed` : `level: ${held} hold`)
process.exit(failed ? 1 : 0)
