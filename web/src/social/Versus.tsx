// Two drivers head to head (WEB-112, redesigned by WEB-215): how many of the tracks they share each is quicker at, then track by track
// their best laps, the gap, in how many corners each is quicker, and the way into the comparison. The corners are the compared page's own
// (cornerWork.ts), so the two agree.

import { people as everybody, versusPage } from '../boards/few'
import { useEffect, useState } from 'preact/hooks'
import { CompareButton } from '../compare/href'
import { Avatar } from '../kit/Avatar'
import { Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { Apart, LapTime } from '../kit/marks'
import { Sheet, SheetRow } from '../kit/Sheet'
import { TrackArt } from '../kit/TrackArt'
import { api } from './api'
import { askCorners } from './askCorners'
import type { SharedTrack, User } from './contracts'
import { ToPicture, mayShow } from './OwnPost'
import { Rest, usePages } from './pages'
import { to } from './routes'
import { ahead, apart, levelMs } from './score'
import { Failed, plural, useAsync } from './ui'
import { whoSaid } from './quicker'
import './versus.css'

function Shared(props: { s: SharedTrack; a: User; b: User; me: string | null }) {
  const { track, vehicleClass, a, b } = props.s, d = apart(props.s), level = levelMs(props.s), won = ahead(d, level)
  const work = useAsync(async () => {
    const [ta, tb, t] = await Promise.all([api.telemetry(a.id), api.telemetry(b.id), api.track(track.id)])
    return (await askCorners({ a: ta, b: tb, outline: t.track.outline })).compared!
  }, [a.id, b.id], 'still')
  const rows = work.data?.rows ?? [], best = (sign: 1 | -1) => rows.filter((r) => sign * r.dMs <= -r.levelMs).sort((p, q) => sign * (p.dMs - q.dMs))[0], [x, y] = [best(1), best(-1)]
  // The page of a lap against one's own is that of the other's lap (WEB-98).
  const [page, other] = props.me === props.a.id ? [b, a] : [a, b]
  const side = (u: User, p: typeof a, first: boolean, k: string) => (
    <a class={`vs2-side ${k} ${first ? 'won' : ''}`} href={to.lap(p.id)}><span>{u.name}</span><LapTime s={p.lapTimeS} size="l" /><small>{vehicleClass ? '' : `${p.vehicleClass} · `}{p.conditions}</small></a>
  )
  return (
    <li>
      <a class="vs2-art" href={to.track(track.id, vehicleClass ? `class=${vehicleClass}` : '')} data-theme="dark"><TrackArt line={a.trace} /><b>{track.name}</b><span>{vehicleClass ?? 'Different classes'}</span></a>
      <div class="vs2-body">
        <div class="vs2-duel">{side(props.a, a, won < 0, 'a')}<Apart two s={d / 1000} />{side(props.b, b, won > 0, 'b')}</div>
        <p class="vs2-who"><b>{whoSaid(props.me === props.a.id ? 'you' : props.a.name, props.me === props.b.id ? 'you' : props.b.name, d / 1000, level / 1000)}.</b></p>
        <div class="vs2-in" aria-busy={!work.data && !work.error}>
          {work.error ? <p>{work.error}</p> : rows.length ? <>
            {!x && !y ? null : <div class="vs2-parts" role="img" aria-label={`${props.a.name} is quicker in ${rows.filter((r) => ahead(r.dMs, r.levelMs) < 0).length} of ${plural(rows.length, 'corner')}, ${props.b.name} in ${rows.filter((r) => ahead(r.dMs, r.levelMs) > 0).length}`}>{rows.map((r) => <i key={r.n} class={['a', '', 'b'][ahead(r.dMs, r.levelMs) + 1]}>{r.n}</i>)}</div>}
            <p>{[x ? `${props.a.name} gains most in C${x.n}, ${(Math.abs(x.dMs) / 1000).toFixed(2)} s` : '', y ? `${props.b.name} in C${y.n}, ${(Math.abs(y.dMs) / 1000).toFixed(2)} s` : ''].filter(Boolean).join('; ') || (Math.abs(work.data!.lapMs) < level ? 'The same in every corner, as far as GPS can tell' : work.data!.run ? `${work.data!.lapMs < 0 ? props.a.name : props.b.name} gains ${(work.data!.run.ms / 1000).toFixed(2)} s in ${work.data!.run.name}` : 'No one corner made it: a little everywhere')}.</p></>
            : work.data ? <p>No corner stands out on this track.</p> : <Skeleton h={28} />}
        </div>
        <div class="vs2-does"><CompareButton post={page} {...(props.me === other.author.id ? { own: other.id } : { vs: other.id })} look="button" label="Compare the two laps" />
          {props.me && [a, b].some((p) => p.author.id === props.me) && mayShow(a, props.me) && mayShow(b, props.me) ? <ToPicture post={a} vs={b} first="pair" /> : null}</div>
      </div>
    </li>
  )
}

export default function Versus(props: { a: string; b: string }) {
  const v = usePages(`versus ${props.a} ${props.b}`, async (cursor) => { const [p, me] = await Promise.all([versusPage(props.a, props.b, cursor), cursor ? null : api.me()]); return { ...p, me: me?.id ?? null } }, (t: SharedTrack) => `${t.a.id} ${t.b.id}`)
  const [people, setPeople] = useState<User[]>([]), [picking, pick] = useState<'a' | 'b' | null>(null)
  useEffect(() => { everybody('').then(setPeople, () => {}) }, [])
  const d = v.busy ? null : v.data, me = d?.me ?? null
  useEffect(() => { document.title = `${d ? `${d.a.user.name} and ${d.b.user.name}` : 'Head to head'} — Pacer` }, [d])
  const face = (k: 'a' | 'b') => {
    const u = d?.[k].user
    return <button type="button" class={`vs2-face ${k}`} aria-haspopup="dialog" aria-label={`${k === 'a' ? 'First' : 'Second'} driver: ${u?.name ?? props[k]}. Change`} onClick={() => pick(k)}>{u ? <Avatar user={u} size={88} /> : <Skeleton h={88} />}<b>{u?.name ?? `@${props[k]}`}<Icon name="caret-down" size={16} /></b></button>
  }
  return (
    <div class="vs2">
      <header>
        <h1 class="soc-sr" tabIndex={-1}>Head to head</h1>
        {face('a')}
        <p class="vs2-score" role="status" aria-label={d ? `${d.a.user.name} is quicker at ${d.won[0]}, ${d.b.user.name} at ${d.won[1]} of ${plural(d.total, 'track')}` : undefined}>{d?.total ? <><b>{d.won[0]}<i>–</i>{d.won[1]}</b><span>of {plural(d.total, 'track')}</span></> : <b>vs</b>}</p>
        {face('b')}
      </header>
      {v.error ? <Failed line={v.error} retry={v.code === 'not-found' || v.code === 'invalid' ? undefined : v.retry} /> : null}
      {d ? d.items.length ? <><ul>{d.items.map((s) => <Shared key={`${s.a.id} ${s.b.id}`} s={s} a={d.a.user} b={d.b.user} me={me} />)}</ul><Rest of={v} /></>
        : <p class="k-body vs2-none">No track in common yet.</p>
        : v.error ? null : <Skeleton h={240} radius="var(--r-l)" />}
      <Sheet open={picking !== null} title="Choose a driver" tall={0.7} onClose={() => pick(null)}>
        {people.filter((u) => u.handle !== (picking === 'a' ? props.b : props.a)).map((u) => <SheetRow key={u.id} icon={<Avatar user={u} size={32} />} title={u.name} line={`@${u.handle}`} on={u.handle === props[picking!]} onClick={() => { location.replace(picking === 'a' ? to.versus(u.handle, props.b) : to.versus(props.a, u.handle)); pick(null) }} />)}
      </Sheet>
    </div>
  )
}
