// The moment a lap is posted (WEB-332), on the post itself: its line is drawn, its time lands, and one true thing is said of it (win.ts) under the picture,
// with Send and Story one tap away. Under two seconds; any touch or key ends it. With reduced motion only what is left of it is there, at once.
import { render } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { openSend } from '../community/send'
import type { Attach } from '../community/types'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import '../kit/Media'   // of Home's first load: asked for together they stay one file, where apart they were half a KB more of it
import { reducedMotion } from '../kit/theme'
import { toast } from '../kit/toast'
import { TrackArt, placeOf } from '../kit/TrackArt'
import type { LapPost } from './contracts'
import { to } from './routes'
import { FLIGHT, type Ghost, cardOf, fly, sparks } from './shareFly'
import { Later, failed } from './ui'
import type { Told } from './win'
import './won.css'

const aDay = () => import('../days/Line')
const FOOT = 0.27   // as the card's own art (Card.tsx): the one goes over into the other
/** From its line's first metre: when the time has landed, and when the picture under it is there again. */
const LANDS = 800, OVER = 1150

/** Said as it is posted (SRV-105): it stood in the lap's own menu alone, and one of two went through twelve presses for it. */
const SEEN = { public: 'Everybody can see it', followers: 'Only your followers can see it', private: 'Only you can see it' }
const seen = (p: LapPost) => (import.meta.env.VITE_ONLINE && !p.demo ? `. ${SEEN[p.visibility]}` : '')
export interface Win { post: LapPost; told: Told; /** The browser may delete what it keeps. Of a lap that won something it is said a tap away. */ unsafe: boolean; more: { label: string; run: () => void } }

function Says({ post, told, unsafe, more }: Win) {
  const [said, say] = useState(false), [story, put] = useState<'no' | 'busy' | 'in'>('no'), what: Attach = { kind: 'lap', postId: post.id }
  // A line that comes into a place already there is said, once; one that comes with its place is not.
  useEffect(() => { const t = setTimeout(say, 60, true); return () => clearTimeout(t) }, [])
  // At once here: the lap is one's own, looked at and with its words a moment ago. From the send sheet it is shown first (story.action.ts).
  const key = useRef(crypto.randomUUID()).current, add = () => {
    if (story !== 'no') return
    put('busy')
    import('../community/api/stories').then((m) => m.addStory({ key, attach: what })).then((s) => { put('in'); toast(import.meta.env.VITE_ONLINE ? `In your story for 24 hours. ${SEEN[post.visibility]}` : 'Added to your story', { action: { label: 'View', run: () => { location.hash = to.stories(s.id) } } }) }, (e) => { put('no'); toast(failed(e), { bad: true }) })
  }
  return (
    <>
      <p role="status">{said ? <>{post.demo || told.text === 'Posted' ? null : <span class="soc-sr">Posted. </span>}{told.text}{seen(post)}</> : null}</p>
      {unsafe && !told.won ? <p class="k-meta">This browser may delete it: save a copy as a file</p> : null}
      {post.demo ? null : <Later quiet load={aDay} with={{ lap: post.id, posted: true }} />}
      <div>
        <button type="button" class="k-btn small" aria-haspopup="dialog" onClick={(e) => void openSend(what, e.currentTarget)}><Icon name="paper-plane-tilt" size={18} />Send</button>
        <button type="button" class="k-btn small" aria-disabled={story !== 'no'} onClick={add}><Icon name={story === 'in' ? 'check' : 'plus-circle'} size={18} />{story === 'in' ? 'In your story' : 'Story'}</button>
        <button type="button" class="k-btn small quiet" onClick={more.run}>{more.label}</button>
      </div>
    </>
  )
}

