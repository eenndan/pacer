// WEB-209: Compare, by name: the lap to put beside the selected one, from this session (SRV-73: on Compare's own page, as with anybody else's), from a recording of mine (reference.tsx, which
// was a closed panel at the page's foot) or from the laps shared at this track (the comparison studio's own page). Gone once
// there are two; its chunk is fetched as it opens.

import { LANG } from '../kit/lang'
import { dragDown, thrown } from '../kit/drag'
import { reducedMotion } from '../kit/theme'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { comparable } from '../analysis/compare'
import type { Session } from '../contracts'
import type { LapPost, LeaderboardEntry } from '../social/contracts'
import { gap, gapTo, lapTime } from './format'
import { IconButton } from './Head'
import { lapClicked } from './keys'
import './menus.css'
import { phone, setPanels } from './panels'
import { RefPanel } from './reference'
import { besideLap, store, useStore } from './store'

type From = 'here' | 'mine' | 'shared'
const TABS: readonly (readonly [From, string])[] = [['here', 'This session'], ['mine', 'My recordings'], ['shared', 'Shared laps']]
let last: From = 'here'
/** WEB-254: the tab it opens on next. */
export const startAt = (f: From): void => { last = f }
const close = (): void => setPanels({ picker: false })

function Here({ session: s }: { session: Session }) {
  const a = useStore((x) => x.selectedLapN), lapA = s.laps.find((l) => l.n === a)
  const rows = useMemo(() => s.laps.filter((l) => l.valid).sort((x, y) => x.timeS - y.timeS), [s.laps]), best = s.summary.fastestN
  if (rows.length < 2) return <p class="picker-none">One timed lap here: nothing to put beside it. A lap of another recording will do.</p>
  return <ul class="picker-list">
    {rows.filter((l) => l.n !== a).map((l) => (
      <li key={l.n}><button type="button" class="row" disabled={!!lapA && !comparable(s, lapA.n, l.n)} onClick={() => { close(); besideLap(l.n) }}>
        <span>Lap {l.n}{l.n === best ? <small> · fastest</small> : !l.clean ? <small> · not clean</small> : null}</span>
        <span>{lapTime(l.timeS)}</span><span>{lapA ? gapTo(l.timeS, lapA.timeS) : ''}</span>
      </button></li>
    ))}
  </ul>
}

/** WEB-254: the best before this one, first of my recordings. */
function Before({ session: s }: { session: Session }) {
  const pb = useStore((x) => x.pb), [is, set] = useState<import('./best').Before | null>(null)
  useEffect(() => {
    let live = true
    if (pb) void import('./best').then((m) => m.before(s)).then((b) => { if (live) set(b) }).catch((e) => console.warn('[best]', e))
    return () => void (live = false)
  }, [s, pb])
  const { stood, rec } = is ?? {}
  if (!stood || !rec) return null
  return <ul class="picker-list"><li><button type="button" class="row" onClick={() => { void import('./best').then((m) => m.beside(rec)); if (phone.matches) close() }}>
    <span>Previous best{stood.prev!.startMs ? <><br /><small>{new Date(stood.prev!.startMs).toLocaleDateString(LANG, { day: 'numeric', month: 'short' })}</small></> : null}</span>
    <span>{lapTime(stood.prev!.timeS)}</span><span>{s.summary.fastestS === null ? '' : gapTo(stood.prev!.timeS, s.summary.fastestS)}</span>
  </button></li></ul>
}

