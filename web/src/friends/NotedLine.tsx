// What came of the notes on the lap before: apart from bits.tsx, as the posts are read for it (WEB-348).
import { hundredths } from '../app/format'
import { to } from '../social/routes'
import { useAsync } from '../social/ui'
import type { FriendLap } from './letters'
import { notedBefore } from './noted'
import './bits.css'

/** The corners the reader noted on this driver's lap before, and what this lap did there. */
export function NotedLine({ theirs, f }: { theirs: readonly FriendLap[]; f: FriendLap }) {
  const d = useAsync(() => notedBefore(theirs, f), [f.lap.id, theirs.length], 'still').data
  if (!d) return null
  return (
    <div class="fw-noted" role="group" aria-label="What you noted last time"><a href={to.analysis(d.analysis)}>You noted</a>
      {d.not ? <span>{d.not}</span> : d.corners.map((c) => { const is = c.level ? 'level' : c.ms < 0 ? 'gain' : 'loss'; return (
        <a key={c.n} data-is={is} title={c.text || undefined} href={`${to.compare(d.old, f.lap.id)}?p=c${c.n}`}><b>C{c.n}</b>{c.level ? ' level' : ` ${hundredths(c.ms)} s ${c.ms < 0 ? 'quicker' : 'slower'}`}</a>) })}
    </div>
  )
}
