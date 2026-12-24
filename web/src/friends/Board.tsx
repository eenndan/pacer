// The board of a track among friends (WEB-229): the order, the gaps, and whose each corner is. Any row is one press from the studio.
import { lapLevel } from '../compare/level'
import { useEffect } from 'preact/hooks'
import { useLive } from '../community/use'
import { nameOf } from '../compare/CompareStage'
import { MAX_LAPS } from '../compare/types'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { Empty, Skeleton } from '../kit/controls'
import { DeltaPill, LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { chooseLapFile } from '../social/openFile'
import { to } from '../social/routes'
import { useAsync } from '../social/ui'
import { FriendIn } from './Choices'
import { kingsAt, rowsAt } from './group'
import { LETTERS } from './letters'
import './board.css'

export default function Board(props: { trackId: string }) {
  const got = useLive(() => rowsAt(props.trackId), [props.trackId], [LETTERS]), all = got.data, first = all?.[0], own = all?.find((x) => x.post.mine)
  const kings = useAsync(async () => (all ? kingsAt(all) : null), [all?.map((x) => x.key).join(' ')], 'still').data
  useEffect(() => { if (first) document.title = `${first.post.track.name}, friends — Pacer` }, [first?.key])
  if (got.error) return <p class="k-meta">{got.error}</p>
  if (!all) return <Skeleton h={320} />
  if (!first) return <Empty title="No friends here yet" line="A lap a friend sends as a file lands here." icon="users" action={{ label: 'Open a file', onClick: chooseLapFile }} />
  const name = all.find((x) => !x.local)?.post.track.name ?? first.post.track.name, held = (i: number) => kings?.filter((k) => k.by.length === 1 && k.by[0] === i).length ?? 0
  // Against mine where I have one, else against the first.
  const versus = (key: string) => { const other = key === own?.key ? all.find((x) => x !== own) : own ?? (key === first.key ? all[1] : first); return other ? to.compare(...(key === own?.key ? [other.key, key] : [key, other.key])) : to.compare(key) }
  return (
    <div class="fb">
      <header class="fb-head" data-theme="dark"><span class="fb-line"><TrackArt line={first.post.trace} run foot={0} /></span>
        <div><a class="fb-back" href={to.friends()}><Icon name="caret-left" size={16} />Friends' laps</a><h1 class="k-title" tabIndex={-1}>{name}</h1>
          <p class="fb-first"><Avatar user={first.post.author} size={32} /><b>{nameOf(first.post)}</b><LapTime s={first.post.lapTimeS} size="l" /></p>
          <div class="fb-do">{all.length > 1 ? <a class="k-btn primary" href={to.compare(...all.slice(0, MAX_LAPS).map((x) => x.key))}><Icon name="square-split-horizontal" size={20} />{all.length > MAX_LAPS ? `Compare the first ${MAX_LAPS}` : 'Compare all'}</a> : null}<button type="button" class="k-btn" onClick={chooseLapFile}><Icon name="plus" size={20} />Add files</button></div></div></header>
      <ol class="fb-rows">{all.map((x, i) => (
        <li key={x.key} class={x.post.mine ? 'mine' : ''}><a href={versus(x.key)} aria-label={`${i + 1}. ${nameOf(x.post)}: compare`}>
          <span class="fb-n tnum">{i + 1}</span><Avatar user={x.post.author} size={44} />
          <span class="fb-who"><b>{nameOf(x.post)}</b><small>{x.local ? x.post.caption : x.post.vehicleClass}{x.post.source ? ', from a file' : ''}</small></span>
          {held(i) ? <span class="fb-crown" title={`Quickest through ${held(i)}`}><Icon name="crown" size={18} fill />{held(i)}</span> : null}
          <span class="fb-fig"><LapTime s={x.post.lapTimeS} />{i ? <DeltaPill s={x.post.lapTimeS - first.post.lapTimeS} level={lapLevel(x.post, first.post)} size="s" /> : null}</span></a></li>
      ))}</ol>
      {all.length > 1 ? <section><h2 class="k-head">Corner kings</h2>{!kings ? <Skeleton h={96} /> : <ul class="fb-kings">{kings.map((k) => (
        <li key={k.n}><a href={`${to.compare(...(k.by.length > 1 ? k.by.slice(0, MAX_LAPS) : [k.by[0]!, k.by[0] ? 0 : 1]).map((i) => all[i]!.key))}?p=c${k.n}`}><b>C{k.n}</b><span class="fb-faces">{k.by.slice(0, 3).map((i) => <Avatar key={i} user={all[i]!.post.author} size={36} />)}</span>
          <span>{k.by.length > 1 ? 'Level' : nameOf(all[k.by[0]!]!.post)}</span><small class="tnum">{k.by.length > 1 ? `${k.by.length} drivers` : `by ${(k.ms / 1000).toFixed(2)} s`}</small></a></li>))}</ul>}</section> : null}
      <FriendIn of={own?.key} />
    </div>
  )
}
