// SRV-103: the first thing on a recording's first page after an earlier run of the same day at the same track: quicker or slower than that, where, and what became of its advice (runs.ts).
// The run before is looked for among the recordings kept here: the last one that ended before this one began, whose laps lie on these; the track needs no name for it.
import { LANG } from '../kit/lang'
import { useEffect, useState } from 'preact/hooks'
import { isoDay } from '../analysis/focus'
import type { Session } from '../contracts'
import { tokenOf } from '../social/mine'
import { listSessions, loadCached, trackAt } from '../store/sessions'
import { U } from './format'
import { firstOf } from './lead'
import { store, useStore } from './store'
import { alike, BREAK_MS, daysBefore, factsOf, judge, kindSaid, rained, runsBefore, type Says, saysOf } from './runs'
import { rowsOf } from './WhereBody'

/** Looked into, of a day's runs: the others are of another track, or another's. */
const LOOKED = 4
export const clockOf = (ms: number): string => new Date(ms).toLocaleTimeString(LANG, { hour: '2-digit', minute: '2-digit' })
const lead = (s: Session) => firstOf(s, rowsOf(s), U.mph).lead
const rest = (): Promise<unknown> => new Promise((ok) => setTimeout(ok))
export interface Before { says: Says; /** Its record. */ id: string; at: string; /** It was on another day. */ day?: true; /** Much slower than that, and nobody wrote down why. */ rain?: true; /** A coach's word is spoken of. */ told?: true; /** The corner it speaks of. */ n?: number | undefined }
const dayOf = (ms: number): string => new Date(ms).toLocaleDateString(LANG, { day: 'numeric', month: 'short' })
export async function beforeOf(s: Session, live: () => boolean, wait: () => void): Promise<Before | null> {
  const from = s.stats?.report?.wall ?? 0, day = isoDay(from)
  if (!day) return null
  const kept = await listSessions(), mine = kept.find((r) => r.wall === from), all = kept.filter((r) => r.driver === mine?.driver), at_ = store.get().place, ran = runsBefore(all, from, isoDay), here = s.track.name ?? (at_?.s === s ? at_.name : mine && trackAt(mine)), of = (ran.length ? ran : alike(daysBefore(all, from, isoDay).filter((r) => !here || !trackAt(r) || trackAt(r) === here), mine?.diary)).slice(0, LOOKED)
  if (of.length) wait()
  for (const r of of) {
    const then = (await loadCached(r.id))?.session, d = then?.raw?.mediaT
    if (!live()) return null
    // A camera that still ran as this one began is another kart's.
    if (!then || !d || r.wall + 1000 * (d[d.length - 1] ?? 0) + BREAK_MS > from) continue
    // What the driver wrote down since that day, or else what a coach said, comes before what the app had said: it is what one went out with (SRV-97.24, .25).
    const day = !ran.length, first = lead(then), plan = day ? await import('./keepNext').then((m) => m.planned(then, s, trackAt(r), r.wall, from)).catch(() => null) : null, told = plan || !day ? null : await import('./keepNext').then((m) => m.toldHere(then, trackAt(r) ?? here ?? null, r.wall, from)).catch(() => null), went = plan ?? told, f = await factsOf(then, s, went && !(plan?.app && plan.n === first?.n) ? { n: went.n, why: '', kind: kindSaid(went.words) } : first, rest), at = day ? dayOf(r.wall) : clockOf(r.wall)
    if (!live()) return null
    // By an older build it is not known when it was first read.
    if (!f) continue
    // Where one of the two days has its weather written down, the other was dry if it says nothing.
    const dry = { conditions: 'dry', updated: 0 } as const, wrote = day && (r.diary?.conditions || mine?.diary?.conditions), x = judge(f, wrote ? [{ ...dry, ...r.diary }, { ...dry, ...mine?.diary }] : [r.diary, mine?.diary], U.mph), says = saysOf(x, at, !!r.first && r.first < from, day), was = went?.n ?? first?.n, n = x.asked?.n
    if (day && !mine?.diary?.conditions && rained(f)) return { says: { ...says, where: '', advice: '', came: '', tone: 'even' }, id: r.id, at, day, rain: true }
    // In the words it was kept in: what somebody set out to do is what they look for (SRV-100).
    const own = told || !says.advice || !n || was === undefined ? '' : plan ? plan.words : await import('./keepNext').then((m) => m.setOut(then, s, was, from)).catch(() => '')
    if (!live()) return null
    if (told && says.advice && n) return { says: { ...saysOf(x, at, false, day), advice: `${told.by} said to begin in corner ${n}${told.words ? `: “${told.words}”${/[.!?…]$/.test(told.words) ? '' : '.'}` : '.'}` }, id: r.id, at, n, told: true, ...(day ? { day } : {}) }
    return { says: own ? { ...saysOf(x, at, false, day), advice: plan?.by ? `You kept for corner ${n} what ${plan.by} said: “${own}”` : `You wanted to try in corner ${n}: ${own[0]!.toLowerCase()}${own.slice(1).replace(/[.!]$/, '')}.` } : says, id: r.id, at, n, ...(plan?.by || told ? { told: true as const } : {}), ...(day ? { day } : {}) }
  }
  return null
}

