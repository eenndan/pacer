// #/staff (SRV-14): what was reported, what it is by now, and what is done about it; and how the server is (SRV-44). To everybody who is not staff there is no such page: the server says so.
import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { Health, Outcome, StaffPage, StaffReport } from '../../server/src/staff'
import { Avatar } from '../src/kit/Avatar'
import { Empty, Segmented, Skeleton } from '../src/kit/controls'
import { Icon } from '../src/kit/Icon'
import { LapTime } from '../src/kit/marks'
import { openSheet } from '../src/kit/Sheet'
import { ago, when } from '../src/kit/time'
import { toast } from '../src/kit/toast'
import type { PageProps } from '../src/pages/index'
import { NotHere } from '../src/social/NotHere'
import { to } from '../src/social/routes'
import { Failed, Heading, lineOf, plural, useAsync } from '../src/social/ui'
import './staff.css'
import { ask } from './wire'

const KIND = { driver: 'Driver', lap: 'Lap', comment: 'Comment', club: 'Club', challenge: 'Challenge' } as const
const DONE: Record<Outcome, string> = { nothing: 'Nothing wrong', hide: 'Hidden', ban: 'Account shut' }
const Tabs = ({ at }: { at: 'open' | 'settled' | 'health' }) => <Segmented look="tabs" label="What staff look after" value={at} options={[{ value: 'open', label: 'Open', href: '#/staff' }, { value: 'settled', label: 'Settled', href: '#/staff?settled' }, { value: 'health', label: 'Server', href: '#/staff?health' }]} />
const read = (cursor: string | null, settled: boolean) => ask<StaffPage>('more/staff/reports', [cursor, settled])
const since = (at: number): string => { const a = ago(at); return a === 'now' ? 'just now' : /^\d+ (min|h|d)$/.test(a) ? `${a} ago` : a }

export default function Staff({ q }: PageProps) {
  const settled = q === 'settled'
  if (q === 'health') return <Server />
  return <List key={String(settled)} settled={settled} />
}
function List({ settled }: { settled: boolean }) {
  const page = useAsync(() => read(null, settled), [], 'still'), [busy, set] = useState('')
  if (page.code === 'not-found') return <NotHere title="This page isn't here" label="Back to Home" href="#/" />
  const head = (
    <>
      <div class="k-top"><Heading title="Reports" /></div>
      <Tabs at={settled ? 'settled' : 'open'} />
    </>
  )
  if (page.error) return <div class="stf">{head}<Failed line={page.error} retry={page.retry} /></div>
  if (!page.data) return <div class="stf" aria-busy="true">{head}{[0, 1, 2].map((i) => <div key={i} class="stf-one"><Skeleton w={40} h={40} radius={20} /><div><Skeleton w="55%" h={16} /><Skeleton h={64} /></div></div>)}</div>
  const { items, next } = page.data
  const run = async (key: string, f: () => Promise<unknown>) => {
    if (busy) return
    set(key)
    try { await f() } catch (e) { toast(lineOf(e), { bad: true }) }
    set('')
  }
  const off = (key: string) => page.set((was) => ({ ...was, items: was.items.filter((x) => x.key !== key) }))
  /** Taken back, from the toast or the settled ones: it is open again, and the open ones are read anew. */
  const back = (r: StaffReport) => run(r.key, async () => {
    await ask('more/staff/undo', [r.key])
    if (settled) { off(r.key); toast('Undone. It is open again') } else page.set(await read(null, false))
  })
  const decide = (r: StaffReport, what: Outcome) => run(r.key, async () => {
    if (what === 'ban' && !(await sure(r))) return
    await ask('more/staff/decide', [r.key, what])
    off(r.key)
    toast(DONE[what], { ms: 8000, action: { label: 'Undo', run: () => void back(r) } })
  })
  const more = () => run('more', async () => { const p = await read(next, settled); page.set((was) => ({ next: p.next, items: [...was.items, ...p.items.filter((x) => !was.items.some((y) => y.kind === x.kind && y.aboutId === x.aboutId))] })) })
  return (
    <div class="stf">
      {head}
      {items.length ? <ul class="stf-list">{items.map((r) => <One key={r.key} r={r} busy={!!busy} decide={(what) => void decide(r, what)} back={() => void back(r)} />)}</ul> : <Empty icon="check" title={settled ? 'Nothing was settled yet' : 'No open reports'} />}
      {next ? <button type="button" class="k-btn stf-more" disabled={!!busy} onClick={() => void more()}>More</button> : null}
    </div>
  )
}

