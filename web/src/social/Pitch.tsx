// What this place is and how to begin (WEB-228, WEB-330): two laps driven against each other, one line, the way to add a video. For somebody with
// nothing here yet, until it is waved away. After the second post on a phone, beside the laps on a wide window: never over the first post.
import { useEffect, useRef, useState } from 'preact/hooks'
import { factsOf } from '../community/facts'
import './pitch.css'
import { to } from './routes'
import { start, two } from './taste'
import { ownLap } from './ownLap'

/** Whether this browser has a recording, or the card was waved away (index.html). */
export const begun = (): boolean => document.documentElement.dataset.mine !== undefined

/** Nor is it for somebody who has shared a lap, on a browser that is new to them (SRV-32). */
export async function sharedBefore(): Promise<boolean> {
  if (begun()) return true
  const r = await import('../community/reader').then((m) => m.withOwn()), own = r.posts.some((p) => p.mine)
  if (own) seen()
  return own
}
const seen = () => {
  document.documentElement.dataset.mine = ''
  try { localStorage.setItem('pacer.hi', '1') } catch { /* no storage: until the page is left */ }
}

export function Pitch(props: { /** Among the laps: lower. */ slim?: boolean; leave?: () => void; drop?: () => void }) {
  const box = useRef<HTMLDivElement>(null), [here, set] = useState(() => !begun()), [see, lead] = useState('#/compare')
  useEffect(() => {
    if (!here) return void props.drop?.()   // begun since the list was made
    let on = true, stop = () => {}
    void sharedBefore().then(async (was) => {
      if (was) { if (on) { set(false); props.drop?.() } return }
      const got = await two()
      if (!got || !on) return
      const [ref, own] = got
      lead(to.compare(ref.id, own.id))
      const f = await factsOf(own, ref)
      if (on && box.current) stop = start(box.current, f)
    }).catch(console.error)
    return () => { on = false; stop() }
  }, [])
  const hide = () => {
    seen()
    // To what comes after it, or the keyboard is nowhere (SRV-101).
    const next = [...document.querySelectorAll<HTMLElement>('main a[href], main button')].find((e) => !box.current!.parentElement!.contains(e) && box.current!.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING && e.getClientRects().length)
    set(false)
    props.drop?.()
    next?.focus({ preventScroll: true })
  }
  return here ? (
    <section class={`pitch ${props.slim ? 'slim' : ''}`} aria-label="What Pacer does">
      <div class="taste" ref={box} aria-hidden="true" />
      <div class="pitch-in">
        <h2>See where the time goes</h2>
        <p>Add your GoPro video or your lap timer’s file, then put any two laps side by side.</p>
        <div class="pitch-do">{/* Whoever has a recording does not see this. It opened the files without a word, and five of five had none to choose (SRV-101). */}<button type="button" class="k-btn primary" aria-haspopup="dialog" onClick={ownLap}>Add your video</button>{props.slim ? null : <a class="k-btn" href={see}>See one</a>}</div>
      </div>
      <button type="button" class="k-icon-btn pitch-x" aria-label="Hide this" onClick={hide}>×</button>
    </section>
  ) : null
}