export function SinceRun({ of, s, but, bare }: { of: Before | 'wait'; s: Session; /** The corners that have their figure under it: no second one, against another lap (SRV-97.31). */ but?: ReadonlySet<number>; /** This corner has its own place under it, with what was advised there and what came of it; those after it are said there too. */ bare?: readonly number[] | undefined }) {
  // Its room at once: what stands under it does not move away from a finger.
  if (of === 'wait') return <section class="db-since wait" aria-busy="true" aria-label="Beside the run before" />
  const x = of.says, own = !!bare && (!!of.day || !bare.length || of.n === bare[0])   // of a run the same day what that one had said is said nowhere else
  return (
    <section class={`db-since ${x.tone}`} aria-label={of.day ? 'Beside your last time here' : 'Beside the run before'}>
      <p class="db-say">{x.lap}</p>
      {x.advice && !own ? <p class="db-told"><b>{x.advice}</b>{of.n && but?.has(of.n) ? null : ` ${x.came}`}</p> : null}
      {x.where && !bare?.some((n) => new RegExp(`\\b${n} \\(`).test(x.where)) ? <p class="db-why">{x.where}</p> : null}
      {of.rain ? <><p class="db-why">That is more than a driver loses. Was the track wet?</p><div class="db-sky" role="group" aria-label="Was the track wet?">{(['wet', 'damp', 'dry'] as const).map((k) => <button key={k} type="button" class="k-btn small" onClick={() => void import('../store/weather').then((m) => m.weatherWas(s, k)).catch((e) => console.warn('[weather]', e))}>{{ wet: 'Wet', damp: 'Damp', dry: 'No, dry' }[k]}</button>)}</div></>
        : of.day ? <p class="db-why">On another day the track, the tyres and the weather have a part in it.{of.told && !own ? <> <a href="#/me?progress">All you were told, and what came of it</a></> : null}</p> : <a class="db-day" href={`#/myday/${tokenOf(s)}`}>Your day so far</a>}
    </section>
  )
}
/** Asked for once the page is there: it reads another recording. */
export function useBefore(s: Session, on: boolean): Before | 'wait' | null {
  const [is, set] = useState<Before | 'wait' | null>(null), from = useStore((x) => x.late) !== undefined || !!s.stats?.report?.wall   // its clock comes with the late message
  useEffect(() => {
    let live = true, found = false, last = 0
    // Two may be under way: the one asked first knew neither who reads nor the track's name, and came back after the other.
    const look = (wait: () => void): void => { const nth = ++last, mine = (): boolean => live && nth === last; void beforeOf(s, mine, wait).then((b) => { if (mine()) { found = !!b; set(b) } }, (e) => { console.warn('[runs]', e); if (mine()) set(null) }) }
    set(null)
    if (!on) return
    look(() => { if (live) set('wait') })
    // A note on the weather or the kart may say that the two are not to be compared.
    const again = (): void => look(() => {})
    // Kept a moment after it is shown: until then its track may have been nobody's, and the last time there not among those looked at.
    const kept = (): void => { if (!found) again() }
    addEventListener('pacer-diary', again)
    addEventListener('pacer-kept', kept, { once: true })
    return () => { live = false; removeEventListener('pacer-diary', again); removeEventListener('pacer-kept', kept) }
  }, [s, on, from])
  return is
}
