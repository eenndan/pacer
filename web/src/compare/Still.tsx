// "Loading the films, 40%": over films that stand though they are playing. They wait for the line (social/pairSync.ts `dry`), or have not begun: a picture that did not move, and no word (SRV-97: eight of eight). Its own file, as it is seldom needed.
import { useEffect, useState } from 'preact/hooks'
import type { ElementEngine } from './elementEngine'
import '../social/lineWait'
import './Still.css'

/** So long, ms. */
const STILL_MS = 400
type Ref<T> = { readonly current: T | null }
/** `holding`: they stand for a drawing. */
export default function Still(props: { engine: Ref<ElementEngine>; holding: Ref<unknown> }) {
  const [says, say] = useState('')
  useEffect(() => {
    let last: number[] = [], since = 0
    const looks = setInterval(() => {
      const e = props.engine.current, is = [e?.p.va, e?.p.vb].flatMap((v) => v?.currentTime ?? []), come = Math.min(99, Math.round(100 * (e?.pair?.come ?? 0)))
      since = !is.length || !e?.playing || e.standing || !!props.holding.current || is.some((t, i) => t !== last[i]) ? 0 : since + 100
      last = is
      say(since < STILL_MS ? '' : `Loading the film${is.length > 1 ? `s${come ? `, ${come}%` : ''}` : ''}`)
    }, 100)
    return () => clearInterval(looks)
  }, [])
  return says ? <p class="cmp-still tnum" role="status">{says}</p> : null
}
