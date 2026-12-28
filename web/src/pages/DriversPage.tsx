// The drivers somebody looks after, on one page (SRV-97.9): who is how quick where they drive, how far each came, who waits for an answer; from there to each, two of them beside each other, or a word to all.
// A list one makes once, and nobody else sees or is told of. What stands on it is what its owner may see anyway: laps by their rule, questions out of the reader's own conversations.
import { useEffect, useState } from 'preact/hooks'
import { DRIVERS, keepDriver, myDrivers, myPeople } from '../community/api/drivers'
import { beside } from '../community/api/beside'
import { asMe } from '../community/asMe'
import { useLive } from '../community/use'
import { MINE_MAX, type MyDriver } from '../community/types'
import { withWhom } from '../drivers/does'
import { wantsAgain, wantsNone } from '../drivers/looks'
import { openOf } from '../drivers/open'
import { toldAt } from '../drivers/told'
import { STILL } from '../drivers/still'
import { behindSaid, placesOf, rowsAt, type Row } from '../drivers/words'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { Chip, Empty, Skeleton } from '../kit/controls'
import { LapTime } from '../kit/marks'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { heldIn } from '../social/came'
import { lined } from '../social/cameLines'
import { CameSaid } from '../social/CameSaid'
import '../social/came.css'
import { chartOf } from '../social/strive'
import { dayOf } from '../social/dayOf'
import { to } from '../social/routes'
import { Heading, lineOf } from '../social/ui'
import '../messages/people.css'
import '../drivers/drivers.css'
import type { PageProps } from './index'