function Shared({ session: s }: { session: Session }) {
  const [list, set] = useState<LeaderboardEntry[] | null | undefined>(undefined), a = useStore((x) => x.selectedLapN) ?? s.summary.fastestN
  const lapA = s.laps.find((l) => l.n === a), [friends, setFriends] = useState<LapPost[] | null>(null)
  // What friends sent as files (WEB-288): on no board, and first here.
  useEffect(() => {
    let live = true
    void (async () => {
      const [{ fits, fromPost, openSlots }, { friendLaps }] = await Promise.all([import('../compare/storeLaps'), import('../friends/letters')]), all = await friendLaps(), own = all.length ? (await openSlots()).slots[0] : undefined
      if (live) setFriends(own ? all.filter((p) => fits(fromPost(p), own) === null) : [])
    })().catch((e) => { console.error(e); if (live) setFriends([]) })
    return () => void (live = false)
  }, [s])
  useEffect(() => {
    let live = true
    void (async () => {
      const [{ trackOf }, { openSlots }, { boardNear }, { trackNames }] = await Promise.all([import('../social/mine'), import('../compare/storeLaps'), import('../boards/places'), import('../boards/names')])
      const id = await trackOf(s) ?? (await openSlots(s.summary.fastestN ?? undefined)).trackId ?? (await trackNames()).find((t) => t.name === s.track.name)?.id
      const got = id ? (await boardNear(id, {}, { first: 40, timeS: lapA?.timeS })).rows : null
      if (live) set(got)
    })().catch((e) => { console.error(e); if (live) set(null) })
    return () => void (live = false)
  }, [s])
  if (list === undefined || !friends) return <p class="picker-none">Looking for laps at this track…</p>
  const row = (post: LapPost, name: string, line: string) => (
    <li key={post.id}><button type="button" class="row" onClick={() => { close(); location.hash = `#/compare/${encodeURIComponent(post.id)}/open-${a}` }}>
      <span>{name}<br /><small>{line}{post.media ? ' · video' : ''}</small></span>
      <span>{lapTime(post.lapTimeS)}</span><span>{lapA ? gap(post.lapTimeS - lapA.timeS) : ''}</span>
    </button></li>
  )
  if (!list?.length && !friends.length) return <div class="picker-none"><p>No lap shared at this track yet. Post yours, or pick any two laps in Compare.</p><a class="act" href="#/compare">Open Compare</a></div>
  // SRV-100: with a slow lap open everybody seemed quicker than who was the quickest there (two of two).
  const best = s.laps.find((l) => l.n === s.summary.fastestN)
  return <>
    {best && lapA && best !== lapA ? <p class="picker-none">Beside lap {a}. Your best, lap {best.n}, is {lapTime(best.timeS)}.</p> : null}
    {friends.length ? <><h3 class="picker-of">From friends</h3><ul class="picker-list">{friends.map((p) => row(p, p.author.name, 'From a file'))}</ul></> : null}
    {list?.length ? <>{friends.length ? <h3 class="picker-of">Leaderboard</h3> : null}<ul class="picker-list">{list.map(({ post, rank }) => row(post, `${rank}. ${post.author.name}`, `@${post.author.handle}`))}</ul></> : null}
  </>
}

export default function ComparePicker({ session }: { session: Session }) {
  const [from, pick] = useState<From>(last), a = useStore((x) => x.selectedLapN), cross = useStore((x) => !!x.cross), had = useRef(cross)
  const lapA = session.laps.find((l) => l.n === a), demo = !!store.get().demo
  const box = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    box.current?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Tab' && box.current?.contains(document.activeElement)) {   // round and round in it
        const all = [...box.current.querySelectorAll<HTMLElement>('button, input, a[href], select')].filter((x) => x.tabIndex >= 0 && x.checkVisibility() && !x.matches(':disabled')), i = all.indexOf(document.activeElement as HTMLElement)
        if (e.shiftKey ? i > 0 : i < all.length - 1) return
        e.preventDefault()
        all.at(e.shiftKey ? -1 : 0)?.focus()
        return
      }
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      close()   // the focus goes back to where it was (Head.tsx)
    }
    const away = (e: Event): void => { if (phone.matches && !(e.target as Element).closest('.picker, .act.go')) close() }
    addEventListener('keydown', key, true)
    addEventListener('pointerdown', away, true)
    const still = dragDown(box.current!, { when: () => phone.matches, top: '.picker-top, .picker-a', close: () => thrown(box.current!, close) })
    return () => { still(); removeEventListener('keydown', key, true); removeEventListener('pointerdown', away, true) }
  }, [])
  // Both are chosen: out of the way, and the two films run from their lines.
  useEffect(() => {
    if (cross && !had.current) { close(); if (a !== null && !reducedMotion()) lapClicked(a) }
    had.current = cross
  }, [cross])
  return (
    <section class="picker" role="dialog" tabIndex={-1} ref={box} aria-label="Compare laps">
      <div class="picker-top"><h2>Compare</h2><IconButton n="close" label="Close" onClick={close} /></div>
      <div class="picker-a"><i class="dot-a" /><span><b>Lap {a}</b> {lapA ? lapTime(lapA.timeS) : ''}</span><span>against</span><i class="dot-b" />
        <span>{cross ? <b>another recording</b> : 'pick a lap'}</span></div>
      <div class="seg" role="tablist" aria-label="Where the other lap is from">
        {TABS.map(([id, name]) => <button type="button" role="tab" key={id} aria-selected={from === id} onClick={() => { last = id; pick(id) }}>{name}</button>)}
      </div>
      {from === 'here' ? <Here session={session} /> : from === 'mine' ? demo
        ? <p class="picker-none">The demo stands alone. With a recording of your own open, any other of yours can be put beside it here.</p> : <div class="ref"><Before session={session} /><RefPanel /></div> : <Shared session={session} />}
      {cross ? <div class="picker-foot"><button type="button" class="act" onClick={() => store.set({ refLapN: null, cross: false })}>Stop comparing</button></div> : null}
    </section>
  )
}
