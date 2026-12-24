// Friends' laps on one's own page, at sight (WEB-288): each driver at each track once, the newest first, with what is new of them.
import { lapTime } from '../app/format'
import { useLive } from '../community/use'
import { Avatar } from '../kit/Avatar'
import { to } from '../social/routes'
import { hrefOf, waiting } from './back'
import { bySeconds } from './bits'
import { FRIENDS, lapBefore, sentLaps, visits, type FriendLap } from './letters'
import './waiting.css'

export default function Mine() {
  const d = useLive(async () => {
    const all = visits(await sentLaps()), last = new Map<string, FriendLap>()
    if (!all.length) return []
    for (const f of all) last.set(`${f.lap.author.id} ${f.lap.track.id}`, f)
    const open = new Map((await waiting()).map((w) => [w.f.lap.id, w]))
    return [...last.values()].sort((a, b) => b.at - a.at).map((f) => { const w = open.get(f.lap.id), before = lapBefore(all, f.lap.id); return { f, isNew: !!w, href: w ? hrefOf(w) : before ? to.compare(before.lap.id, f.lap.id) : to.compare(f.lap.id), line: before ? `${lapTime(f.lap.lapTimeS)}, ${bySeconds(f.lap, before.lap)}` : lapTime(f.lap.lapTimeS) } })
  }, [], [...FRIENDS, 'analyses']).data
  return d?.length ? (
    <section class="wf" aria-labelledby="wf-h"><div class="wf-head"><h2 class="k-head" id="wf-h">Friends' laps</h2><a href={to.friends()}>See all</a></div>
      <ul>{d.slice(0, 12).map(({ f, isNew, href, line }) => <li key={f.lap.id}><a href={href}><Avatar user={f.lap.author} size={44} ring={isNew ? 'new' : undefined} /><span><b>{f.lap.author.name}</b><small class="tnum">{line}</small><small>{f.lap.track.name}</small></span></a></li>)}</ul></section>
  ) : null
}
