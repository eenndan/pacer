// WEB-223: Corners ▸ Quickest passes, "Every lap" (lap_table._PassStripDelegate): one dot for each counted lap's time through the corner,
// the quickest at the left, each row on its own scale. The band is the timing step from the quickest: the dots inside it are level with it
// and filled alike, for the timing cannot order them; the others are rings. The dashed line is the typical pass, a ▼ pass lies at the right
// edge, off the scale. A press plays the nearest dot's pass.
import type { PassStrip as Strip, StripMark } from '../analysis/quickest'
import { pyFixed } from '../analysis/ideal'

export function PassStrip(props: { strip: Strip; name: string; star: boolean; lapN: number | null; onPick?: (lapN: number) => void }) {
  const { strip: q, name, lapN } = props, says = (m: StripMark): string => `Lap ${m.lapN}: ${pyFixed(m.timeS, 2)} s${m.level ? ', level with the quickest' : m.behind ? ', far behind' : ''}`
  const near = (e: MouseEvent): StripMark => {
    const r = (e.currentTarget as HTMLElement).firstElementChild!.getBoundingClientRect(), x = (e.clientX - r.left) / r.width
    return q.marks.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a))
  }
  const quick = Math.min(...q.marks.map((m) => m.timeS)), slow = Math.max(...q.marks.map((m) => m.timeS)), mine = q.marks.find((m) => m.lapN === lapN)
  return (
    <div class="pstrip" role="img" aria-label={`${name} on ${q.marks.length} laps: ${pyFixed(quick, 2)} to ${pyFixed(slow, 2)} s${q.typicalS === null ? '' : `, typically ${pyFixed(q.typicalS, 2)}`}${mine ? `; lap ${lapN}: ${pyFixed(mine.timeS, 2)}` : ''}`}
      onPointerMove={(e) => { e.currentTarget.title = says(near(e)) }} onClick={props.onPick && ((e) => { e.stopPropagation(); props.onPick!(near(e).lapN) })}>
      <div>
        <b style={{ width: `${100 * q.band}%` }} />
        {q.typical === null ? null : <s style={{ left: `${100 * q.typical}%` }} />}
        {[...q.marks].sort((a, b) => +(a.lapN === lapN) - +(b.lapN === lapN)).map((m) => <i key={m.lapN} class={`${m.level ? 'level' : ''} ${m.behind ? 'far' : ''} ${props.star && m.x === 0 ? 'alone' : ''} ${m.lapN === lapN ? 'on' : ''}`} style={{ left: `${100 * m.x}%` }} />)}
      </div>
    </div>
  )
}
