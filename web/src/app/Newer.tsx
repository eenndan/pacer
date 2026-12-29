// SRV-100: what app/readAgain.ts found, a line and two presses each: the laps of a kept recording that would be others by the rules of today, and what was posted with a time that is no more.
import { useState } from 'preact/hooks'
import { focusUnder } from '../kit/back'
import { toast } from '../kit/toast'
import { to } from '../social/routes'
import { lapTime } from './format'
import { stays } from '../analysis/newer'
import { leave, leavePosts, readAgain } from './readAgain'
export { look } from './readAgain'   // one piece to fetch, with what else goes through the kept recordings
export { keepDay, look as lookBeside } from './keepOthers'
export { default as PutIn } from './PutIn'
import { store, useStore } from './store'

const list = (n: readonly string[]): string => (n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n[0]!)
export default function Newer({ class: c, act, close = (then) => then?.() }: { class: string; act?: string; close?: (then?: () => void) => void }) {
  const o = useStore((s) => s.older), stale = useStore((s) => s.stale), s = useStore((x) => x.session), [busy, set] = useState(false)
  const lost = (e: unknown): void => { console.error(e); set(false); toast("That wasn't kept: this browser's store refused it. Try again.", { bad: true }) }
  const again = (): void => {
    set(true)
    void readAgain(o!).then((no) => { if (no) { set(false); return toast(no, { bad: true }) }
      close()
      if (no === null) return
      { const { laps, summary: { fastestN: n } } = store.get().session!, l = laps.find((x) => x.n === n); toast(`Read again${l ? `: your best lap is ${lapTime(l.timeS)}` : ''}`) }
      requestAnimationFrame(() => requestAnimationFrame(() => focusUnder([...document.querySelectorAll<HTMLElement>('main.session :is(h1, [role=tab][aria-selected=true])')].find((e) => e.getClientRects().length))))   // the button is gone with the page it was on; a phone shows no heading
    }, lost)
  }
  const best = s?.laps.find((l) => l.n === s.summary.fastestN), post = (): void => close(() => void import('../social/ShareSheet').then((m) => { const { files, view } = store.get(); m.openComposer({ session: s!, files, lapN: best!.n, named: true, shows: s!.film ? 'film' : view || s!.steadier !== undefined ? 'steady' : false }) }).catch(lost))
  if (o) return (
    <div class={c}>
      <span>Pacer times laps better than when you kept this recording. {o.says} {stays(o.now)}{o.posted ? `, and what you posted keeps its time until you change that yourself` : ''}.</span>
      <button type="button" class={act} disabled={busy} onClick={again}>{busy ? 'Reading…' : 'Read it again'}</button>
      <button type="button" class={act} disabled={busy} onClick={() => void leave(o).then(() => toast('It stays, and is not asked again', { ms: 10_000, action: { label: 'Undo', run: () => void leave(o, true).catch(lost) } }), lost)}>Leave it</button>
    </div>
  )
  if (!stale || !s) return null
  const { all, id } = stale, one = all.length === 1
  return (
    <div class={c}>
      <span>You posted {list(all.map((p) => lapTime(p.timeS)))} from this recording, and {one ? 'it still stands' : 'they still stand'} there with {one ? 'that time' : 'those times'}. A posted time can't be changed: delete {one ? 'the post' : 'those posts'} there{best ? `, and post ${lapTime(best.timeS)} instead` : ''}.</span>
      {all.map((p) => <a key={p.id} class="act go" href={to.lap(p.id)} onClick={() => close()}>See {one ? 'the post' : lapTime(p.timeS)}</a>)}
      {best ? <button type="button" class={act} onClick={post}>Post {lapTime(best.timeS)}</button> : null}
      <button type="button" class={act} onClick={() => void leavePosts(id).catch(lost)}>Leave {one ? 'it' : 'them'}</button>
    </div>
  )
}
