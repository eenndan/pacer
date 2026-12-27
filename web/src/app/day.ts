// SRV-103: one driver's day at one track in one view: what got better, what did not, and the one thing to take into the next day. Out of what is worked out for a run beside the run
// before it (runs.ts), and every run beside one of them, so that all are measured on one line. Pure, no DOM. Held by `npm run check -- oneday`, on made-up days whose truth is known.
import { comparable, type Diary, kartPair } from '../analysis/diary'
import { MORE, NONE } from './lead'
import { about, cap, type Both, came, enough, type Facts, type Kind, list, MIN_LAPS, s2, type Since, TO, wide } from './runs'

export interface Run {
  /** "09:00", as its owner knows it. */ at: string; best: number; /** Clean laps. */ clean: number
  /** Beside the run all are measured on, each corner with its way out, up to the next; null: it is that one. */ facts: Facts | null
  /** Beside the run before it; null for the first. */ since: Since | null
  /** What its first page says first, `n` by the numbers of the run all are measured on; null: nothing stands out there. */ lead: { n: number; kind: Kind; why: string; lost: string } | null
  /** What it says instead, with no corner to start with. */ none?: string
  diary?: Diary | null
}
/** A corner in one run: s over the quickest run there. `top`: it is that one, or GPS cannot tell them apart. null: too few laps. */
export type Cell = { over: number; top: boolean } | null
export interface Learned { n: number; run: number; how: string; s: number; /** Gone again by the last run. */ lost: boolean }
export interface Day {
  best: number; /** Under it two best laps are level, s. */ gps: number; /** Others whose best lap is as good, as far as GPS can tell. */ alike: number[]
  usual: (number | null)[]; /** The usual lap over that of the quickest run. */ lap: Cell[]
  corners: { n: number; cells: Cell[] }[]
  next: { n: number; kind: Kind; why: string; lost: string; /** The runs whose page said so. */ said: number[] } | { learned: Learned } | null
  learned: Learned[]
  /** As the table has it: below 0 a corner that was slower in the first run that has laps enough, and is not in the last; above 0 one that is slower in the last than in the quickest run. s, the largest first. */
  moved: { n: number; s: number }[]; /** The usual lap so; 0: no difference. */ lapS: number; ends: [number, number] | null; /** So many corners could be read in both. */ read: number
  /** Advice that was not followed, or brought nothing, by the last run. */ open: { n: number; run: number }[]
  /** What was otherwise between the first and the last. */ differ: string[]
}
type Place = [mid: number, half: number, n: number, level: number] | null
/** What is left open of the difference of two runs in one corner: GPS, and the laps' own spread (runs.ts). */
const leaves = (a: NonNullable<Place>, b: NonNullable<Place>): number => Math.max(a[3], b[3], wide(Math.min(a[2], b[2])) * 0.929 * Math.hypot(a[1] / Math.sqrt(a[2]), b[1] / Math.sqrt(b[2])))