const oops = (e: unknown): void => void toast(lineOf(e), { bad: true })
/** Back to where the way stood; opened by a link there is nothing of Pacer's before it. */
const leave = (): void => { if ((window as { navigation?: { currentEntry?: { index: number } } }).navigation?.currentEntry?.index ?? (history.state as { at?: number } | null)?.at) history.back(); else location.replace('#/me') }
/** Who is on it: chosen among everybody, taken off by the same press. */
async function choose(): Promise<void> {
  // Asked for now: whoever signs in by this very press may have a list already.
  const [{ People }, all] = await Promise.all([import('../messages/People'), myPeople()]), known = all.length ? all : withWhom(await beside().catch(() => [])), had = all.map((u) => u.handle)
  let picked = had
  // What is ticked counts, however the sheet is shut: a coach chose four, pressed the cross, and all four were gone.
  function Who({ close }: { close: () => void }) {
    const [now, pick] = useState(had)
    return <div class="dv-pick"><p class="k-meta dv-only">Only you see this list. Nobody is told.</p><People picked={now} onPick={(all) => { picked = all; pick(all) }} max={MINE_MAX} near={known} />
      <div class="dv-foot"><button type="button" class="k-btn primary wide" onClick={close}>{now.length ? `Done, ${now.length} chosen` : 'Done'}</button></div></div>
  }
  await openSheet({ title: 'My drivers', tall: 0.86 }, (close) => <Who close={close} />)
  // One that is refused does not take the others with it.
  const not: string[] = []
  for (const h of new Set([...had, ...picked])) if (had.includes(h) !== picked.includes(h)) await keepDriver(h, picked.includes(h)).catch((e) => void not.push(`@${h}: ${lineOf(e)}`))
  if (not.length) toast(not.join(' '), { bad: true, ms: 8000 })
}
export default function DriversPage({ q }: PageProps) {
  const list = useLive(myDrivers, [], [...DRIVERS, 'activity']), waits = useLive(openOf, [], ['threads', 'messages', 'reviews', 'review-asks', 'duels', ...STILL]), all = list.data
  const [at, go] = useState<string | null>(() => new URLSearchParams(q).get('at')), [two, pick] = useState<string[] | null>(null)
  const edit = (from: HTMLElement) => void asMe(from, () => choose().catch(oops))
  const places = placesOf(all ?? []), place = places.find((p) => p.key === at) ?? places.find((p) => p.key.split(' ')[0] === at?.split(' ')[0]) ?? places[0], rows = rowsAt(all ?? [], place?.key ?? ''), first = rows[0]?.way ?? null, name = (d: MyDriver) => d.user.name
  // Nothing is said of who came how far before the lines of those laps are read: what is level in Compare is level here.
  const held = rows.flatMap(({ way }) => (way ? [...heldIn(way, 1), ...(first && way !== first ? [[first.top.best, way.top.best] as const] : [])] : [])), of = held.map(([a, b]) => `${a.id} ${b.id}`).join(), [read, done] = useState<string | null>(null)
  useEffect(() => { let on = true; void lined(held).then(() => { if (on) done(of) }); return () => { on = false } }, [of])
  const here = (all ?? []).flatMap((d) => (d.told ?? []).flatMap((t) => (`${t.track} ${t.vehicleClass}` === place?.key ? `${t.id} ${t.since}` : []))), told = useLive(() => toldAt(all ?? [], place?.key ?? ''), [here.join()])
  const saidTo = (id: string) => told.data?.get(id) ?? [], any = (d: MyDriver) => !!d.told?.some((t) => `${t.track} ${t.vehicleClass}` === place?.key)
  const write = async () => (await import('../drivers/Write')).writeTo(all!.map((d) => d.user), new Map(all!.flatMap((d) => { const t = saidTo(d.user.id)[0]; return t ? [[d.user.id, `C${t.n}, told ${dayOf({ createdAt: t.at }).on}: ${t.says}`] as const] : [] })))
  /** The two that are ticked, the quicker one first. */
  const tick = (id: string) => { const now = two!.includes(id) ? two!.filter((x) => x !== id) : [...two!, id], [a, b] = rows.flatMap((r) => (r.way && now.includes(r.d.user.id) ? r.way.top.best.id : [])); if (!a || !b) return pick(now); pick(null); location.hash = to.compare(a, b) }
  const line = ({ d, way }: Row) => {
    const open = waits.data?.all.filter((w) => w.of === d.user.id) ?? []
    return (
      <li key={d.user.id} class="dv">
        {two ? <button type="button" class="dv-who" aria-pressed={!!way && two.includes(d.user.id)} disabled={!way} onClick={() => tick(d.user.id)}><Face d={d} /><span class="pp-tick" aria-hidden="true">{way && two.includes(d.user.id) ? <Icon name="check" size={16} /> : null}</span></button>
          : <a class="dv-who" href={to.user(d.user.handle)}><Face d={d} />{way ? <LapTime s={way.top.best.lapTimeS} size="m" /> : null}</a>}
        {!way ? <p class="k-meta">{d.bests.length ? 'No lap you can see here' : 'No lap you can see yet'}</p> : <>
          {two ? null : <a class="dv-way" href={`${to.user(d.user.handle)}?progress`} onClick={() => { chartOf.key = place!.key }}><span aria-busy={read === null}>{read === null ? <Skeleton h={40} /> : <CameSaid way={way} />}</span><Icon name="caret-right" size={16} /></a>}
          {two ? null : any(d) ? <a class="dv-told" href={`${to.user(d.user.handle)}?progress`} onClick={() => { chartOf.key = place!.key }}>{saidTo(d.user.id).length ? <span>{saidTo(d.user.id).map((t) => <span key={t.id}><b>C{t.n}</b>, told {dayOf({ createdAt: t.at }).on}: <span class={t.moved ? 'gain' : undefined}>{t.says}</span></span>)}</span> : <Skeleton h={20} />}<Icon name="caret-right" size={16} /></a> : d.reviewed ? null : <p class="dv-told">No review from you yet</p>}
          {first && way !== first && !two && read !== null ? <a class="dv-gap" href={to.compare(first.top.best.id, way.top.best.id)}><Icon name="square-split-horizontal" size={18} />{behindSaid(way, first, name(rows[0]!.d))}<Icon name="caret-right" size={16} /></a> : null}</>}
        {two ? null : open.map((w) => <a key={w.href} class="dv-waits" href={w.href}><b>{w.says}</b> “{w.text}”<Icon name="caret-right" size={16} /></a>)}
      </li>
    )
  }
  return (
    <div class="k-page dvs">
      <header class="k-top"><Heading title="My drivers" class="k-title" />{all?.length ? <button type="button" class="k-btn" onClick={(e) => edit(e.currentTarget)}>Add or take off</button> : null}</header>
      {list.error ? <Empty title={list.error} icon="warning-circle" action={{ label: 'Try again', onClick: list.retry }} /> : !all ? <div aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={96} radius={18} />)}</div>
        : !all.length ? <><Empty title="The drivers you look after, on one page" line="Who is how quick, who got quicker, and who waits for your answer. Only you see the list, and nobody is told." icon="users" action={{ label: 'Choose your drivers', onClick: (e) => edit(e.currentTarget as HTMLElement) }} /><p class="dv-none"><button type="button" class="k-btn small" onClick={() => void wantsNone().then(() => { leave(); toast('Gone. A driver’s page has it behind the dots.', { action: { label: 'Undo', run: () => void wantsAgain() } }) }, oops)}>Not for me</button></p></> : <>
          <p class="k-meta dv-only">Only you see this list.</p>
          {places.length > 1 ? <div class="k-chips" role="group" aria-label="Where">{places.map((p) => <Chip key={p.key} on={p === place} onClick={() => { go(p.key); pick(null) }}>{p.name}{places.some((x) => x !== p && x.name === p.name) ? ` · ${p.vehicleClass}` : ''}</Chip>)}</div> : null}
          {place ? <h2 class="k-head">{place.name} · {place.vehicleClass}</h2> : null}
          {two ? <p class="k-body" role="status">{two.length ? 'And the second one' : 'Choose two'}</p> : null}
          <ul class="dv-all">{rows.map(line)}</ul>
          <p class="k-meta">A day is the one a lap was shared on. Track and tyres change from day to day, too.</p>
          {waits.error || waits.data?.missed === 'part' ? <p class="k-meta" role="status">Who waits for you could not all be read. <button type="button" class="k-btn small" onClick={waits.retry}>Try again</button></p> : waits.data?.missed ? <p class="k-meta">Questions in your oldest conversations are not looked for.</p> : null}
          <div class="dv-acts">
            <button type="button" class="k-btn primary" onClick={(e) => void asMe(e.currentTarget, () => write().catch(oops))}><Icon name="paper-plane-tilt" size={20} />{all.length > 1 ? `Write to all ${all.length}` : `Write to ${name(all[0]!)}`}</button>
            {rows.filter((r) => r.way).length > 1 ? <button type="button" class="k-btn" aria-pressed={!!two} onClick={() => pick(two ? null : [])}><Icon name="square-split-horizontal" size={20} />{two ? 'Not now' : 'Compare two of them'}</button> : null}
          </div>
        </>}
    </div>
  )
}
const Face = ({ d }: { d: MyDriver }) => <><Avatar user={d.user} size={44} /><b>{d.user.name}</b></>
