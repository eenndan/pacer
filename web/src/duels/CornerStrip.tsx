// The corners in a row (WEB-221): up is won by the left driver, down by the right, and the bar is as long as the time is.
import { hundredths } from '../app/format'
import type { Cut } from './faceOff'
export function CornerStrip(props: { cuts: readonly Cut[]; names: readonly [string, string]; on: number | null; pick: (part: number | null) => void; /** Whose lap is the quicker one, though no corner may be. */ lead?: 0 | 1 | null; /** Where most of it went (faceOff.ts wayOf). */ way?: string | null }) {
  const { cuts, names } = props, most = Math.max(100, ...cuts.map((c) => Math.abs(c.ms))), won = (w: 0 | 1) => cuts.filter((c) => c.by === w).length, near = cuts.filter((c) => c.by === null).length, none = near === cuts.length
  /** Who leads and is ahead in no corner: "quicker in 0" stood there, beside a 1 for the other, and three of three readings did not find out how (SRV-101). */
  const odd = !none && props.lead != null && !won(props.lead) ? props.lead : null, count = (w: 0 | 1) => odd === w ? <small>ahead in no one corner</small> : <><small>quicker in</small><span class="tnum">{won(w)}</span></>
  // "You 0", "Max 0" and eight "=" stood under "You lead by 0.209 s" (SRV-104.22).
  if (!near && !cuts.length) return null
  return (
    <div class="du-strip">
      {none ? <p class="k-body">Each corner by itself is too close for GPS to tell.{props.lead != null ? props.way ? ` Together they do: most of it, ${props.way}.` : ' It adds up over the lap.' : ''}</p> : null}
      {none ? null : <p class="du-strip-who s0"><i aria-hidden="true">▲</i><b>{names[0]}</b>{count(0)}</p>}
      <div class="du-strip-row" role="group" aria-label="Corner by corner">
        {cuts.map((c) => {
          const said = c.by === null ? 'too close for GPS to tell' : `${names[c.by]} by ${hundredths(c.ms)} seconds`, h = `${c.by === null ? 4 : 14 + (Math.abs(c.ms) / most) * 86}%`
          return (
            <button key={c.corner} type="button" class={c.by === null ? 'level' : `s${c.by}`} aria-pressed={props.on === c.part} aria-label={`Corner ${c.corner}: ${said}`} onClick={() => props.pick(props.on === c.part ? null : c.part)}>
              <span class="up"><i style={{ height: c.by === 0 ? h : '0' }} /></span><b>C{c.corner}</b><span class="down"><i style={{ height: c.by === 1 ? h : '0' }} /></span>
              <small class="tnum">{c.by === null ? 'close' : hundredths(c.ms)}</small>
            </button>
          )
        })}
      </div>
      {none ? null : <p class="du-strip-who s1"><i aria-hidden="true">▼</i><b>{names[1]}</b>{count(1)}</p>}
      {none || !near ? null : <p class="k-meta">“close”: too close for GPS to tell</p>}
      {odd === null ? null : <p class="k-meta">The lead {near ? 'adds up in the close corners and between them' : 'comes from between the corners'}{props.way ? `: most of it, ${props.way}` : ''}</p>}
    </div>
  )
}
