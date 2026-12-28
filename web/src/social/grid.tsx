// Laps in a grid, page after page, as a club and a track show them. Out of ui.tsx (SRV-96), which Home's first load brings.
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { isLevel } from '../compare/level'
import { usePoster } from '../world/WorldPoster'
import type { FeedPage, LapPost } from './contracts'
import { onGone, standing, type Where } from './gone'
import { restood, without } from './kept'
import { LapMap } from './plot'
import { to } from './routes'
import { Failed, WHO, day, lineOf, onMore, plural, whose } from './ui'
import { secs } from './quicker'

/** What the lap was when it was shared (contracts.ts Honour): a record, one since beaten, a personal best. */
function Honours(props: { post: LapPost }) {
  const h = props.post.honour
  if (!h || (!h.stands && (h.kind === 'best' || h.byS === null))) return null
  return <span class={h.stands ? 'soc-tag own' : 'soc-tag'} title={h.byS === null ? undefined : isLevel(h.byS, h.levelS) ? `${secs(h.byS)} from the one before, too close for GPS to be sure` : `By ${h.byS.toFixed(3)} s when it was shared`}>{h.kind === 'best' ? 'Personal best' : h.stands ? 'Class record' : 'Former record'}</span>
}

function Tags(props: { post: LapPost }) {
  const { post } = props
  return (
    <span class="soc-tags">
      {post.demo ? <span class="soc-tag own" title="Made up, driven by nobody: it counts for no record, best or goal">Demo</span> : null}
      {post.session ? <span class="soc-tag">Session, {plural(post.session.laps.length, 'lap')}</span> : null}
      <span class="soc-tag">{post.vehicleClass}</span>
      <span class="soc-tag">{post.conditions}</span>
      <Honours post={post} />
      {post.media?.state === 'ready' ? <span class="soc-tag">Video</span> : null}
      {!post.offRecord ? null : <span class="soc-tag tnum" title="Against the record of its class there">{post.offRecord > 0 ? '+' : '−'}{Math.abs(100 * post.offRecord).toFixed(1)}%</span>}
      {post.visibility === 'public' || post.source ? null : <span class="soc-tag own">{WHO[post.visibility]}</span>}
    </span>
  )
}

/** A lap in a grid: a profile's, a track's (where a session opens as one), the shelf's (`both`: always the lap). */
export function LapTile(props: { post: LapPost; by?: boolean | 'both' }) {
  const { post } = props, still = usePoster(post, '16:9')
  return (
    <a class="soc-tile" href={post.session && props.by !== 'both' ? to.session(post.id) : to.lap(post.id)}>
      {still ? <img class="soc-map" src={still} alt="" decoding="async" /> : <LapMap trace={post.trace} class="soc-map" width={3} />}
      <span class="soc-tile-time tnum">{lapTime(post.lapTimeS)}</span>
      <span class="soc-tile-what">{props.by === 'both' ? `${whose(post)} · ${post.track.name}` : props.by ? whose(post) : post.track.name}</span>
      <span class="note">{day(post.createdAt)}</span>
      <Tags post={post} />
    </a>
  )
}

/** Pages of laps: the next one is fetched as its button nears the window; the button is there for a
 *  keyboard, and for a page that failed. Always the grid; Home's cards have a list of their own (FeedList.tsx). */
export function LapList(props: { load: (cursor: string | null) => Promise<FeedPage>; grid: true; by?: boolean | 'both'; from?: Where; empty: ComponentChildren }) {
  const [k] = useState((): FeedPage & { done: boolean } => ({ items: [], next: null, done: false }))
  const [, draw] = useState(0)
  const [error, say] = useState<string | null>(null)
  const more = useRef<HTMLButtonElement>(null)
  const busy = useRef(false)
  const live = useRef(true)
  /** The button had the keyboard's focus as laps came in above it: where it stood, how many there were, and whether it was pressed. */
  const held = useRef<{ y: number; n: number; on: boolean } | null>(null), pressed = useRef(false)
  const load = async () => {
    if (busy.current || k.done) return
    busy.current = true
    say(null)
    try {
      const p = await standing(() => props.load(k.next))
      if (!live.current) return
      if (onMore()) held.current = { y: more.current!.getBoundingClientRect().top, n: k.items.length, on: pressed.current }
      const seen = new Set(k.items.map((q) => q.id))
      k.items = [...k.items, ...p.items.filter((q) => !seen.has(q.id))]
      k.next = p.next
      k.done = p.next === null
      draw((n) => n + 1)
    } catch (e) {
      if (live.current) say(lineOf(e))
    } finally {
      busy.current = pressed.current = false
    }
  }
  const grid = useRef<HTMLDivElement>(null)
  const press = () => {
    pressed.current = true   // of a page already on its way too
    void load()
  }
  useLayoutEffect(() => {
    const h = held.current
    if (!h) return
    held.current = null
    // Pressed, or gone with the last page: on to the first that came. Else the button stays where it was in the window (WEB-160).
    if (h.on || !more.current) (grid.current?.children[h.n] as HTMLElement | undefined)?.focus()
    else scrollBy(0, more.current.getBoundingClientRect().top - h.y)
  })
  useEffect(() => {
    live.current = true
    void load()
    const heard = onGone((gone) => { without(k, gone, props.from); draw((n) => n + 1); if (!k.items.length) void load(); else void restood(k).then((is) => { if (is && live.current) draw((n) => n + 1) }) })
    return () => { live.current = false; heard() }
  }, [])
  useEffect(() => {
    // Re-observed after every page: a button still in view then asks for the next at once. Not while it has the focus: what came
    // then came before it, and the Tab key went past it (WEB-149); its press goes on to the first that came.
    if (!more.current || k.done || error) return
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && !onMore() && void load(), { rootMargin: '600px' })
    io.observe(more.current)
    return () => io.disconnect()
  }, [k.items.length, k.done, error])

  if (error && !k.items.length) return <Failed line={error} retry={() => void load()} />
  if (k.done && !k.items.length) return <div class="soc-empty">{props.empty}</div>
  return (
    <>
      {k.items.length ? (
        <div class="soc-grid" ref={grid}>{k.items.map((p) => <LapTile key={p.id} post={p} by={props.by} />)}</div>
      ) : (
        <div class="soc-grid" aria-busy="true" aria-label="Loading laps">
          {[0, 1, 2].map((i) => <div key={i} class="soc-skel tile" />)}
        </div>
      )}
      {k.items.length && !k.done ? (
        <div class="soc-more">
          {error ? <span class="soc-err" role="alert">{error}</span> : null}
          <button type="button" ref={more} onClick={press}>Load more</button>
        </div>
      ) : null}
    </>
  )
}
