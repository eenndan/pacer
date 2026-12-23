// WEB-96: what the desktop's Laps table does with its slow-lap notes beyond the "▼ C5" cue (which
// LapTable.tsx draws), a lazy chunk mounted at the end of the table's box once the late message has
// brought a note:
//   the hover — a noted lap's Lap and Time cells say where its time went, the rule, the trust lines;
//   the finder — "2 slow laps marked ▼ · next ›" under the rows: it scrolls to the next cue row and
//     outlines it, and selects nothing (lap_table._next_slow_lap);
//   the cue click — a Lap cell wearing the cue selects its lap, rings the culprit corner on the map
//     and plays the lap's pass through it, zoomed (lap_table._on_cell_clicked; app/pass.ts, WEB-113).
// The footer is sticky at the box's bottom, after the last row, so its arrival moves no row.

import { useEffect, useRef } from 'preact/hooks'
import type { Session } from '../contracts'
import { FINDER_NEXT, FINDER_NEXT_NAME, finderText, finderTip, nextCue, noteTip } from '../analysis/slowTips'
import { clearRing, playCue } from './pass'
import { useStore } from './store'

const OUTLINE_MS = 1200 // motion.FINDER_OUTLINE_MS
const INK = { outline: '2px solid var(--fg)', outlineOffset: '-2px' }

export default function LapNotes({ session: s }: { session: Session }) {
  const slow = s.stats!.slow!
  const foot = useRef<HTMLDivElement>(null)
  const selected = useStore((x) => x.selectedLapN)
  const landed = useRef<{ n: number; ink: Animation } | null>(null)
  const left = useRef(0) // where the finder's own scroll left the box (and a phone's page)
  const box = (): HTMLElement => foot.current!.closest<HTMLElement>('section.laps')!
  const at = (): number => box().scrollTop + scrollY
  const rows = (): HTMLTableRowElement[] => [...box().querySelectorAll<HTMLTableRowElement>('tbody tr')]
  const noteOf = (tr: Element | null) => {
    const n = tr && s.laps[rows().indexOf(tr as HTMLTableRowElement)]?.n
    return n ? slow.notes.find((x) => x[0] === n) : undefined
  }
  const text = finderText(slow)

  // The hovers, on cells whose title LapTable never sets.
  useEffect(() => {
    const cells = rows().flatMap((tr) => { const n = noteOf(tr); return n ? [...tr.cells].slice(0, 2).map((td) => { td.title = noteTip(slow, n); return td }) : [] })
    return () => { for (const td of cells) td.removeAttribute('title') }
  }, [slow])

  useEffect(() => {
    const b = box()
    const click = (e: MouseEvent): void => {
      const t = e.target as Element, td = t.closest('td')
      if (!td || t.closest('button')) return
      const note = td.cellIndex === 0 ? noteOf(td.parentElement) : undefined
      clearRing() // a lap pick takes the owned ring down, and the cue then pins its own
      // Shift is the table's compare gesture, ⌘ / ⌃ a selection one: the row's own click.
      if (!note?.[4] || e.shiftKey || e.metaKey || e.ctrlKey) return
      e.stopPropagation() // not the lap from its start as well
      playCue(s, note[0], Number(/\d+/.exec(note[1])![0]), note[4])
    }
    const clear = (e?: Event): void => {
      if ((e?.type === 'scroll' && at() === left.current) || foot.current?.contains(e?.target as Node)) return
      landed.current?.ink.cancel()
    }
    b.addEventListener('click', click, true)
    b.addEventListener('pointerdown', clear)
    addEventListener('scroll', clear, true)
    return () => {
      b.removeEventListener('click', click, true)
      b.removeEventListener('pointerdown', clear)
      removeEventListener('scroll', clear, true)
      clear()
    }
  }, [s, slow])

  // Another lap selected: the outline goes, and the selected row clears the footer (the
  // table scrolls it to the box's edge, which the footer now covers).
  useEffect(() => {
    landed.current?.ink.cancel()
    const b = box(), tr = b.querySelector('tr.sel'), f = foot.current!
    if (tr && b.scrollHeight > b.clientHeight)
      b.scrollTop += Math.max(0, tr.getBoundingClientRect().bottom - f.getBoundingClientRect().top)
  }, [selected])

  const next = (): void => {
    const b = box(), all = rows(), phone = matchMedia('(max-width: 700px)').matches
    const cues = all.flatMap((tr, i) => (noteOf(tr)?.[1] ? [i] : []))
    const r = b.getBoundingClientRect(), h = foot.current!.offsetHeight
    // The rows' viewport: between the sticky head and the footer; a phone's table scrolls the page.
    const top = phone ? 0 : r.top + b.clientTop + b.querySelector('thead')!.offsetHeight
    const end = phone ? innerHeight - h : r.top + b.clientTop + b.clientHeight - h
    const seen = (tr: Element | undefined): boolean => {
      const q = tr?.getBoundingClientRect()
      return !!q && q.bottom > top + 1 && q.top < end - 1
    }
    const last = landed.current ? all.findIndex((_, i) => s.laps[i]!.n === landed.current!.n) : -1
    const tr = all[nextCue(cues, last >= 0 && seen(all[last]) ? last : null, Math.max(0, all.findIndex(seen)))]!
    landed.current?.ink.cancel()
    const q = tr.getBoundingClientRect(), by = (q.top + q.bottom - top - end) / 2
    if (phone) scrollBy(0, by)
    else b.scrollTop += by
    left.current = at()
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    landed.current = { n: noteOf(tr)![0], ink: tr.animate([INK, still ? INK : { ...INK, outlineColor: 'transparent' }],
      still ? { duration: 1, fill: 'forwards' } : OUTLINE_MS) }
  }

  const tip = finderTip(slow)
  return (
    <div class="slow-find" ref={foot} hidden={!text}>
      <span title={tip}>{text}</span>
      {/* A mouse press leaves the focus where it was, so ↑/↓ go on walking laps. */}
      <button type="button" aria-label={FINDER_NEXT_NAME} title={tip} onMouseDown={(e) => e.preventDefault()} onClick={next}>{FINDER_NEXT}</button>
    </div>
  )
}
