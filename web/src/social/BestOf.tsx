// The best of everyone (WEB-112): a lap put together from the quickest time anybody has through each part of the track, whose
// each part is, beside the record; and for the reader, their own best parts against it and where their own best lap is
// hiding. The times come from community/api/corners.ts, the sums from segments.ts.

import { sumLevel } from '../compare/types'
import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { gap, lapTime } from '../app/format'
import { cornerTimes } from '../community/api/corners'
import type { LapClock, Track, User, VehicleClass } from './contracts'
import type { Corner } from './learn'
import { to } from './routes'
import { type Segment, bestOf, hiding } from './segments'
import { Failed, plural, useAsync } from './ui'

const TOP = 6
const sum = (all: readonly Segment[], f: (s: Segment) => number | null) => all.reduce((t, s) => t + (f(s) ?? 0), 0)

/** `chosen`: the class is the reader's choice above, not this page's. */
export function BestOfEveryone(props: { track: Track; cls: VehicleClass | null; chosen: boolean; me: User | null; onCorners: (c: Corner[]) => void }) {
  const { track, cls, me } = props, [order, setOrder] = useState(false), [all, setAll] = useState(false)
  const load = useAsync(async () => {
    // The corners' own times (WEB-217), so that a part here is what the corner's board and a comparison say it is; oldest first, as segments.ts wants.
    const all = cls ? await cornerTimes(track, cls) : { laps: [], corners: [], ms: [], level: [] }, order = all.laps.map((_, i) => i).sort((a, b) => all.laps[a]!.createdAt - all.laps[b]!.createdAt)
    const { corners } = all, laps = order.map((i): LapClock => ({ ...all.laps[i]!, t: [] })), ms = all.ms.length ? order.map((i) => all.ms[i]!) : [], level = all.ms.length ? order.map((i) => all.level[i]!) : []
    return { corners, n: laps.length, best: bestOf(laps, corners, ms, me?.id ?? null, level) }
  }, [track.id, cls, me?.id])
  const d = load.data, best = d?.best
  useEffect(() => { if (d) props.onCorners(d.corners) }, [d])
  if (!cls) return null
  const mine = best?.mine ?? null, hides = !!mine && mine.laps > 1
  // What there is to find comes first: the reader's own time lying about, or else where the record is not the best.
  const worth = (s: Segment) => (hides ? s.hiddenMs! : mine ? s.mineMs! : s.recordMs)
  const rows = best ? (order ? best.segments : [...best.segments].sort((a, b) => worth(b) - worth(a))) : []
  const shown = order || all || rows.length <= TOP + 1 ? rows : rows.slice(0, TOP), rest = rows.slice(shown.length)
  const lost = (ms: number, level: number, c = '') => <td class={`${ms >= level ? 'slower' : 'note'}${c}`}>{gap(ms / 1000)}</td>
  const figures = (over: readonly Segment[], best: string, whose: ComponentChildren) => {
    const hid = sum(over, (s) => s.hiddenMs), level = Math.max(over.length > 1 ? sumLevel({ unsteady: [] }, 'ways') : 1, ...over.flatMap((s) => s.level))
    return (
      <>
        <td>{best}</td><td class="whose">{whose}</td>{lost(sum(over, (s) => s.recordMs), level, hides ? ' wide' : '')}
        {mine ? lost(sum(over, (s) => s.mineMs), level) : null}
        {hides ? <td class={hid >= level ? 'accent' : 'note'}>{(hid / 1000).toFixed(3)}</td> : null}
      </>
    )
  }
  const people = best ? new Set(best.segments.map((s) => s.lap.author.id)).size : 0
  const tile = (name: string, ms: number, note: string, href?: string) => (
    <div><dt>{name}</dt><dd class="tnum">{href ? <a href={href}>{lapTime(ms / 1000)}</a> : lapTime(ms / 1000)}</dd><dd class="note tnum">{note}</dd></div>
  )
  const recordMs = best ? Math.round(best.held.lapTimeS * 1000) : 0, mineMs = mine ? Math.round(mine.lap.lapTimeS * 1000) : 0
  return (
    <section class="soc-bestof" aria-labelledby="soc-bestof" aria-busy={!d && !load.error}>
      <div class="soc-bestof-head">
        <h2 id="soc-bestof">The best of everyone</h2>
        {best ? (
          <div class="soc-filter" role="group" aria-label="Order of the parts">
            {([[false, 'Most to find first'], [true, 'Track order']] as const).map(([v, t]) => <button key={t} type="button" aria-pressed={order === v} onClick={() => setOrder(v)}>{t}</button>)}
          </div>
        ) : null}
      </div>
      {load.error ? <Failed line={load.error} retry={load.retry} /> : null}
      {d && !best ? <p class="note">No corner stands out on this track's outline, so there is nothing to put a lap together from.</p> : null}
      {best ? (
        <>
          <dl class="soc-stats">
            {tile('Best of everyone', best.totalMs, `${plural(d.n, 'lap')}, parts of ${plural(people, 'driver')}`)}
            {tile('Record', recordMs, `${gap((recordMs - best.totalMs) / 1000)} · ${best.held.author.name}`, to.lap(best.held.id))}
            {mine ? tile('Your best parts', mine.totalMs, `${gap((mine.totalMs - best.totalMs) / 1000)} · of ${plural(mine.laps, 'lap')}`) : null}
            {mine ? tile('Your best lap', mineMs, `${gap((mineMs - best.totalMs) / 1000)}`, to.lap(mine.lap.id)) : null}
          </dl>
          {mine ? <p class="soc-hiding">{hiding(best)}</p> : null}
          <div class="soc-scroll">
            <table class="soc-table">
              <thead><tr><th scope="col">Part</th><th scope="col">Best (s)</th><th scope="col" class="whose">Whose</th><th scope="col" class={hides ? 'wide' : undefined}>Record</th>{mine ? <th scope="col">You</th> : null}{hides ? <th scope="col">Hiding</th> : null}</tr></thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.name}><th scope="row">{s.name}</th>
                    {figures([s], (s.bestMs / 1000).toFixed(3), <a class={s.lap.author.id === me?.id ? 'accent' : undefined} href={to.lap(s.lap.id)} title={`In ${lapTime(s.lap.lapTimeS)}`}>{s.lap.author.id === me?.id ? 'You' : s.lap.author.name}</a>)}
                  </tr>
                ))}
                {rest.length ? <tr><th scope="row"><button type="button" class="link" onClick={() => setAll(true)}>{rest.length} more</button></th>{figures(rest, (sum(rest, (s) => s.bestMs) / 1000).toFixed(3), null)}</tr> : null}
                <tr class="total"><th scope="row">Lap</th>{figures(best.segments, (best.totalMs / 1000).toFixed(3), null)}</tr>
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  )
}
