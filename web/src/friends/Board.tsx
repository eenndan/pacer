// The board of a track among friends (WEB-229): the order, the gaps, and whose each corner is. Any row is one press from the studio.
import { hundredths } from '../app/format'
import { lapLevel } from '../compare/level'
import { useEffect } from 'preact/hooks'
import { useLive } from '../community/use'
import { nameOf } from '../compare/names'
import { MAX_LAPS } from '../compare/types'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { Empty, Skeleton } from '../kit/controls'
import { Apart, LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { chooseLapFile } from '../social/openFile'
import { to } from '../social/routes'
import { toast } from '../kit/toast'
import { lineOf, useAsync } from '../social/ui'
import { sentOn } from './faces'
import { FriendIn } from './Choices'
import { kingsAt, rowsAt } from './group'
import { Doubtful, bySeconds, dayOf } from './bits'
import { NotedLine } from './NotedLine'
import { FRIENDS, joinedBy, lapBefore, sayWho, sentLaps, visits, type FriendLap } from './letters'
import './board.css'

export default function Board(props: { trackId: string }) {
  const got = useLive(() => rowsAt(props.trackId), [props.trackId], FRIENDS), all = got.data, sent = useLive(() => sentLaps(props.trackId), [props.trackId], FRIENDS).data ?? [], first = all?.[0], own = all?.find((x) => x.post.mine)
  const kings = useAsync(async () => (all ? kingsAt(all) : null), [all?.map((x) => x.key).join(' ')], 'still').data
  useEffect(() => { if (first) document.title = `${first.post.track.name}, friends — Pacer` }, [first?.key])
  if (got.error) return <p class="k-meta">{got.error}</p>
  if (!all) return <Skeleton h={320} />
  if (!first) return <Empty title="No friends here yet" line="A lap a friend sends as a file lands here." icon="users" action={{ label: 'Open a file', onClick: chooseLapFile }} />
  const name = all.find((x) => !x.local)?.post.track.name ?? first.post.track.name, held = (i: number) => kings?.filter((k) => k.by.length === 1 && k.by[0] === i).length ?? 0
  // Against mine where I have one, else against the first.
  const versus = (key: string) => { const other = key === own?.key ? all.find((x) => x !== own) : own ?? (key === first.key ? all[1] : first); return other ? to.compare(...(key === own?.key ? [other.key, key] : [key, other.key])) : to.compare(key) }
  const theirs = (id: string) => sent.filter((f) => f.lap.author.id === id), people = [...new Map([...sent].sort((a, b) => b.at - a.at).map((f) => [f.lap.author.id, f])).keys()]
  return (
    <div class="fb">
      <header class="fb-head" data-theme="dark"><span class="fb-line"><TrackArt line={first.post.trace} run foot={0} /></span>
        <div><a class="fb-back" href={to.friends()}><Icon name="arrow-left" size={16} />Friends' laps</a><h1 class="k-title" tabIndex={-1}>{name}</h1>
          <p class="fb-first"><Avatar user={first.post.author} size={32} /><b>{nameOf(first.post)}</b><LapTime s={first.post.lapTimeS} size="l" /></p>
          <div class="fb-do">{all.length > 1 ? <a class="k-btn primary" href={to.compare(...all.slice(0, MAX_LAPS).map((x) => x.key))}><Icon name="square-split-horizontal" size={20} />{all.length > MAX_LAPS ? `Compare the first ${MAX_LAPS}` : 'Compare all'}</a> : null}<button type="button" class="k-btn" onClick={chooseLapFile}><Icon name="plus" size={20} />Add files</button></div></div></header>
      <ol class="fb-rows">{all.map((x, i) => (
        <li key={x.key} class={x.post.mine ? 'mine' : ''}><a href={versus(x.key)} aria-label={`${i + 1}. ${nameOf(x.post)}: compare`}>
          <span class="fb-n tnum">{i + 1}</span><Avatar user={x.post.author} size={44} />
          <span class="fb-who"><b>{nameOf(x.post)}</b><small>{x.local ? x.post.caption : x.post.vehicleClass}{x.post.source ? `, ${theirs(x.post.author.id).length > 1 ? `best of ${theirs(x.post.author.id).length}` : 'from a file'}` : ''}</small></span>
          {held(i) ? <span class="fb-crown" title={`Quickest through ${held(i)}`}><Icon name="crown" size={18} fill />{held(i)}</span> : null}
          <span class="fb-fig"><LapTime s={x.post.lapTimeS} />{i ? <Apart s={x.post.lapTimeS - first.post.lapTimeS} level={lapLevel(x.post, first.post)} size="s" /> : null}</span></a></li>
      ))}</ol>
      {people.length ? <section class="fb-sent"><h2 class="k-head">Who sent what</h2>{people.map((id) => <Person key={id} laps={theirs(id)} />)}</section> : null}
      {all.length > 1 ? <section><h2 class="k-head">Corner kings</h2>{!kings ? <Skeleton h={96} /> : <ul class="fb-kings">{kings.map((k) => (
        <li key={k.n}><a href={`${to.compare(...(k.by.length > 1 ? k.by.slice(0, MAX_LAPS) : [k.by[0]!, k.by[0] ? 0 : 1]).map((i) => all[i]!.key))}?p=c${k.n}`}><b>C{k.n}</b><span class="fb-faces">{k.by.slice(0, 3).map((i) => <Avatar key={i} user={all[i]!.post.author} size={36} />)}</span>
          <span>{k.by.length > 1 ? 'Level' : nameOf(all[k.by[0]!]!.post)}</span><small class="tnum">{k.by.length > 1 ? `${k.by.length} drivers` : `by ${hundredths(k.ms)} s`}</small></a></li>))}</ul>}</section> : null}
      <FriendIn of={own?.key} />
    </div>
  )
}
/** One friend's laps here, the newest first, each against the one before it; and what became of what I noted (WEB-288). */
function Person({ laps }: { laps: FriendLap[] }) {
  const last = visits(laps).at(-1) ?? laps.at(-1)!, { author } = last.lap, joined = useLive(() => joinedBy(author.id), [author.id], ['friend-same']).data ?? []
  return (
    <article class="fb-person" aria-label={author.name}>
      <header><Avatar user={author} size={36} /><b>{author.name}</b>{joined.length ? <button type="button" class="k-btn small" title="Somebody else sent some of these" onClick={() => void Promise.all(joined.map((raw) => sayWho(raw, null))).catch((e) => toast(lineOf(e), { bad: true }))}>Not one person</button> : null}</header>
      {last.doubt ? <Doubtful of={last} /> : null}
      {laps.length > 1 ? <NotedLine theirs={laps} f={last} /> : null}
      <ol>{[...laps].reverse().map((f) => { const was = lapBefore(laps, f.lap.id); return (
        <li key={f.lap.id}><a href={was ? to.compare(was.lap.id, f.lap.id) : to.compare(f.lap.id)}>
          <span class="fb-who"><b>{f.letter?.drivenOn ? `Driven ${dayOf(f.letter.drivenOn)}` : `Sent ${sentOn(f.lap.createdAt)}`}</b>{f.letter?.note ? <small>{f.letter.note}</small> : null}</span>
          <LapTime s={f.lap.lapTimeS} /><span class="fb-was tnum">{was ? bySeconds(f.lap, was.lap) : f.letter ? 'First' : ''}</span></a></li>) })}</ol>
    </article>
  )
}
