// SRV-100: a note of one's own for the next session, from the first page of a recording: which corner, and what to do there. Both who had something in mind looked for a place to write it in the
// marks and in Coaching, and found it last. It goes onto the card that Home shows at the track (store/card.ts).
import { useEffect, useRef, useState } from 'preact/hooks'
import type { Session } from '../contracts'
import { Chip } from '../kit/controls'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { to } from '../social/routes'
import { FULL, WORDS } from '../store/card'
import { noted, noteNext, Written } from './keepNext'
import './noteNext.css'

function Note({ s, close }: { s: Session; close: () => void }) {
  const all = s.corners?.list ?? [], [n, set] = useState(all[0]?.n ?? 0), [words, write] = useState(''), [busy, hold] = useState(false), [had, know] = useState<Awaited<ReturnType<typeof noted>>>(new Map()), [other, tell] = useState('')
  // A note there is already stands in the field, and is changed there: an empty one wrote over it without a word. One for the drive that is over is only shown: new words went into the middle of it (SRV-97.25).
  const now = (m: typeof had, k: number): string => { const x = m.get(k); return x && !x.old ? x.words : '' }
  useEffect(() => { void noted(s).then((m) => { know(m); write((w) => w || now(m, at.current)) }).catch((e) => console.warn('[note]', e)) }, [])
  const at = useRef(n)
  at.current = n   // chosen while it was being read, another corner's note came into its field
  // What there was here, once it has stood in the field or under it since this corner was chosen: not what was only read, behind words that stood there already (SRV-97.39).
  const seen = useRef(''), is = had.get(n)
  if (is && (words === is.words || (is.old && !words))) seen.current = is.words
  const go = (to: number): void => { tell(''); seen.current = ''; if (!words.trim() || words === now(had, n)) write(now(had, to)); set(to) }
  const keep = async (e: Event): Promise<void> => {
    e.preventDefault()
    if (!words.trim() || busy) return
    hold(true)
    try {
      const name = await noteNext(s, n, words.trim(), other || seen.current)
      close()
      toast('Kept. Home shows it for your next session', { ms: 8000, action: { label: 'See it', run: () => { document.querySelector<HTMLElement>('dialog.debrief .db-x')?.click(); location.hash = to.card(name) } } })
    } catch (x) {
      hold(false)
      if (x instanceof Written) return tell(x.words)
      if ((x as Error).message !== FULL) console.error(x)
      toast((x as Error).message === FULL ? `${FULL}.` : "That wasn't kept. Try again.", { bad: true })
    }
  }
  return (
    <form class="db-note" onSubmit={(e) => void keep(e)}>
      <div class="k-chips" role="group" aria-label="Which corner">{all.map((c) => <Chip key={c.n} on={c.n === n} label={`Corner ${c.n}`} onClick={() => go(c.n)}>C{c.n}</Chip>)}</div>
      <textarea aria-label={`What to do in corner ${n}`} placeholder={had.get(n)?.old ? `Last time: ${had.get(n)!.words}` : 'What to do there, such as: brake later'} maxLength={WORDS} rows={3} value={words} onInput={(e) => write(e.currentTarget.value)} />
      {other ? <p class="k-meta" role="alert">You wrote this for C{n} before: “{other}”. Press again to put the new words in its place.</p> : null}
      <button type="submit" class="k-btn primary big wide" disabled={!words.trim() || busy}>Keep it for next time</button>
    </form>
  )
}
export const openNote = (s: Session): void => void openSheet({ title: 'Note for next time', typed: true }, (close) => <Note s={s} close={close} />)
