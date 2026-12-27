// The runs of one day, each laid beside one of them and beside the one before it (runs.ts): what day.ts makes a day of. SRV-103.
import type { Diary } from '../analysis/diary'
import type { Session } from '../contracts'
import type { Run } from './day'
import type { Lead } from './lead'
import { bothOf, type Facts, factsOf, judge, kindOf, MIN_LAPS, named } from './runs'

export interface One { s: Session; at: string; diary?: Diary | null; lead: Lead | null; none?: string }
const clean = (s: Session): number => s.laps.filter((l) => l.valid && l.clean).length, best = (x: One): number => x.s.summary.fastestS ?? Infinity
/** `all`: of one day, as driven; `of`: the one whose track it is. Those of another track or another layout are left out: `kept` are the places in `all` of the others. */
export async function runsOf(all: readonly One[], of: number, mph = false, rest: () => Promise<unknown> = async () => {}): Promise<{ runs: Run[]; numbers: number[]; kept: number[]; /** The one all are measured on. */ base: number }> {
  const long = (x: One): number => x.s.corners?.refDistM ?? 0, near = all.flatMap((x, k) => (k === of || Math.abs(long(x) / long(all[of]!) - 1) < 0.05 ? [k] : []))
  // All are measured on the best lap there is of a run with laps enough.
  const by = near.filter((k) => clean(all[k]!.s) >= MIN_LAPS && all[k]!.s.corners?.list.length).sort((a, b) => best(all[a]!) - best(all[b]!)), pairs = new Map<string, Facts | null>()
  const pair = async (a: number, b: number, lead: Lead | null = null): Promise<Facts | null> => { const id = `${a} ${b}`; if (!pairs.has(id)) { pairs.set(id, await factsOf(all[a]!.s, all[b]!.s, lead ?? all[a]!.lead, rest)); await rest() } return pairs.get(id)! }
  let base = of
  for (const k of by) if (k === of || (await pair(k, of))) { base = k; break }
  const kept: number[] = [], beside = new Map<number, Facts | null>()
  // A corner with its way out, up to the next: a slow way out is paid for on the straight, and stood in no row.
  const c = all[base]!.s.corners, whole = c?.list.map((x, i) => ({ enter: x.startDist / c.refDistM, exit: Math.max(x.endDist / c.refDistM, c.list[i + 1] ? c.list[i + 1]!.startDist / c.refDistM : 0.99) })) ?? []
  for (const k of near) {
    const f = k === base ? null : await pair(base, k)
    if (k !== base && !f) continue
    kept.push(k)
    beside.set(k, f && { ...f, corners: bothOf(all[base]!.s, all[k]!.s, whole).map((of, i) => ({ n: c!.list[i]!.n, of })) })
    await rest()
  }
  const numbers = c?.list.map((x) => x.n) ?? [], runs: Run[] = []
  for (const [i, k] of kept.entries()) {
    const { s, at, diary, lead, none = '' } = all[k]!, was = kept[i - 1], f = was === undefined ? null : await pair(was, k), corner = lead && s.corners?.list.find((x) => x.n === lead.n)
    const n = !lead ? null : k === base ? lead.n : corner ? named(s, all[base]!.s, [{ enter: corner.startDist / s.corners!.refDistM, exit: corner.endDist / s.corners!.refDistM }])[0] ?? null : null
    runs.push({ at, best: best(all[k]!), clean: clean(s), facts: beside.get(k)!, since: f && judge(f, [all[was!]!.diary, diary], mph), lead: lead && n !== null ? { n, kind: kindOf(lead.why), why: lead.why, lost: lead.lost } : null, ...(n === null && (lead || none) ? { none: lead ? 'Its own page names a corner that could not be found on the other runs.' : none } : {}), ...(diary ? { diary } : {}) })
    await rest()
  }
  return { runs, numbers, kept, base }
}
