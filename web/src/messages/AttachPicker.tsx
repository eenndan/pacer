// What to put in a message (WEB-220): the laps of the two who talk, my own, those saved, those compared last. One lap, or two of one track: then
// it is a comparison, the slower one, or mine, being the one that learns.
import { useEffect, useState } from 'preact/hooks'
import { openSheet } from '../kit/Sheet'
import { Icon } from '../kit/Icon'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import { CompareCard } from '../community/CompareCard'
import { resolve } from '../community/attach'
import { lapsOf, visible, whoReads, withLaps } from '../community/reader'
import type { Attach, Attached, LapPost, User } from '../community/types'
import { api } from '../social/api'
import { matches } from '../social/maths'
import { compared } from './compared'
import { LapRow } from './LapRow'

type Tab = 'both' | 'mine' | 'saved' | 'last' | 'all'
const pairOf = (a: LapPost, b: LapPost, me: string): Attach => { const swap = b.author.id === me && a.author.id !== me ? true : a.author.id === me && b.author.id !== me ? false : a.lapTimeS < b.lapTimeS; const [p, q] = swap ? [b, a] : [a, b]; return { kind: 'compare', a: p.id, b: q.id } }

interface Offer { laps: LapPost[]; pairs: Attached[] }
async function offer(tab: Tab, me: User, people: readonly User[]): Promise<Offer> {
  if (tab === 'mine') return { laps: (await api.userLaps(me.handle)).items, pairs: [] }
  if (tab === 'saved') return { laps: (await api.saved()).items, pairs: [] }
  if (tab === 'last') return { laps: [], pairs: (await Promise.all((await compared()).map((c) => resolve(c)))).filter((x) => !x.gone) }
  if (tab === 'all') { const r = await withLaps(); if (import.meta.env.VITE_ONLINE) return { laps: [...(await lapsOf(r.posts.slice(0, 60).map((p) => p.id), r)).values()], pairs: [] }; return { laps: r.posts.filter((p) => visible(r, { by: p.author.id, laps: [p.id] })), pairs: [] } }
  const u = people[0]!, [v, theirs] = await Promise.all([api.versus(me.handle, u.handle).catch(() => null), api.userLaps(u.handle)])
  return { laps: theirs.items, pairs: await Promise.all((v?.tracks ?? []).slice(0, 4).map((t) => resolve({ kind: 'compare', a: t.a.id, b: t.b.id }))) }
}

function Picker(props: { people: readonly User[]; done: (a: Attach) => void }) {
  const one = props.people.length === 1 ? props.people[0]! : null
  const [me, setMe] = useState<User | null>(null), [tab, go] = useState<Tab>('mine'), [got, set] = useState<Offer | null>(null), [picked, pick] = useState<LapPost[]>([]), [q, find] = useState('')
  useEffect(() => { void whoReads().then((r) => setMe(r.me)) }, [])
  useEffect(() => {
    if (!me) return
    let on = true
    set(null)
    offer(tab, me, props.people).then((o) => { if (!on) return; if (tab === 'mine' && one && !o.laps.length) go('both'); else set(o) }, () => { if (on) set({ laps: [], pairs: [] }) })
    return () => { on = false }
  }, [tab, me])
  const [a, b] = picked, apart = !!a && !!b && a.track.id !== b.track.id
  const toggle = (p: LapPost) => pick((was) => (was.some((x) => x.id === p.id) ? was.filter((x) => x.id !== p.id) : [...was.slice(-1), p]))
  const use = () => { if (a && me) props.done(b && !apart ? pairOf(a, b, me.id) : { kind: 'lap', postId: a.id }) }
  // What one has driven oneself is what one sends (SRV-101): theirs stood there first.
  const tabs = [{ value: 'mine' as const, label: 'My laps' }, ...(one ? [{ value: 'both' as const, label: `With ${one.name.split(' ')[0]}` }] : []), { value: 'saved' as const, label: 'Saved' }, { value: 'last' as const, label: 'Compared' }, { value: 'all' as const, label: 'Find' }]
  const none = { both: 'No laps of theirs yet', mine: 'No laps of yours yet', saved: 'Nothing saved yet', last: 'Nothing compared yet', all: 'No lap like that' }[tab]
  const shown = tab !== 'all' ? got?.laps : got?.laps.filter((p) => q.split(/\s+/).every((w) => matches(`${p.author.name} ${p.author.handle} ${p.track.name} ${p.vehicleClass}`, w))).slice(0, 40)
  return (
    <div class="ap">
      <Segmented options={tabs} value={tab} onChange={go} label="Which laps" look="tabs" />
      {tab === 'all' ? <label class="pp-find"><Icon name="magnifying-glass" size={20} /><input type="search" placeholder="Driver, track or class" aria-label="Find a lap" value={q} onInput={(e) => find(e.currentTarget.value)} /></label> : null}
      <div class="ap-list">
        {got ? null : [0, 1, 2, 3].map((i) => <div key={i} class="pp-row lr"><Skeleton w={56} h={56} radius={12} /><Skeleton w="45%" h={16} /></div>)}
        {got?.pairs.length ? <div class="ap-pairs">{got.pairs.map((p) => p.gone || p.laps.length < 2 ? null : (
          <button key={`${p.laps[0]!.id} ${p.laps[1]!.id}`} type="button" class="ap-pair" aria-label={`Attach: ${p.title}`} onClick={() => props.done(p.ref)}><span inert><CompareCard of={p} /></span></button>
        ))}</div> : null}
        {shown?.map((p) => <LapRow key={p.id} post={p} who={p.author.id !== me?.id} n={picked.findIndex((x) => x.id === p.id) + 1} onClick={() => toggle(p)} />)}
        {got && !shown!.length && !got.pairs.length ? <Empty title={none} icon="path" action={tab === 'all' ? undefined : { label: 'Find a lap', onClick: () => go('all') }} /> : null}
      </div>
      {a ? <div class="ap-foot"><span class="k-meta">{apart ? "Two tracks can't be compared" : b ? 'Two laps, compared' : ''}</span><button type="button" class="k-btn primary" disabled={apart} onClick={use}>{b ? 'Attach both' : 'Attach lap'}</button></div> : null}
    </div>
  )
}

/** Null: closed without a choice. */
export function pickAttach(people: readonly User[]): Promise<Attach | null> {
  let got: Attach | null = null
  return openSheet({ title: 'Attach', tall: 0.86 }, (close) => <Picker people={people} done={(a) => { got = a; close() }} />).then(() => got)
}
