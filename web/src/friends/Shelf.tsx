// Every lap friends sent (WEB-229), by track: who has one there, and the way to the track's board. The Library's third tab, and a page of its own.
import { useEffect, useState } from 'preact/hooks'
import { useLive } from '../community/use'
import { to } from '../social/routes'
import { Avatar } from '../kit/Avatar'
import { Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { toast } from '../kit/toast'
import { First } from '../social/First'
import { lineOf } from '../social/ui'
import { chooseLapFile } from '../social/openFile'
import type { LapPost } from '../social/contracts'
import { FriendIn } from './Choices'
import { myLatest } from './choose'
import { LETTERS, bestOfEach, friendLaps } from './letters'
import './board.css'

/** Nobody's yet: how a friend's lap gets here. */
function None() {
  const [own, set] = useState<string | null | undefined>()   // my lap to send; null: there is none
  useEffect(() => { myLatest().then((x) => set(x?.key ?? null), () => set(null)) }, [])
  const send = (e: MouseEvent) => { const from = e.currentTarget as HTMLElement; void import('./SendFriend').then((m) => m.sendKey(from, own!)).catch((x) => toast(lineOf(x), { bad: true })) }
  return own === undefined ? <Skeleton h={320} radius="var(--r-l)" /> : <First title="Race your friends here" line={own ? 'Send your lap as a file. They send theirs back the same way.' : 'Add a video, send a lap of it as a file. They send theirs back the same way.'}
    way={own ? { label: 'Send my lap', go: send } : undefined} also={{ label: "Open a friend's file", go: chooseLapFile }} />
}
export default function Shelf(props: { page?: boolean }) {
  const got = useLive(() => friendLaps(), [], [LETTERS]), all = got.data
  useEffect(() => { if (props.page) document.title = "Friends' laps — Pacer" }, [])
  const by = new Map<string, LapPost[]>()
  for (const p of all ?? []) by.set(p.track.id, [...(by.get(p.track.id) ?? []), p])
  return (
    <div class="fb">
      {props.page ? <header class="fb-top"><h1 class="k-title" tabIndex={-1}>Friends' laps</h1>{all?.length ? <button type="button" class="k-btn" onClick={chooseLapFile}><Icon name="folder-open" size={20} />Open files</button> : null}</header> : null}
      {got.error ? <p class="k-meta">{got.error}</p> : !all ? <Skeleton h={180} /> : !all.length ? <None /> : <>
        <div class="fb-tracks">{[...by].map(([id, laps]) => { const each = bestOfEach(laps), first = each[0]!; return (
          <section key={id}>
            <a class="fb-art" data-theme="dark" href={to.friends(id)} aria-label={`The board at ${first.track.name}`}><TrackArt line={first.trace} foot={0.25} /><span><b>{first.track.name}</b><span class="fb-faces">{each.slice(0, 5).map((p) => <Avatar key={p.author.id} user={p.author} size={28} />)}</span></span></a>
            <ul>{laps.slice(0, 5).map((p) => <li key={p.id}><a href={to.compare(p.id)}><Avatar user={p.author} size={36} /><span class="fb-who"><b>{p.author.name}</b><small>From a file{p.media ? ', with video' : ''}</small></span><LapTime s={p.lapTimeS} /><Icon name="square-split-horizontal" size={20} label="Compare" /></a></li>)}</ul>
          </section>) })}</div>
        <FriendIn line="Open several files at once: one track's laps make a board." />
      </>}
    </div>
  )
}
