// Corner kings (WEB-217; community.md §4.3): who is quickest through each corner, on the map and in a list, and for a corner the first three
// and those round the reader, each beside the reader's own lap, that corner looped. The times: community/api/corners.ts.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import './board.css'
import './kings.css'
import { cornerBoards } from '../community/api/corners'
import type { CornerBoard, CornerEntry, CornerFilters } from '../community/types'
import { useLive } from '../community/use'
import { compareHref } from '../compare/href'
import { partLevel } from '../compare/types'
import { Avatar } from '../kit/Avatar'
import { Empty, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { Sheet } from '../kit/Sheet'
import { type ArtLine, TrackArt, placeOf } from '../kit/TrackArt'
import type { User } from '../social/contracts'
import { atFraction } from '../social/maths'
import { to } from '../social/routes'
import { Failed, nth } from '../social/ui'
import { cornerGap, cornerS } from './words'

const phone = matchMedia('(max-width: 1023px)')
const nameOf = (e: CornerEntry, me: User | null) => (e.lap.author.id === me?.id ? 'You' : e.lap.author.name)

/** Where the faces go: off the line on its outer side, then apart from each other. */
export function placed(line: ArtLine, boards: readonly Pick<CornerBoard, 'apex'>[], w: number, h: number): { x: number; y: number; ax: number; ay: number }[] {
  const { px, py } = placeOf({ line }, w, h), at = (v: Float32Array, f: number) => atFraction(v as unknown as number[], f), R = 23, off = 36
  const free = (x: number, y: number) => { let d = Infinity; for (let i = 0; i < px.length; i += 2) d = Math.min(d, Math.hypot(px[i]! - x, py[i]! - y)); return d }
  const pins = boards.map((b) => {
    const ax = at(px, b.apex), ay = at(py, b.apex), dx = at(px, Math.min(1, b.apex + 0.01)) - at(px, Math.max(0, b.apex - 0.01)), dy = at(py, Math.min(1, b.apex + 0.01)) - at(py, Math.max(0, b.apex - 0.01)), l = Math.hypot(dx, dy) || 1
    const sides = [1, -1].map((s) => ({ x: ax - (s * off * dy) / l, y: ay + (s * off * dx) / l }))
    const score = (p: { x: number; y: number }) => free(p.x, p.y) - (p.x < R || p.y < R || p.x > w - R || p.y > h - R - 4 ? 30 : 0)
    return { ...(score(sides[0]!) >= score(sides[1]!) ? sides[0]! : sides[1]!), ax, ay }
  })
  for (let n = 0; n < 60; n++) {
    for (let i = 0; i < pins.length; i++) for (let j = 0; j < i; j++) {
      const a = pins[i]!, b = pins[j]!, d = Math.hypot(a.x - b.x, a.y - b.y) || 0.01, need = 2 * R + 2 - d
      if (need > 0) { const ux = ((a.x - b.x) / d) * need * 0.5, uy = ((a.y - b.y) / d) * need * 0.5; a.x += ux; a.y += uy; b.x -= ux; b.y -= uy }
    }
    for (const p of pins) { p.x = Math.min(w - R, Math.max(R, p.x)); p.y = Math.min(h - R - 5, Math.max(R, p.y)) }
  }
  return pins
}

function KingMap(props: { line: ArtLine; boards: CornerBoard[]; me: User | null; at: number | null; pick: (n: number) => void }) {
  const box = useRef<HTMLDivElement>(null), [size, set] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => set({ w: e!.contentRect.width, h: e!.contentRect.height }))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])
  const pins = useMemo(() => (size.w ? placed(props.line, props.boards, size.w, size.h) : []), [size, props.line, props.boards])
  return (
    <div class="kg-map" ref={box} data-theme="dark" role="group" aria-label="The track, each corner with the driver quickest through it">
      <TrackArt line={props.line} />
      <svg class="kg-ties" aria-hidden="true">{pins.map((p, i) => <g key={i}><line x1={p.ax} y1={p.ay} x2={p.x} y2={p.y} /><circle cx={p.ax} cy={p.ay} r="3" /></g>)}</svg>
      {pins.map((p, i) => {
        const b = props.boards[i]!, king = kingOf(b)
        return (
          <button key={b.corner} type="button" class="kg-pin" aria-pressed={props.at === b.corner} aria-label={`C${b.corner}: ${nameOf(king, props.me)}, ${cornerS(king.timeMs)} s`} style={{ transform: `translate(${p.x}px, ${p.y}px)` }} onClick={() => props.pick(b.corner)}>
            <Avatar user={king.lap.author} size={34} ring={king.lap.author.id === props.me?.id ? 'new' : 'record'} /><span class="kg-n">C{b.corner}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Whose face a corner has: of those who share it, the reader's own. */
const kingOf = (b: CornerBoard): CornerEntry => (b.mine?.rank === 1 ? b.mine : b.top[0]!)
/** What the reader's place in a corner says. */
function says(b: CornerBoard): string {
  const m = b.mine, off = (a: CornerEntry, z: CornerEntry) => cornerGap(a.timeMs, z.timeMs).slice(1), level = (a: CornerEntry, z: CornerEntry) => partLevel({ level: [a.levelMs, z.levelMs] })
  if (!m) return b.drivers < 2 ? 'Be the first to be compared' : ''
  if (m.rank > 1) return m.gapMs < level(m, b.top[0]!) ? `You: ${nth(m.rank)}, level` : `You: ${nth(m.rank)}, ${off(m, b.top[0]!)} s off`
  const next = b.top.find((e) => e.lap.author.id !== m.lap.author.id)
  return !next ? 'Yours alone so far' : next.rank === 1 ? `Shared with ${next.lap.author.name}` : next.timeMs - m.timeMs < level(next, m) ? 'Yours, by a hair' : `Yours by ${off(next, m)} s`
}

/** The first three and those round the reader. */
function OneCorner(props: { b: CornerBoard; next: number | null; me: User | null }) {
  const { b, me } = props, rows = [...new Map([...b.top, ...b.around].map((e) => [e.lap.id, e])).values()].sort((x, y) => x.timeMs - y.timeMs)
  const watch = (e: CornerEntry): string | null => {
    const own = e.lap.author.id === me?.id, other = own ? rows.find((x) => x !== e) : b.mine ?? (e === rows[0] ? rows[1] : rows[0])
    if (!other || !e) return null
    // The reader's lap against the row's; the king's is what the others are set against.
    const [lap, vs] = own || (!b.mine && e !== rows[0]) ? [e, other] : [other, e]
    return `${compareHref(lap.lap.id, vs.lap.id)}?p=c${b.corner}`
  }
  return (
    <ol class="kg-board">
      {rows.flatMap((e, i) => {
        const own = e.lap.author.id === me?.id, href = watch(e), jump = i === b.top.length && b.around.length > 0 && !b.around.some((x) => x.lap.id === b.top.at(-1)!.lap.id) && e.rank > b.top.at(-1)!.rank + 1
        return [
          jump ? <li key="gap" class="gap" aria-hidden="true">⋯</li> : null,
          <li key={e.lap.id} class={own ? 'me' : undefined}>
            <span class="bd-pos" title={e.shared ? 'Shared: within 0.01 s' : undefined}>{e.shared ? '=' : ''}{e.rank}</span>
            <a href={to.user(e.lap.author.handle)} aria-label={`${e.lap.author.name}'s profile`}><Avatar user={e.lap.author} size={36} ring={e.rank === 1 ? 'record' : undefined} /></a>
            <span class="bd-who"><b>{nameOf(e, me)}</b>{e.onwardMs === undefined ? null : <span class="k-meta tnum">then {cornerS(e.onwardMs)} s to {props.next ? `C${props.next}` : 'the line'}</span>}</span>
            <span class="bd-fig"><span class="kg-t">{cornerS(e.timeMs)} <small>s</small></span><span class="k-meta tnum">{i ? cornerGap(e.timeMs, rows[0]!.timeMs) : 'Quickest'}</span></span>
            {href ? <a class="k-btn small" href={href} aria-label={`Watch both in C${b.corner}: ${nameOf(e, me)}`}><Icon name="play" fill size={16} /><span class="wide">Watch both</span></a> : <span />}
          </li>,
        ]
      })}
    </ol>
  )
}

export function Kings(props: { trackId: string; line: ArtLine; filters: CornerFilters; me: User | null; at: number | null; onAt: (n: number | null) => void; tell?: (of: { corners: number; yours: number } | null) => void }) {
  const { filters: f, me, at } = props, d = useLive(() => cornerBoards(props.trackId, f), [props.trackId, f.vehicleClass, f.conditions, f.since, me?.id])
  useEffect(() => props.tell?.(d.data && { corners: d.data.length, yours: d.data.filter((b) => b.mine?.rank === 1).length }), [d.data])
  const [small, setSmall] = useState(phone.matches)
  useLayoutEffect(() => { const on = () => setSmall(phone.matches); phone.addEventListener('change', on); return () => phone.removeEventListener('change', on) }, [])
  if (d.error) return <Failed line={d.error} retry={d.retry} />
  if (!d.data) return <div class="kg" aria-busy="true" aria-label="Timing the corners"><Skeleton ratio="4 / 3" radius={18} /><div>{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} h={48} radius={12} class="bd-skel" />)}</div></div>
  const boards = d.data
  if (!boards.length) return <Empty icon="crown" title="No corners to hold here yet" line={f.since || f.conditions ? `No ${f.vehicleClass} lap among those chosen above.` : `No ${f.vehicleClass} lap to time them on.`} />
  // On a wide page one is always open: where there is most to find, else the first.
  const most = [...boards].sort((a, b) => (b.mine?.gapMs ?? 0) - (a.mine?.gapMs ?? 0))[0]!, i = boards.findIndex((b) => b.corner === (at ?? (small ? null : most.mine?.gapMs ? most.corner : boards[0]!.corner))), one = boards[i]
  const yours = boards.filter((b) => b.mine?.rank === 1), next = i + 1 < boards.length ? boards[i + 1]!.corner : null
  return (
    <div class="kg">
      <div class="kg-left">
        <KingMap line={props.line} boards={boards} me={me} at={one?.corner ?? null} pick={props.onAt} />
        {one && !small ? <section aria-label={`Corner ${one.corner}`}><div class="bd-top"><h2>C{one.corner}</h2><span class="k-meta">{says(one)}</span></div><OneCorner b={one} next={next} me={me} /></section> : null}
      </div>
      <section aria-label="Corners">
        <h2>{yours.length ? `You hold ${yours.length} of ${boards.length}` : 'Corner kings'}</h2>
        <ul class="kg-list">
          {boards.map((b) => {
            const king = kingOf(b)
            return (
              <li key={b.corner} class={one?.corner === b.corner ? 'kg-row on' : 'kg-row'}>
                <span class="kg-c">C{b.corner}</span><Avatar user={king.lap.author} size={36} />
                <span class="bd-who"><b>{nameOf(king, me)}</b><span class="k-meta">{says(b) || `${b.drivers} drivers`}</span></span>
                <span class="kg-t">{cornerS(king.timeMs)} <small>s</small></span>
                <button type="button" class="bd-go" aria-label={`C${b.corner}: the board`} aria-pressed={one?.corner === b.corner} onClick={() => props.onAt(b.corner)}><Icon name="caret-right" size={20} /></button>
              </li>
            )
          })}
        </ul>
      </section>
      {small && one ? <Sheet title={`C${one.corner}`} onClose={() => props.onAt(null)} end={<span class="k-meta">{says(one)}</span>}><div class="bd kg-sheet"><OneCorner b={one} next={next} me={me} /></div></Sheet> : null}
    </div>
  )
}
