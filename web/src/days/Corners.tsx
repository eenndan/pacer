// Corner by corner (SRV-46): who has the best of each, and what the reader, or anybody there, could learn from whom. Differences of measured laps, told only where the
// clocks can tell them (compare/types.ts partLevel); no cause and no advice: the way leads to the two laps themselves.
import { useEffect, useMemo, useState } from 'preact/hooks'
import type { CornerTimes } from '../community/api/corners'
import { partLevel } from '../compare/types'
import { kingsOf } from '../friends/kings'
import { Avatar } from '../kit/Avatar'
import { Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { api } from '../social/api'
import type { LapPost } from '../social/contracts'
import { to } from '../social/routes'
import { Failed, lineOf, plural } from '../social/ui'
import '../boards/kings.css'
import { called, names, secs } from './when'

/** So many laps are laid beside each other unasked: each is fetched in full. */
export const FIRST = 12
/** The quickest of the group, and always the reader's. */
export function shownOf(laps: readonly LapPost[], me: string, all: boolean): LapPost[] { const first = laps.slice(0, all ? undefined : FIRST), mine = laps.find((p) => p.author.id === me); return mine && !first.includes(mine) ? [...first, mine] : first }

export function useCorners(laps: readonly LapPost[], me: string, all: boolean): { t: CornerTimes | null; error: string | null } {
  const these = shownOf(laps, me, all), key = these.map((p) => p.id).join(' '), [got, set] = useState<{ key: string; t: CornerTimes | null; error: string | null }>({ key: '', t: null, error: null })
  useEffect(() => {
    let live = true
    if (these.length > 1) void Promise.all([import('../community/api/corners'), api.track(these[0]!.track.id)]).then(([m, { track }]) => m.timesOf(track, these, these[0]!.vehicleClass)).then((t) => { if (live) set({ key, t, error: null }) }, (e) => { if (live) set({ key, t: null, error: lineOf(e) }) })
    return () => { live = false }
  }, [key])
  return got.key === key ? got : { t: null, error: null }
}
export interface Gain { from: LapPost; n: number; ms: number }
const at = (t: CornerTimes, i: number, k: number): number => t.ms[i]![2 * k + 1]!
/** Where others are clearly quicker than lap `i`: in each corner the quickest of them, the most first. */
export function gainsOn(t: CornerTimes, i: number): Gain[] {
  return t.corners.flatMap((c, k): Gain[] => {
    const best = t.laps.map((_, j) => j).filter((j) => j !== i).sort((a, b) => at(t, a, k) - at(t, b, k))[0]
    if (best === undefined) return []
    const ms = at(t, i, k) - at(t, best, k)
    return ms >= partLevel({ level: t.level.map((l) => l[2 * k + 1]!) }, i, best) && ms > 0 ? [{ from: t.laps[best]!, n: c.n, ms }] : []
  }).sort((a, b) => b.ms - a.ms)
}
export const kingsIn = (t: CornerTimes) => kingsOf(t.corners.map((c, k) => ({ n: c.n, ms: t.laps.map((_, i) => at(t, i, k)), level: t.level.map((l) => l[2 * k + 1]!) })))

function Learn({ t, me }: { t: CornerTimes; me: string }) {
  const own = t.laps.findIndex((p) => p.author.id === me), mine = useMemo(() => (own < 0 ? [] : gainsOn(t, own).slice(0, 3)), [t, own]), [open, show] = useState(false)
  const rest = useMemo(() => t.laps.flatMap((p, i) => { const g = i === own ? undefined : gainsOn(t, i)[0]; return g ? [{ p, g }] : [] }), [t, own])
  if (own < 0 && !rest.length) return null
  return (
    <section class="dy-learn" aria-labelledby="dy-learn">
      <h2 id="dy-learn">{own < 0 ? 'Who could learn from whom' : 'What you could learn'}</h2>
      {own < 0 ? null : mine.length ? <ul>{mine.map((g) => (
        <li key={g.n}><a href={`${to.learn(g.from.id, t.laps[own]!.id)}?c=${g.n}`}><Avatar user={g.from.author} size={40} /><span><b>{g.from.author.name}</b> gains <b class="tnum">{secs(g.ms)}</b> on you in C{g.n}</span><Icon name="caret-right" size={18} /></a></li>
      ))}</ul> : <p class="k-meta">Nobody is clearly quicker than you in any corner.</p>}
      {rest.length ? <>
        {own < 0 ? null : <button type="button" class="k-btn small quiet" aria-expanded={open} onClick={() => show(!open)}>And the others<Icon name={open ? 'caret-up' : 'caret-down'} size={16} /></button>}
        {open || own < 0 ? <ul>{rest.map(({ p, g }) => <li key={p.id}><a href={`${to.compare(g.from.id, p.id)}?p=c${g.n}`}><Avatar user={p.author} size={40} /><span><b>{p.author.name}</b> could find <b class="tnum">{secs(g.ms)}</b> with {called(g.from.author, me)} in C{g.n}</span><Icon name="caret-right" size={18} /></a></li>)}</ul> : null}
      </> : null}
    </section>
  )
}

export function Corners(props: { laps: readonly LapPost[]; me: string; t: CornerTimes | null; error: string | null; all: boolean; more: () => void }) {
  const { t, me } = props, [open, show] = useState<number | null>(null), [each, showEach] = useState(false), kings = useMemo(() => (t?.ms.length ? kingsIn(t) : []), [t])
  if (props.error) return <Failed line={props.error} />
  if (!t) return <section aria-busy="true" aria-label="Laying the laps over each other"><Skeleton h={320} radius={18} /></section>
  if (!t.ms.length || t.laps.length < 2) return <p class="k-meta">These laps could not be laid over each other corner by corner.</p>
  const lapHref = (i: number, n: number): string => { const own = t.laps.findIndex((p) => p.author.id === me), other = own >= 0 && own !== i ? own : t.laps.findIndex((_, j) => j !== i); return `${to.compare(t.laps[i]!.id, t.laps[other]!.id)}?p=c${n}` }
  // Where the clocks tell none of them apart there is nothing to read: those corners are one line, until they are asked for.
  const same = (k: (typeof kings)[number]): boolean => k.by.length === t.laps.length, level = kings.filter(same).length, listed = kings.flatMap((k, j) => (each || level < 3 || !same(k) ? [{ k, j }] : []))
  return (
    <>
      <Learn t={t} me={me} />
      <section aria-labelledby="dy-corners">
        <div class="bd-top"><h2 id="dy-corners">Best of each corner</h2>{props.laps.length > FIRST ? <span class="bd-acts"><span class="k-meta">{props.all ? `Of all ${t.laps.length}` : `Of the quickest ${FIRST}${t.laps.length > FIRST ? ' and you' : ''}`}</span>{props.all ? null : <button type="button" class="k-btn small" onClick={props.more}>All {props.laps.length}</button>}</span> : null}</div>
        {listed.length ? <ul class="kg-list dy-kings">
          {listed.map(({ k, j }) => {
            const even = k.by.length > 1, who = t.laps[k.by[0]!]!.author, rows = t.laps.map((p, i) => ({ p, ms: at(t, i, j) })).sort((a, b) => a.ms - b.ms)
            return (
              <li key={k.n}>
                <div class={`kg-row ${open === k.n ? 'on' : ''} ${even ? 'even' : ''}`}>
                  <span class="kg-c">C{k.n}</span>{even ? <span class="bd-faces">{k.by.slice(0, 2).map((i) => <Avatar key={i} user={t.laps[i]!.author} size={22} />)}</span> : <Avatar user={who} size={36} />}
                  <span class="bd-who"><b>{even ? 'Level' : called(who, me)}</b><span class="k-meta">{even ? names([...k.by].sort((a, b) => Number(t.laps[b]!.author.id === me) - Number(t.laps[a]!.author.id === me)).map((i) => called(t.laps[i]!.author, me))) : k.ms ? `by ${secs(k.ms)}` : ''}</span></span>
                  <span class="kg-t">{(rows[0]!.ms / 1000).toFixed(2)} <small>s</small></span>
                  <button type="button" class="bd-go" aria-expanded={open === k.n} aria-label={`C${k.n}: everybody's time`} onClick={() => show(open === k.n ? null : k.n)}><Icon name={open === k.n ? 'caret-up' : 'caret-down'} size={20} /></button>
                </div>
                {open === k.n ? <div class="dy-in"><ol>{rows.map(({ p, ms }) => <li key={p.id}><b>{called(p.author, me)}</b><span class="tnum">{(ms / 1000).toFixed(2)} s <span class="k-meta">+{((ms - rows[0]!.ms) / 1000).toFixed(2)}</span></span></li>)}</ol><a class="k-btn small" href={lapHref(k.by[0]!, k.n)}><Icon name="play" size={16} fill />Watch C{k.n}</a></div> : null}
              </li>
            )
          })}
        </ul> : null}
        {listed.length < kings.length ? <p class="dy-level"><span>{t.laps.length > 2 ? 'All' : 'Both'} level in {listed.length ? 'the other' : 'all'} {level}, as far as GPS can tell</span><button type="button" class="k-btn small" onClick={() => showEach(true)}>Show them</button></p> : null}
        {t.laps.length < shownOf(props.laps, me, props.all).length ? <p class="k-meta">{plural(shownOf(props.laps, me, props.all).length - t.laps.length, 'lap')} did not lie on the same line and {shownOf(props.laps, me, props.all).length - t.laps.length === 1 ? 'is' : 'are'} left out.</p> : null}
      </section>
    </>
  )
}
