// A day to come and its time, chosen as they are said (SRV-99): the days somebody means are there by name, any other is in a month with its weekdays over it, and the time is read as the club's page writes it. The browser's own
// fields showed a Saturday as 01/02/2027, which is another day to half of those who read it, and ten o'clock as 10:00 AM.
import { LANG } from '../src/kit/lang'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { isoOf } from '../src/days/when'
import { Chip } from '../src/kit/controls'
import { Icon } from '../src/kit/Icon'

/** At noon: a day of 23 hours is one day. */
const noon = (iso: string): Date => new Date(`${iso}T12:00:00`), after = (iso: string, n: number): string => { const d = noon(iso); d.setDate(d.getDate() + n); return isoOf(d.getTime()) }
const short = new Intl.DateTimeFormat(LANG, { weekday: 'short', day: 'numeric', month: 'short' }), full = new Intl.DateTimeFormat(LANG, { weekday: 'long', day: 'numeric', month: 'long' }), title = new Intl.DateTimeFormat(LANG, { month: 'long', year: 'numeric' }), letter = new Intl.DateTimeFormat(LANG, { weekday: 'short' }), narrow = new Intl.DateTimeFormat(LANG, { weekday: 'narrow' })
export const shortDay = (iso: string): string => short.format(noon(iso))
/** The next two weekends and the day that is offered; where a day is `moved`, those beside it and a week on. */
const likely = (today: string, near: string, moved: boolean): string[] => {
  const sat = after(today, (6 - noon(today).getDay() + 7) % 7), all = [near, ...(moved ? [after(near, -1), after(near, 1), after(near, 7)] : []), sat, after(sat, 1), after(sat, 7), after(sat, 8)]
  return [...new Set(all.filter((d) => d >= today))].slice(0, 5).sort()
}
/** Six in the morning to ten at night, by the quarter; and what is there already, whatever it is. */
const QUARTERS = Array.from({ length: 65 }, (_, i) => `${String(6 + (i >> 2)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`)

/** Where a machine's own calendar begins with Sunday, this one does (the States, Japan, Brazil); else with Monday, also where a browser does not say. */
const SUNDAY = ((): boolean => { try { const l = new Intl.Locale(navigator.language) as Intl.Locale & { weekInfo?: { firstDay: number }; getWeekInfo?: () => { firstDay: number } }; return (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay === 7 } catch { return false } })()
const col = (d: Date): number => (d.getDay() + (SUNDAY ? 0 : 6)) % 7

function Month({ on, first, pick }: { on: string; first: string; pick: (iso: string) => void }) {
  const [at, turn] = useState(() => `${(on < first ? first : on).slice(0, 8)}01`), month = noon(at), by = (n: number) => { const d = noon(at); d.setMonth(d.getMonth() + n); turn(isoOf(d.getTime())) }
  const lead = col(month), days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  // One stop for Tab, and the arrows from there: with a stop for each day the end of a month was thirty presses away, and what sends it behind them.
  const [to, go] = useState(''), box = useRef<HTMLDivElement>(null), here = (iso: string) => iso.startsWith(at.slice(0, 8)) && iso >= first, stop = here(to) ? to : here(on) ? on : at < first ? first : at
  useLayoutEffect(() => { if (to) box.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus() }, [to])
  const key = (e: KeyboardEvent) => {
    const day = col(noon(stop)), n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -day, End: 6 - day }[e.key]
    if (n === undefined || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    const then = after(stop, n), next = then < first ? first : then
    turn(`${next.slice(0, 8)}01`)
    go(next)
  }
  return (
    <div class="to-month" role="group" aria-label={title.format(month)}>
      <div><button type="button" class="k-icon-btn" aria-label="The month before" disabled={at <= first} onClick={() => { const d = noon(at); d.setMonth(d.getMonth() - 1); const then = isoOf(d.getTime()); go(then > first ? '' : on.startsWith(then.slice(0, 8)) && on >= first ? on : first) /* the button is off there, and would take the focus with it */; by(-1) }}><Icon name="caret-left" size={18} /></button><b aria-live="polite">{title.format(month)}</b><button type="button" class="k-icon-btn" aria-label="The month after" onClick={() => { go(''); by(1) }}><Icon name="caret-right" size={18} /></button></div>
      <div class="to-days" ref={box} onKeyDown={key}>{Array.from({ length: 7 }, (_, i) => { const d = new Date(2024, 0, (SUNDAY ? 7 : 1) + i, 12); return <span key={`w${i}`} aria-hidden="true"><span>{letter.format(d)}</span><span>{narrow.format(d)}</span></span> })}
        {Array.from({ length: days }, (_, i) => { const iso = `${at.slice(0, 8)}${String(i + 1).padStart(2, '0')}`; return <button type="button" key={iso} style={i ? undefined : { gridColumnStart: lead + 1 }} tabIndex={iso === stop ? 0 : -1} aria-pressed={iso === on} aria-label={full.format(noon(iso))} disabled={iso < first} onClick={() => pick(iso)}>{i + 1}</button> })}</div>
    </div>
  )
}

/** `was`: the day that stands there, where one is changed. */
export function When({ on, at, was, set }: { on: string; at: string; was?: string; set: (d: { on?: string; at?: string }) => void }) {
  const box = useRef<HTMLDivElement>(null), today = isoOf(Date.now()), [near] = useState(was && was >= today ? was : on), [open, show] = useState(false), some = likely(today, near, !!was), all = some.includes(on) ? some : [...some, on].sort()
  return (
    <>
      <div class="to-when" role="group" aria-label="Day" ref={box}><span>Day</span>
        <div class="to-asks">{all.map((d) => <Chip key={d} on={d === on} onClick={() => { set({ on: d }); show(false) }}>{d === today ? 'Today' : shortDay(d)}</Chip>)}<button type="button" class="k-chip" aria-expanded={open} onClick={() => show(!open)}><Icon name="calendar-blank" size={18} />Another day</button></div>
        {open ? <Month on={on} first={today} pick={(d) => { set({ on: d }); show(false); queueMicrotask(() => box.current?.querySelector<HTMLElement>('[aria-pressed=true]')?.focus()) }} /> : null}</div>
      <label>Time<select aria-label="Time" value={at} onChange={(e) => set({ at: e.currentTarget.value })}><option value="">Not known yet</option>{[...new Set([...QUARTERS, ...(at ? [at] : [])])].sort().map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
    </>
  )
}