export function dayOf(runs: readonly Run[], numbers: readonly number[]): Day {
  const best = runs.reduce((b, r, i) => (r.best < runs[b]!.best ? i : b), 0), gps = Math.max(0.07, ...runs.map((r) => r.facts?.wide ?? 0))
  const place = (of: Both | null | undefined, own: boolean, n: number): Place => (!of || n < MIN_LAPS || (own ? of[4] : of[5]) < MIN_LAPS ? null : own ? [of[0], of[2], of[4], of[6]] : [of[1], of[3], of[5], of[6]])
  // The run all are measured on is in every pair: any that could be read has it.
  const at = numbers.map((_, i) => runs.map((r) => (r.facts ? place(r.facts.corners[i]?.of, false, r.clean) : place(runs.map((q) => q.facts?.corners[i]?.of).find((x) => x && enough(x)), true, r.clean))))
  const corners = numbers.map((n, i) => { const v = at[i]!, top = v.reduce<Place>((a, b) => (b && (!a || b[0] < a[0]) ? b : a), null); return { n, cells: v.map((x): Cell => x && top && { over: x[0] - top[0], top: x[0] - top[0] < leaves(x, top) }) } })
  const laps = runs.map((r): [mid: number, se: number, n: number] | null => { if (r.clean < MIN_LAPS) return null; const own = r.facts ? r.facts.laps?.slice(2) : runs.map((q) => q.facts?.laps).find((x) => x)?.slice(0, 2); return own ? [own[0]!, own[1]!, r.clean] : null })
  const usual = laps.map((x) => x?.[0] ?? null), quick = laps.reduce((a, b) => (b && (!a || b[0] < a[0]) ? b : a), null), lap = laps.map((x): Cell => x && quick && { over: x[0] - quick[0], top: x[0] - quick[0] < Math.max(gps, wide(Math.min(x[2], quick[2])) * Math.hypot(x[1], quick[1])) })

  const learned: Learned[] = [], open: Day['open'] = [], last = runs.length - 1
  runs.forEach((r, k) => {
    const a = r.since?.asked, was = runs[k - 1]?.lead
    if (a && was) {
      if (a.did !== false && came(r.since!) === 'gain') {
        const v = at[numbers.indexOf(was.n)], [then, now, end] = [v?.[k - 1], v?.[k], v?.[last]]
        learned.push({ n: was.n, run: k, how: a.did ? a.how : '', s: a.s!, lost: k < last && !!then && !!now && !!end && end[0] - now[0] >= leaves(end, now) && then[0] - end[0] < leaves(then, end) })
        for (let i = open.length; i--; ) if (open[i]!.n === was.n) open.splice(i, 1)
      }
    }
    if (r.lead && !open.some((o) => o.n === r.lead!.n)) open.push({ n: r.lead.n, run: k })
  })
  // What a later run's page no longer said, and what was done there, is not left to do; the last page's is.
  const stays = open.filter((o) => runs[last]!.lead?.n === o.n || !runs.slice(o.run + 1).some((r) => r.clean >= MIN_LAPS && r.lead?.n !== o.n))
  const said = stays.find((o) => o.n === runs[last]!.lead?.n) ?? stays.at(-1), told = said && [...runs].reverse().find((r) => r.lead?.n === said.n)?.lead, gain = [...learned].sort((a, b) => +b.lost - +a.lost || a.s - b.s)[0]   // had, and lost again: that first
  const next: Day['next'] = said && told ? { ...told, said: runs.flatMap((r, k) => (r.lead?.n === said.n ? [k] : [])) } : gain ? { learned: gain } : null

  const full = runs.flatMap((r, k) => (r.clean >= MIN_LAPS ? [k] : [])), ends: Day['ends'] = full.length > 1 ? [full[0]!, full.at(-1)!] : null, [f, l] = ends ?? [0, 0]
  /** A gain is told only where the two ends by themselves show it: a tenth to the day's quickest may be half of that to its last. */
  const change = (v: readonly Cell[], least: number): number => { const [a, b] = [v[f], v[l]]; return !ends || !a || !b ? 0 : !b.top ? b.over : a.top || a.over - b.over < least ? 0 : b.over - a.over }, both = corners.filter((c) => ends && c.cells[f] && c.cells[l])
  const kart = kartPair(runs[f]!.diary, runs[l]!.diary), differ = ends ? [...(kart ? [`kart ${kart[0]} then, ${kart[1]} later`] : []), ...comparable(runs[f]!.diary, runs[l]!.diary)] : []
  const moved = differ.length ? [] : both.map((c) => ({ n: c.n, s: change(c.cells, leaves(at[numbers.indexOf(c.n)]![f]!, at[numbers.indexOf(c.n)]![l]!)) })).filter((x) => x.s && !learned.some((q) => q.n === x.n && (x.s < 0 || q.lost))).sort((a, b) => Math.abs(b.s) - Math.abs(a.s))
  return { best, gps, alike: runs.flatMap((r, k) => (k !== best && r.best - runs[best]!.best < gps ? [k] : [])), usual, lap, corners, next, learned, moved, lapS: differ.length ? 0 : change(lap, 0), ends, read: both.length, open: stays, differ }
}