function One({ r, busy, decide, back }: { r: StaffReport; busy: boolean; decide: (what: Outcome) => void; back: () => void }) {
  const { now, who } = r, name = r.kind === 'club' || r.kind === 'challenge' ? r.about?.name ?? KIND[r.kind] : who?.name ?? 'Nobody', title = `${KIND[r.kind]} · ${name}`
  // Out of sight for others is out of sight for staff: only what can be opened is a link.
  const shown = !now.gone && !now.closed && !now.hidden && !now.shut, lap = r.kind === 'lap' ? r.aboutId : r.lap?.id
  const href = !shown ? null : r.kind === 'driver' ? who && to.user(now.who?.handle ?? who.handle) : r.kind === 'club' ? to.club(r.aboutId) : r.kind === 'challenge' ? to.challenge(r.aboutId) : lap ? to.lap(lap) : null
  const renamed = r.kind === 'driver' && now.who && who && (now.who.name !== who.name || now.who.handle !== who.handle || now.who.bio !== who.bio) ? `${now.who.name} · @${now.who.handle}${now.who.bio ? `\n${now.who.bio}` : ''}` : null
  const other = [now.name && now.name !== r.about?.name ? now.name : '', r.kind !== 'driver' && (now.text ?? '') !== (r.text ?? '') ? now.text || 'No words any more' : ''].filter(Boolean).join('\n')
  const is = now.gone ? 'Deleted since' : [now.shut ? 'Their account is shut' : '', now.hidden ? 'Hidden from others' : '', now.closed ? 'Only its driver sees it' : (renamed ?? other)].filter(Boolean).join('\n')
  const was = r.kind === 'driver' ? who?.bio : r.text
  return (
    <li class="stf-one" aria-label={title}>
      {who ? <div class="stf-av"><Avatar user={who} size={40} /></div> : null}
      <div class="stf-who"><b>{href ? <a href={href}>{name}</a> : name}</b>
        <p class="k-meta">{[KIND[r.kind], who ? `@${who.handle}` : ''].filter(Boolean).join(' · ')}</p>
        <p class="k-meta" title={when(r.at)}>{plural(r.times, 'report')} · {since(r.at)}{r.by ? ` · last by @${r.by}` : ''}</p></div>
      <div class="stf-why">{r.reasons.map((x) => <span key={x}>{x}</span>)}</div>
      <div><dl class="stf-was">
        {r.lap ? <div><dt>Lap</dt><dd>{r.lap.trackName} <LapTime s={r.lap.lapTimeS} /></dd></div> : null}
        <div><dt>{is ? 'When reported' : 'When reported, and now'}</dt><dd>{was || 'No words'}</dd></div>
        {is ? <div><dt>Now</dt><dd class="is">{is}</dd></div> : null}
        {r.outcome ? <div><dt>Decided</dt><dd title={when(r.doneAt!)}>{DONE[r.outcome]} · {since(r.doneAt!)}{r.doneBy ? ` · @${r.doneBy}` : ''}</dd></div> : null}
      </dl></div>
      <div class="stf-do" role="group" aria-label={`What is done about ${title}`}>
        {r.outcome ? <button type="button" class="k-btn small" disabled={busy} onClick={back}>Undo</button> : (
          <>
            <button type="button" class="k-btn small" disabled={busy} onClick={() => decide('nothing')}>Nothing wrong</button>
            {r.kind === 'driver' || now.gone ? null : <button type="button" class="k-btn small" disabled={busy} onClick={() => decide('hide')}>Hide</button>}
            {who ? <button type="button" class="k-btn small danger" disabled={busy} onClick={() => decide('ban')}>Shut the account…</button> : null}
          </>
        )}
      </div>
    </li>
  )
}

async function sure(r: StaffReport): Promise<boolean> {
  let yes = false
  await openSheet({ title: `Shut @${r.who!.handle}'s account?` }, (close) => (
    <div class="stf-sure"><p>They are signed out, and nothing of theirs is seen any more. Undo brings back all but their likes and whom they follow.</p>
      <button type="button" class="k-btn big wide danger" onClick={() => { yes = true; close() }}>Shut the account</button></div>
  ))
  return yes
}

