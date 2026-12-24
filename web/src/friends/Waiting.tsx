// A friend's lap that waits for the reader, on Home (WEB-288): it was only in Me, More, Friends' laps once the page had been reloaded. The newest one, and
// how many more there are.
import { useStore } from '../app/store'
import { useLive } from '../community/use'
import { fits, fromPost, myBestBeside } from '../compare/storeLaps'
import { lapLevel } from '../compare/level'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { DeltaPill, LapTime } from '../kit/marks'
import { ago, when } from '../kit/time'
import { toast } from '../kit/toast'
import { TrackArt } from '../kit/TrackArt'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { addVideoFor } from './awaited'
import { hrefOf, waiting, type Waits } from './back'
import { bySeconds } from './bits'
import { FRIENDS, noteSeen } from './letters'
import './waiting.css'

export const sayOf = ({ kind, f, before }: Waits, own: boolean): string => { const n = f.lap.author.name; return kind === 'answer' ? `${n} answered your lap` : kind === 'back' ? `${n} is back: ${bySeconds(f.lap, before!.lap)}` : own ? `${n} sent you a lap` : `${n} is waiting for your lap` }
export default function Waiting() {
  const open = useStore((s) => s.session)
  const d = useLive(async () => { const all = await waiting(), w = all[0]; if (!w) return null; const own = await myBestBeside(fromPost(w.f.lap)).catch(() => null); return { all, w, own: own && fits(fromPost(w.f.lap), own) === null ? own : null } }, [open], [...FRIENDS, 'analyses']).data
  if (!d) return null
  const { all, w, own } = d, { lap, author } = { lap: w.f.lap, author: w.f.lap.author }, against = w.kind === 'back' ? w.before!.lap : own?.post
  return (
    <section class="wt" aria-label="From a friend">
      <a class="wt-go" href={hrefOf(w)}>
        <span class="wt-art" data-theme="dark"><TrackArt line={lap.trace} foot={0} /><Avatar user={author} size={44} /></span>
        <span class="wt-what"><b>{sayOf(w, false)}</b>
          <span class="wt-lap"><LapTime s={lap.lapTimeS} />{against && w.kind !== 'back' ? <DeltaPill s={lap.lapTimeS - against.lapTimeS} level={lapLevel(lap, against)} size="s" title="To your best" /> : null}</span>
          <span class="k-meta">{lap.track.name} · <time title={when(w.f.at)}>{ago(w.f.at)}</time></span></span>
      </a>
      <div class="wt-do">
        {own || w.kind !== 'waits' ? <a class="k-btn primary" href={w.kind === 'waits' ? to.compare(lap.id, own!.key) : hrefOf(w)}><Icon name="square-split-horizontal" size={20} />{w.kind === 'waits' ? 'Compare' : 'See it'}</a>
          : <button type="button" class="k-btn primary" onClick={() => addVideoFor(lap.id, author.name)}><Icon name="video-camera" size={20} />Add my video</button>}
        {all.length > 1 ? <a class="k-btn" href={to.friends()}>{all.length - 1} more</a> : null}
      </div>
      <button type="button" class="k-icon-btn wt-x" aria-label="Put aside" title="Put aside" onClick={() => void noteSeen(lap.id).catch((e) => toast(lineOf(e), { bad: true }))}><Icon name="x" size={18} /></button>
    </section>
  )
}