// ---- in words -----------------------------------------------------------------------------------------------------------
export interface DaySays { /** Whether the ends of the day could be held against each other. */ told: boolean; next: [what: string, why: string]; better: string[]; not: string[]; /** Under both, where the two ends of the day are held against each other. */ note: string }
const MOST = 3
export function saysOfDay(d: Day, runs: readonly Run[]): DaySays {
  const at = (k: number): string => runs[k]!.at, x = d.next, last = runs.length - 1
  const none = runs[last]!.none ?? ''
  // Of 60 made-up days three of four that were sent to a corner for nothing had it named by one run alone, for 0.10 to 0.12 s; of 17 sent to the right one, two.
  const n = x && 'n' in x ? x : null, full = runs.filter((r) => r.clean >= MIN_LAPS).length, little = !!n && n.said.length < 2 && full > 2 && parseFloat(n.lost) < 0.15 && !d.moved.some((m) => m.n === n.n), what = !n ? '' : n.kind === 'none' ? `look at corner ${n.n}` : `${TO[n.kind]} ${n.kind === 'exit' ? 'of' : 'in'} corner ${n.n}`
  const next: DaySays['next'] = !x ? ['No one corner to start with', none && !none.startsWith(NONE) ? none : runs[last]!.clean < MIN_LAPS ? 'Your last run was too short to name one.' : MORE]
    : 'learned' in x ? [`Drive corner ${x.learned.n} as you did at ${at(x.learned.run)}`, `${x.learned.how ? `${cap(x.learned.how)}, and that` : 'That'} brought you ${about(x.learned.s)} a lap there. ${x.learned.lost ? 'By your last run it was gone again.' : 'Do it from the first lap.'}`]
    : [`${little ? 'Maybe ' : ''}${little ? what : cap(what)}`, `${x.kind === 'exit' ? 'It' : 'The corner'} cost you ${x.lost} a lap against your best there, in your run at ${at(x.said.at(-1)!)}${x.said.length > 1 ? `, and it was the first thing to do after ${x.said.length} of your ${runs.length} runs` : ''}.${little ? ` That is little, and only one run of ${full} says so: it may be chance. Try it for a few laps.` : ''}`]
  // Readers asked why the example is not the run with the best lap.
  if (x && 'learned' in x && x.learned.run !== d.best) { const c = d.corners.find((q) => q.n === x.learned.n)?.cells; if (c?.[x.learned.run]?.top && c[d.best]?.top === false) next[1] += ` Your best lap was at ${at(d.best)}, but this corner was slower then.` }
  const better = d.learned.map((l) => `Corner ${l.n}: ${l.how ? `${l.how} from ${at(l.run)} on` : `quicker from ${at(l.run)} on`}, ${about(l.s)} a lap.${l.lost ? ' By your last run that was gone again.' : ''}`), not: string[] = []
  const [f, l] = d.ends ?? [0, 0], end = l === last ? `in your last run (${at(l)})` : `in your run at ${at(l)}`, spans = { quicker: `${end} than ${f ? `at ${at(f)}` : `in your first (${at(f)})`}`, slower: `${end} than in your quickest there` }, [less, more] = [d.moved.filter((m) => m.s < 0), d.moved.filter((m) => m.s > 0)]
  const told = (v: Day['moved'], way: 'quicker' | 'slower'): string => {
    const span = spans[way]
    if (v.length >= 3 && v.length === d.moved.length && v.length >= 0.75 * (d.read - d.learned.length)) return `Almost every corner ${way} ${span}, most of all corner ${v[0]!.n} (${s2(v[0]!.s)}).`
    if (v.length === 1) return `Corner ${v[0]!.n}: ${s2(v[0]!.s)} ${way} ${span}.`
    return `Corners ${list([...v.slice(0, MOST).map((m) => `${m.n} (${s2(m.s)})`), ...(v.length > MOST ? [`${v.length - MOST} more`] : [])])}: ${way} ${span}.`
  }
  // A best lap that came down is a gain, though no usual one is: over "nothing for certain" four readers of four did not believe the page.
  const down = runs[0]!.best - runs[d.best]!.best
  if (!d.differ.length && down >= d.gps) better.unshift(`Your best lap: ${s2(down)} quicker at ${at(d.best)} than in your first run (${at(0)}).`)
  if (d.lapS) (d.lapS < 0 ? better : not).unshift(`Your usual lap: ${s2(d.lapS)} ${d.lapS < 0 ? `quicker ${spans.quicker}` : `slower ${end} than in your quickest`}.`)
  if (less.length) better.push(told(less, 'quicker'))
  for (const o of d.open) if (o.run < last && runs[last]!.lead?.n === o.n && !d.moved.some((m) => m.n === o.n)) not.push(`Corner ${o.n}: the first thing to do at ${at(o.run)}, and still at ${at(last)}.`)
  if (more.length) not.push(told(more, 'slower'))
  return { told: !!d.ends && !d.differ.length, next, better, not, note: !d.ends ? 'What changed over the day takes five clean laps in each of two runs.' : d.differ.length ? `Your runs at ${at(f)} and ${at(l)} were not alike (${list(d.differ)}): they are not held against each other.` : d.moved.length || d.lapS ? 'From one run to another the track and the tyres change too, not only your driving.' : '' }
}