const size = (b: number): string => (b >= 1e12 ? `${(b / 1e12).toFixed(2)} TB` : b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`)
const FILES: Record<string, string> = { 'video/mp4': 'Videos', 'image/jpeg': 'Pictures', 'application/json': 'Telemetry' }
const At = ({ ms }: { ms: number }) => <span title={when(ms)}>{since(ms)}</span>
/** How the server is (server/src/health.ts): first what needs looking at, then the figures. Read again by itself every half a minute. */
function Server() {
  const page = useAsync(() => ask<Health>('more/staff/health', []), [], 'still'), h = page.data
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) void ask<Health>('more/staff/health', []).then((x) => page.set(() => x), () => {}) }, 30_000); return () => clearInterval(t) }, [])
  if (page.code === 'not-found') return <NotHere title="This page isn't here" label="Back to Home" href="#/" />
  const head = <><div class="k-top"><Heading title="Server" /></div><Tabs at="health" /></>
  if (page.error) return <div class="stf">{head}<Failed line={page.error} retry={page.retry} /></div>
  if (!h) return <div class="stf" aria-busy="true">{head}<Skeleton h={64} /><Skeleton h={180} /></div>
  const { films, storage, sweep, cron } = h, all = storage?.files.reduce((n, f) => n + f.bytes, 0) ?? 0
  return (
    <div class="stf">
      {head}
      {h.says.some((s) => s.bad) ? null : <p class="stf-well"><Icon name="check" fill size={24} />All is well</p>}
      {h.says.length ? <ul class="stf-says" aria-label="What needs looking at">{h.says.map((s) => <li key={s.line} class={s.bad ? 'bad' : ''}>{s.bad ? <span class="stf-dot" aria-label="Look at this" /> : null}<span>{s.line}{s.since ? <> · {since(s.since)}</> : null}</span></li>)}</ul> : null}
      <Facts title="Errors, 24 hours" none="None" rows={h.errors.map((e) => [e.what, `${e.kind} · ${since(e.last)}`, String(e.n)])} />
      <Facts title="Slower than a second, 24 hours" none="None" rows={h.slow.map((e) => [e.what, `slowest ${(e.worst / 1000).toFixed(1)} s · ${since(e.last)}`, String(e.n)])} />
      <Facts title="Storage" rows={[
        ['Database', `of ${size(h.database.most)} at most`, size(h.database.bytes)],
        ...(storage?.files.map((f): Row => [FILES[f.type] ?? 'Sound', plural(f.n, 'file'), size(f.bytes)]) ?? []),
        ...(storage ? [['All files', `${plural(storage.drivers, 'driver')}, ${plural(storage.laps, 'lap')} · counted ${since(storage.at)}`, size(all)] as Row] : []),
      ]} />
      <Facts title="Videos on their way" rows={[['Being made or sent', films.oldest ? `the oldest since ${when(films.oldest)}` : 'by the pages of who shares them', String(films.making)], ['To be deleted', 'by the next clean-up', String(films.going)],
        ['Told to go, unwatched', films.small || films.cover ? [films.small ? `small after ${films.small} days` : '', films.cover ? `cover alone after ${films.cover} days` : ''].filter(Boolean).join(', ') : 'not set: every video is kept', String(films.told)]]} />
      <Facts title="Upkeep" rows={[
        ['Clean-up', cron ? <>took {cron.ms} ms</> : 'every quarter of an hour', cron ? <At ms={cron.at} /> : 'never'],
        ['Backup', h.restored ? `put back ${since(h.restored.at)}, as it was ${when(h.restored.of)}` : '', h.backup ? <At ms={h.backup} /> : 'never'],
        ['Look for lost files', sweep ? `${plural(sweep.looked, 'file')} looked at, ${sweep.lost} missing, ${sweep.stray} without a lap deleted, ${sweep.young} kept for a month` : 'once a day', sweep?.at ? <At ms={sweep.at} /> : sweep ? 'under way' : 'never'],
      ]} />
    </div>
  )
}
type Row = [name: string, more: ComponentChildren, value: ComponentChildren]
const Facts = (p: { title: string; rows: Row[]; none?: string }) => (
  <section class="stf-facts"><h2>{p.title}</h2>{p.rows.length ? <dl>{p.rows.map(([name, more, value]) => <div key={name}><dt>{name}<span>{more}</span></dt><dd class="tnum">{value}</dd></div>)}</dl> : <p class="k-meta">{p.none}</p>}</section>
)