function Moment({ post, box, time }: { post: LapPost; box: DOMRect; time: HTMLElement }) {
  const at = time.getBoundingClientRect()
  const line = useMemo(() => { const { px, py, w } = placeOf({ line: post.trace, foot: FOOT }, box.width, box.height); return { w, d: [...px].map((x, i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${py[i]!.toFixed(1)}`).join('') } }, [])
  return (
    <>
      <span class="won-art"><TrackArt line={post.trace} foot={FOOT} /></span>
      <svg viewBox={`0 0 ${box.width} ${box.height}`}><path class="glow" pathLength={1} d={line.d} stroke-width={line.w * 3.4} /><path pathLength={1} d={line.d} stroke-width={line.w} /></svg>
      <span class="won-t" style={{ left: `${at.left - box.left}px`, top: `${at.top - box.top}px`, fontSize: getComputedStyle(time).fontSize }}><LapTime s={post.lapTimeS} size="l" /></span>
    </>
  )
}

/** Home, the post in sight with what is said of it, and the moment over its picture. */
export async function celebrate(ghost: Ghost | null, win: Win): Promise<void> {
  const { post, told } = win
  if (location.hash !== '#/') location.hash = '#/'
  scrollTo(0, 0)
  const card = await cardOf(post.id, 1800), media = card?.querySelector<HTMLElement>('.fd-media'), time = media?.querySelector<HTMLElement>('.k-time')
  if (!card || !media || !time) { ghost?.el.remove(); return void toast(told.text + seen(post), { ms: 7000, action: win.more }) }
  const bar = document.createElement('div')
  bar.className = 'won-bar'
  bar.setAttribute('role', 'group')
  bar.setAttribute('aria-label', 'Your new post')
  media.after(bar)
  render(<Says {...win} />, bar)
  // The whole post, from its head to what is said under it. Where that is more than the window holds, its foot: the time and the words are there.
  const head = document.getElementById('topbar')?.offsetHeight ?? 0, dock = document.querySelector('.dock')?.getBoundingClientRect().top ?? innerHeight
  const aim = () => Math.max(card.getBoundingClientRect().top - head - 4, bar.getBoundingClientRect().bottom - (dock || innerHeight) + 8)
  scrollBy(0, aim())
  if (reducedMotion()) {   // held where it is while what stands above comes in, as below
    let left = 60
    const off = () => { left = 0; for (const e of HANDS) removeEventListener(e, off, true) }
    for (const e of HANDS) addEventListener(e, off, { capture: true, passive: true })
    const stay = () => { if (left-- <= 0) return off(); if (Math.abs(aim()) > 1) scrollBy(0, aim()); requestAnimationFrame(stay) }
    return stay()
  }

  const pic = media.querySelector('.k-media')!, box = pic.getBoundingClientRect(), over = document.createElement('div')
  over.className = 'won'
  over.dataset.theme = 'dark'
  over.setAttribute('aria-hidden', 'true')
  over.style.height = `${box.height}px`
  const from = ghost ? FLIGHT * 0.75 : 0
  for (const e of [over, bar]) e.style.setProperty('--from', `${from}ms`)
  bar.classList.add('comes')
  media.append(over)
  render(<Moment post={post} box={box} time={time} />, over)
  if (ghost) void fly(ghost, box)
  let on = true
  const t0 = performance.now()
  const end = () => {
    if (!on) return
    on = false
    for (const e of HANDS) removeEventListener(e, end, true)
    ghost?.el.remove()
    over.classList.add('end')
    bar.classList.remove('comes')
    setTimeout(() => { render(null, over); over.remove() }, 400)   // until then the touch that ended it opens nothing under it
  }
  for (const e of HANDS) addEventListener(e, end, { capture: true, passive: true })
  // What stands above the post may still come in: it is held where it is until then.
  const hold = () => {
    if (!on) return
    const d = aim()
    if (Math.abs(d) > 1) scrollBy(0, d)
    if (told.won && !fired && performance.now() - t0 > from + LANDS) {
      fired = true
      const r = time.getBoundingClientRect()
      navigator.vibrate?.(12)
      sparks(r.left + r.width / 2, r.top + r.height / 2)
    }
    if (performance.now() - t0 > from + OVER) end()
    else requestAnimationFrame(hold)
  }
  let fired = false
  requestAnimationFrame(hold)
}
const HANDS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
