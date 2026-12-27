// Beside Home on a wide window (WEB-213): me, one lap to beat this week, my rivals, the records.
import { isLevel, lapLevel } from '../compare/level'
import { lapTime } from '../app/format'
import { people, type Suggested } from '../community/cards/home'
import { lapsOf } from '../community/reader'
import { compareHref } from '../compare/href'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { toast } from '../kit/toast'
import { TrackArt } from '../kit/TrackArt'
import { useState } from 'preact/hooks'
import { api } from './api'
import { TrackPic } from '../boards/TrackPic'
import { Pitch } from './Pitch'
import { byFile, invented } from '../friends/names'
import { signIn } from './Card'
import { Pic } from './Tile'
import type { Gaps } from '../boards/rows'
import type { LapPost, User } from './contracts'
import { beside, follow } from './kept'
import { to } from './routes'
import { Later, failed, useAsync } from './ui'

const choices = () => import('../friends/Choices')
interface Target { post: LapPost; why: string; /** Of one it is level with there is nothing to beat. */ level?: boolean }
interface All { me: User | null; target: Target | null; rivals: Gaps[]; people: Suggested[]; records: LapPost[] }
async function load(): Promise<All> {
  const [me, near, rivals, ppl, records, ex] = await Promise.all([api.me(), api.learnFrom().catch(() => null), api.rivals().catch(() => []), people(4), api.records(), api.explore()])
  let target: Target | null = null
  const t = near?.laps[0]
  if (t) target = { post: t.post, level: isLevel(t.byS, lapLevel(t.post, near.mine)), why: isLevel(t.byS, lapLevel(t.post, near.mine)) ? `Level with your best, ${t.byS.toFixed(3)} s apart` : `${t.byS.toFixed(3)} s quicker than your best` }
  else {
    const theirs = ex.records.find((x) => x.lap.author.id !== me?.id), lap = theirs && (await lapsOf([theirs.lap.id])).get(theirs.lap.id)
    if (lap) target = { post: lap, why: `${lap.vehicleClass} record at ${lap.track.name}` }
  }
  const home = me?.homeTrackId, rec = home ? [...records].sort((a, b) => Number(b.track.id === home) - Number(a.track.id === home)) : records
  return { me, target, rivals, people: ppl, records: rec.slice(0, 5) }
}

function Follows(props: Suggested) {
  const { user } = props, [on, set] = useState(false)
  return (
    <li><a href={to.user(user.handle)}><Avatar user={user} size={36} /><span class="fd-name"><b>{user.name}</b><span class="k-meta">{props.why}</span></span></a>
      <button type="button" class={`fd-follow ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`Follow ${user.name}`} onClick={() => { set(!on); follow(user.handle, !on, () => set(false)).catch((e) => { set(on); toast(failed(e), { bad: true, ...signIn(e) }) }) }}>{on ? 'Following' : 'Follow'}</button></li>
  )
}

export default function Aside(props: { turn: number }) {
  const r = useAsync(async () => { const a = await load(); beside.set('aside', a); return a }, [props.turn]), d = r.data ?? (beside.get('aside') as All | undefined)
  if (!d) return <aside class="fd-aside" aria-busy="true" />
  const { me, target } = d
  return (
    <aside class="fd-aside" aria-label="For you">
      <Pitch />
      <a class="fd-me" href="#/me">{me ? <><Avatar user={me} size={44} /><span class="fd-name"><b>{me.name}</b><span class="k-meta">@{me.handle}</span></span></>
        : <><span class="fd-me-new"><Icon name="user-circle" size={28} /></span><span class="fd-name"><b>Make your profile</b><span class="k-meta">A name is enough</span></span></>}<Icon name="caret-right" size={16} /></a>
      <Later quiet load={choices} with={{ lone: true, few: 2, head: () => <h2 class="k-head">Your last lap</h2> }} />
      {target ? (
        <section aria-labelledby="fd-beat">
          <h2 id="fd-beat" class="k-head">{target.level ? 'Nearest to you' : 'Beat this week'}</h2>
          <a class="fd-beat" href={to.lap(target.post.id)} data-theme="dark"><Pic post={target.post} ratio="4:5" run /><span class="fd-beat-line"><TrackArt line={target.post.trace} bare run width={3} /></span>
            <span class="fd-foot"><span class="fd-side-who"><Avatar user={target.post.author} size={22} /><span>{target.post.author.name}{invented(target.post) ? ' · Sample' : ''}</span></span><LapTime s={target.post.lapTimeS} size="l" /></span></a>
          <div class="fd-beat-do"><span class="k-meta">{target.why}</span><a class="k-btn small" href={compareHref(target.post.id)}><Icon name="square-split-horizontal" two size={18} />Compare</a></div>
        </section>
      ) : null}
      {d.rivals.length ? (
        <section aria-labelledby="fd-riv"><div class="fd-row-head"><h2 id="fd-riv" class="k-head">Your rivals</h2><a href="#/me?goals">See all</a></div>
          <ul>{d.rivals.slice(0, 4).map((v) => {
            const t = v.tracks[0], by = t ? t.b.lapTimeS - t.a.lapTimeS : null
            return <li key={v.b.user.id}><a href={me ? to.versus(me.handle, v.b.user.handle) : to.user(v.b.user.handle)}><Avatar user={v.b.user} size={36} /><span class="fd-name"><b>{v.b.user.name}</b><span class="k-meta">{by === null ? 'No track in common yet' : isLevel(by, lapLevel(t!.a, t!.b)) ? `Level at ${t!.track.name}` : `${Math.abs(by).toFixed(3)} s ${by < 0 ? 'ahead' : 'behind'} at ${t!.track.name}`}{byFile(v.b.user) ? '' : ' · Sample'}</span></span></a></li>
          })}</ul></section>
      ) : d.people.length ? <section aria-labelledby="fd-riv"><div class="fd-row-head"><h2 id="fd-riv" class="k-head">Rivals to follow <span class="k-chip tag">Sample</span></h2><a href={to.search('')}>See all</a></div><ul>{d.people.map((p) => <Follows key={p.user.id} {...p} />)}</ul></section> : null}
      {d.records.length ? (
        <section aria-labelledby="fd-rec"><div class="fd-row-head"><h2 id="fd-rec" class="k-head">Records</h2><a href="#/records">See all</a></div>
          <ul>{d.records.map((p) => <li key={p.track.id}><a href={to.lap(p.id)}><span class="fd-rec-art"><TrackPic track={p.track} lap={p} line={p.trace} ratio="1:1" /></span><span class="fd-name"><b>{p.track.name}</b><span class="k-meta">{p.author.name} · {p.vehicleClass}{invented(p) ? ' · Sample' : ''}</span></span><span class="fd-rec-time tnum">{lapTime(p.lapTimeS)}</span></a></li>)}</ul></section>
      ) : null}
    </aside>
  )
}
