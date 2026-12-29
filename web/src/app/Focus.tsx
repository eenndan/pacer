// WEB-210: the focus corners on the page (coaching_panel.FocusBlock): up to three, each with what it came to since the day it was picked, or
// what it is to beat. Where nothing can be said there is no figure, and one line says why.

import { LANG } from '../kit/lang'
import { useEffect, useState } from 'preact/hooks'
import { dryPrompt, MAX_ITEMS, replaceLabel, replaceOffer, reportLines, sentence, type Outcome } from '../analysis/focus'
import { pyFixed } from '../analysis/ideal'
import type { Session } from '../contracts'
import { to } from '../social/routes'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { look, type Look, markDry, onFocus, remove, replace } from '../store/focus'
import './focus.css'
import { useStore } from './store'

/** The list on this session, as it stands; null: none can be kept here. */
export function useFocus(s: Session): Look | null | undefined {
  const late = useStore((x) => x.late), rev = useStore((x) => x.sectorsRev), pb = useStore((x) => x.pb) // pb: the recording has just been kept
  const [is, set] = useState<Look | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    const read = (): void => void look(s).then((l) => live && set(l), (e) => console.warn('[focus]', e))
    read()
    const off = onFocus(read)
    return () => { live = false; off() }
  }, [s, late, rev, pb, s.laps])
  return is
}
/** What an edit answers, where it was refused. */
export const told = (p: Promise<string>): void => void p.then((why) => why && toast(why, { bad: true }), (e) => { console.error(e); toast("That wasn't kept. Try again.", { bad: true }) })

const f2 = (v: number): string => pyFixed(v, 2)
function Tile({ s, o, kept }: { s: Session; o: Outcome; kept: boolean }) {
  const moved = o.kind === 'improved' || o.kind === 'slower', was = `${f2(o.item.median)} s`, day = o.item.date && new Date(`${o.item.date}T12:00`).toLocaleDateString(LANG, { day: 'numeric', month: 'short' })
  return (
    <li class={`fo-tile ${o.kind}`} title={sentence(o, kept)}>
      <b>{o.label.replace(' (old numbering)', '')}</b>
      <span class="fo-big">{moved ? `${o.kind === 'improved' ? '▲ −' : '▼ +'}${f2(Math.abs(o.delta!))} s` : o.kind === 'unchanged' ? 'No change' : o.kind === 'set_here' ? was : 'No verdict'}</span>
      <span class="fo-sub">{o.kind === 'set_here' ? o.item.best === undefined ? 'your usual' : `your usual, best ${f2(o.item.best)} s` : o.delta !== null ? `${f2(o.item.median)} → ${f2(o.now!.median)} s` : day ? `since ${day}` : ''}{o.delta !== null && day ? ` since ${o.then ? o.then.replace(/^your | session$/g, '') : day}` : ''}</span>
      <button type="button" aria-label={`Take ${o.label} off your focus corners`} onClick={() => told(remove(s, o.item))}><Icon name="x" size={16} /></button>
    </li>
  )
}
export function Focus({ session: s, of, top, told: said }: { session: Session; of: Look | null | undefined; top: readonly number[]; /** The corners the page says more of already (Worked.tsx): where they begin. */ told?: ReadonlySet<number> }) {
  if (!of) return null
  const r = of.report, v = r.outcomes.filter((o) => !said?.has(o.item.enter)), silent = v.filter((o) => o.kind === 'no_verdict'), dry = dryPrompt(r), offer = replaceOffer(r, top)
  const why = !silent.length ? [] : silent.length === v.length ? reportLines(r, 'Session record, under the laps, writes one.') : silent.map((o) => sentence(o))
  if (!v.length && (r.refusal || said?.size)) return null
  return (
    <section class="focus" aria-label="Focus corners">
      <h3>Focus corners{v.length ? <a href={to.card(s.track.name ?? '')}>Next session</a> : <span> Pick up to {MAX_ITEMS} to work on</span>}</h3>
      {v.length ? <ul>{v.map((o) => <Tile key={o.item.enter} s={s} o={o} kept={r.kept} />)}</ul> : null}
      {why.map((t) => <p key={t}>{t}</p>)}
      {dry || offer ? (
        <div class="fo-acts">
          {dry ? <><span>{dry[0]}</span><button type="button" onClick={() => void markDry(r.unrecorded.map(([id]) => id)).catch((e) => { console.error(e); toast("That wasn't kept. Try again.", { bad: true }) })}>{dry[1]}</button></> : null}
          {offer ? <button type="button" onClick={() => told(replace(s, offer))}>{replaceLabel(offer, r.day)}</button> : null}
        </div>
      ) : null}
    </section>
  )
}
