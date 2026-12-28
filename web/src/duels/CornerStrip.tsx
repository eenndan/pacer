// The corners in a row (WEB-221): up is won by the left driver, down by the right, and the bar is as long as the time is.
import type { Cut } from './faceOff'
export function CornerStrip(props: { cuts: readonly Cut[]; names: readonly [string, string]; on: number | null; pick: (part: number | null) => void }) {
  const { cuts, names } = props, most = Math.max(100, ...cuts.map((c) => Math.abs(c.ms))), won = (w: 0 | 1) => cuts.filter((c) => c.by === w).length
  return (
    <div class="du-strip">
      <p class="du-strip-who s0"><i aria-hidden="true">▲</i><b>{names[0]}</b><small>quicker in</small><span class="tnum">{won(0)}</span></p>
      <div class="du-strip-row" role="group" aria-label="Corner by corner">
        {cuts.map((c) => {
          const said = c.by === null ? 'level' : `${names[c.by]} by ${(Math.abs(c.ms) / 1000).toFixed(2)} seconds`, h = `${c.by === null ? 4 : 14 + (Math.abs(c.ms) / most) * 86}%`
          return (
            <button key={c.corner} type="button" class={c.by === null ? 'level' : `s${c.by}`} aria-pressed={props.on === c.part} aria-label={`Corner ${c.corner}: ${said}`} onClick={() => props.pick(props.on === c.part ? null : c.part)}>
              <span class="up"><i style={{ height: c.by === 0 ? h : '0' }} /></span><b>C{c.corner}</b><span class="down"><i style={{ height: c.by === 1 ? h : '0' }} /></span>
              <small class="tnum">{c.by === null ? '=' : (Math.abs(c.ms) / 1000).toFixed(2)}</small>
            </button>
          )
        })}
      </div>
      <p class="du-strip-who s1"><i aria-hidden="true">▼</i><b>{names[1]}</b><small>quicker in</small><span class="tnum">{won(1)}</span></p>
    </div>
  )
}
