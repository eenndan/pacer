// WEB-211: the chips over the speed chart, a lazy chunk: lay a lap over the selected one, the ideal lap's line, the brake points, the
// Brake/Throttle band, the next place time is lost. What they turn on is drawn by chartInk.ts and chartHands.ts; the keys stay as they were.

import { useEffect, useRef, useState } from 'preact/hooks'
import type { Session } from '../contracts'
import { gapTo, lapTime } from './format'
import { store, useStore } from './store'

type Ink = typeof import('./chartInk')
type Hands = typeof import('./chartHands')

export default function ChartTools({ session: s }: { session: Session }) {
  const [ink, setInk] = useState<Ink | null>(null), [hands, setHands] = useState<Hands | null>(null), [, again] = useState(0)
  const pop = useRef<HTMLDivElement>(null), add = useRef<HTMLButtonElement>(null)
  const sel = useStore((x) => x.selectedLapN)
  useEffect(() => {
    void import('./chartInk').then((m) => { setInk(() => m as Ink) }).catch(() => {})
    void import('./chartHands').then((m) => { setHands(() => m as Hands) }).catch(() => {})
    let frame = 0
    const on = (): void => { frame ||= requestAnimationFrame(() => { frame = 0; again((n) => n + 1) }) }
    for (const e of ['pacer:marks', 'pacer:laid']) document.addEventListener(e, on)
    return () => { cancelAnimationFrame(frame); for (const e of ['pacer:marks', 'pacer:laid']) document.removeEventListener(e, on) }
  }, [])
  const now = ink?.marksNow(), lay = hands?.laid.current, over = lay?.on() ?? [], why = lay?.why() ?? ''
  const clean = s.laps.filter((l) => l.valid && l.n !== sel).sort((a, b) => a.timeS - b.timeS), best = s.summary.fastestS
  const chip = (m: 'ideal' | 'brakes' | 'band', icon: string, name: string, tip: string) => {
    const st = now?.[m]
    return (
      <button type="button" class="tool-chip" data-mark={m} aria-pressed={!!st?.on && !st.why} aria-disabled={!st || !!st.why || undefined} title={st?.why ? `${tip}\n\n${st.why}` : tip}
        onClick={() => { if (st && !st.why) { ink!.toggle(m); again((n) => n + 1) } }}>
        <i class={icon} aria-hidden="true" />{name}
      </button>
    )
  }
  const place = (): void => {
    const p = pop.current, r = add.current?.getBoundingClientRect()
    if (!p?.matches(':popover-open') || !r) return
    const h = p.offsetHeight, under = innerHeight - r.bottom - 12
    p.style.left = `${Math.max(12, Math.min(innerWidth - p.offsetWidth - 12, r.left))}px`
    p.style.top = `${under >= h ? r.bottom + 6 : Math.max(12, r.top - h - 6)}px`
  }
  const open = (): void => { pop.current!.togglePopover(); place() }
  // The laps laid over are named under the chart, which moves it: the list stays at its button.
  useEffect(() => { const id = requestAnimationFrame(() => requestAnimationFrame(place)); return () => cancelAnimationFrame(id) }, [over.length])
  return (
    <>
      {clean.length ? (
        <button type="button" class="tool-chip" ref={add} aria-haspopup="menu" aria-disabled={!lay || !!why || undefined} title={why || 'Lay more laps over the selected one'} onClick={() => { if (lay && !why) open() }}>
          <svg viewBox="0 0 256 256" aria-hidden="true"><path d="M224 128a8 8 0 0 1-8 8h-80v80a8 8 0 0 1-16 0v-80H40a8 8 0 0 1 0-16h80V40a8 8 0 0 1 16 0v80h80a8 8 0 0 1 8 8Z" /></svg>
          Add a lap{over.length ? ` · ${over.length}` : ''}
        </button>
      ) : null}
      {chip('ideal', 'dash', 'Ideal lap', ink?.IDEAL_TIP ?? '')}
      {chip('brakes', 'tri', 'Brake points', 'Where each lap on the chart starts to brake, on the chart and on the map')}
      {chip('band', 'bars', 'Brake / throttle', ink?.BAND_TIP ?? '')}
      <button type="button" class="tool-chip" title="Go to the next place where this lap loses the most to the fastest (N)" onClick={() => void import('./pass').then((m) => m.nextLoss()).catch((e) => { console.error(e); store.set({ error: "A part of this page didn't load — reload it." }) })}>
        Next loss
        <svg viewBox="0 0 256 256" aria-hidden="true"><path d="M181.700 133.700l-80 80a8 8 0 0 1-11.400-11.400L164.700 128 90.300 53.700a8 8 0 0 1 11.400-11.400l80 80a8 8 0 0 1 0 11.400Z" /></svg>
      </button>
      <div class="lap-pick" ref={pop} popover="auto" role="menu" aria-label="Laps to lay over">
        <p>Laps to lay over lap {sel}</p>
        {clean.map((l) => (
          <button key={l.n} type="button" role="menuitemcheckbox" aria-checked={over.includes(l.n)} onClick={() => { lay?.toggle(l.n); again((n) => n + 1) }}>
            <i ref={(el) => { if (el) el.style.setProperty('--lay', lay?.ink(l.n) || null) }} aria-hidden="true" /><span>Lap {l.n}</span><span>{lapTime(l.timeS)}</span><small>{best === null ? '' : gapTo(l.timeS, best)}</small>
          </button>
        ))}
      </div>
    </>
  )
}
