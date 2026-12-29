// SRV-100: all that was put in at once, on the first page of the one that opened: six files went in, one run came out, and the others were a heap of file names under it, which stopped four of four. Each by its
// time of day, with its laps and its best; and who drove which is asked here, for one camera goes to and fro between friends.
import { useRef, useState } from 'preact/hooks'
import { exporting } from '../exporting'
import { focusBack } from '../kit/back'
import { LANG } from '../kit/lang'
import { toast } from '../kit/toast'
import { tokenOf } from '../social/mine'
import { keepDayNow, openOther } from './boot'
import { lapTime } from './format'
import { mark, type Row } from './keepOthers'
import { notMe } from './notMe'
import { store, useStore } from './store'
import './putIn.css'

const FEW = 6
const clock = (ms: number, day: boolean): string => new Date(ms).toLocaleString(LANG, { ...(day ? { day: 'numeric', month: 'short' } : {}), hour: '2-digit', minute: '2-digit' })
export default function PutIn({ close = (then) => then?.() }: { close?: (then?: () => void) => void }) {
  const b = useStore((s) => s.beside), film = useStore((s) => !!s.files[0]?.handle), [whole, unfold] = useState(false), says = useRef<HTMLParagraphElement>(null), s = store.get().session
  if (!b || b.rows.length < 2 || !s) return null
  const { rows, keeping } = b, wait = rows.filter((r) => r.wait).length, more = rows.filter((r) => !r.kept && !r.wait && !r.no), done = !more.length && !wait, his = rows.filter((r) => r.his && !r.driver), days = new Set(rows.flatMap((r) => (r.at ? [new Date(r.at).toDateString()] : []))).size > 1, asks = his.length > 0
  const keep = (e: SubmitEvent): void => {
    e.preventDefault()
    if (exporting()) return void toast('Export in progress: keep them when it is done.', { bad: true })
    void keepDayNow().then((no) => { if (no) toast(no, { bad: true }); focusBack(says.current, e.target as Element) })
  }
  // Of many those about the open one: what its page says is not to lie three screens down.
  const some = !whole && rows.length > FEW + 2, from = Math.max(0, Math.min(rows.findIndex((r) => r.k < 0) - FEW + 1, rows.length - FEW))
  const row = (r: Row) => {
    const on = r.his, at = r.at ? clock(r.at, days) : r.name, what = [r.no ?? (r.wait ? 'Reading…' : `${r.laps} ${r.laps === 1 ? 'lap' : 'laps'}`), r.part ? 'a part is missing' : '', r.driver, r.at && rows.some((x) => x !== r && x.at && clock(x.at, days) === at) ? r.name : ''].filter(Boolean).join(' · ')
    return (
      <li key={r.k} class={r.k < 0 ? 'on' : undefined}>
        <button type="button" class="pi-run" disabled={r.k < 0 || r.wait} aria-label={`${r.k < 0 ? 'Open now' : 'Open'}: ${at}, ${what}${r.bestS ? `, best lap ${lapTime(r.bestS)}` : ''} (${r.name})`} onClick={() => close(() => openOther(r.k))}>
          <b>{at}</b><span>{r.bestS ? <strong>{lapTime(r.bestS)}</strong> : null}<small>{what}{r.k < 0 ? ' · open now' : ''}</small></span>
        </button>
        {r.no || r.wait || r.driver ? null : <button type="button" class="pi-his" aria-pressed={on} aria-label={`Not me: ${at}`} onClick={() => mark(r.k)}>Not me</button>}
      </li>
    )
  }
  return (
    <form class="pi" aria-label="What you put in" onSubmit={keep}>
      <h3>{rows.length} recordings</h3>
      <ul>{(some ? rows.slice(from, from + FEW) : rows).map(row)}</ul>
      {some ? <button type="button" onClick={() => unfold(true)}>All {rows.length}</button> : null}
      {asks ? <label class="pi-who">Who drove {his.length > 1 ? 'those' : 'it'}?<input name="who" maxLength={40} autocomplete="off" placeholder="Their name" defaultValue={notMe.who} onInput={(e) => { notMe.who = e.currentTarget.value }} /></label> : null}
      <p class="k-meta" role="status" tabIndex={-1} ref={says}>{keeping ? 'Keeping them…' : wait ? `Reading ${wait} more. Leave this page open.` : done && !asks ? `${rows.some((r) => r.no) ? 'The rest is' : 'All are'} in your library${film ? '' : ': the laps, not the films'}.` : asks ? 'What they drove counts for none of your bests.' : 'Did somebody else drive some of them? Press “Not me” there.'}</p>
      {!wait && !keeping && (more.length || asks) ? <button type="submit" class="pi-keep">{more.length ? `Keep ${rows.length > 2 ? `all ${rows.filter((r) => !r.no).length}` : 'both'} in the library` : 'Keep that'}</button> : null}
      {done && !asks ? <a href={`#/myday/${tokenOf(s)}`} onClick={() => close()}>What the day brought</a> : null}
    </form>
  )
}
