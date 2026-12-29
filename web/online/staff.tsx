// #/staff (SRV-14): what was reported, what it is by now, and what is done about it; and how the server is (SRV-44). To everybody who is not staff there is no such page: the server says so.
import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { Did, Health, LogPage, Objection, Outcome, StaffPage, StaffReport } from '../../server/src/staff'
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
import './signin.css'
import './staff.css'
import { ask } from './wire'

const KIND = { driver: 'Driver', lap: 'Lap', comment: 'Comment', club: 'Club', challenge: 'Challenge', message: 'Message', story: 'Story', analysis: 'Comparison', 'analysis-comment': 'Comment under a comparison', 'duel-word': 'Said in a duel', 'day-word': 'Said in a day', review: 'Review', 'club-post': 'Club news', 'club-answer': 'Answer in a club', notice: 'Problem' } as const
const DONE: Record<Outcome, string> = { nothing: 'Nothing wrong', hide: 'Hidden', ban: 'Account shut', done: 'Something was done' }
const DID: Record<Did, string> = { nothing: 'found nothing wrong', hide: 'hid', ban: 'shut the account', done: 'did something about it', show: 'put back', unban: 'opened the account again', undo: 'took a decision back', stays: 'left the account shut' }
const Tabs = ({ at }: { at: 'open' | 'settled' | 'log' | 'health' }) => <Segmented look="tabs" label="What staff look after" value={at} options={[{ value: 'open', label: 'Open', href: '#/staff' }, { value: 'settled', label: 'Settled', href: '#/staff?settled' }, { value: 'log', label: 'Log', href: '#/staff?log' }, { value: 'health', label: 'Server', href: '#/staff?health' }]} />
const read = (cursor: string | null, settled: boolean) => ask<StaffPage>('more/staff/reports', [cursor, settled])
const since = (at: number): string => { const a = ago(at); return a === 'now' ? 'just now' : /^\d+ (min|h|d)$/.test(a) ? `${a} ago` : a }

export default function Staff({ q }: PageProps) {
  const settled = q === 'settled'
  if (q === 'health') return <Server />
  if (q === 'log') return <Log />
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
    // Who wrote from outside gets an answer: it may say why nothing is wrong.
    const why = what === 'nothing' && !r.said.length ? '' : await sure(r, what)
    if (why === null) return
    await ask('more/staff/decide', [r.key, what, why || undefined])
    off(r.key)
    toast(DONE[what], { ms: 8000, action: { label: 'Undo', run: () => void back(r) } })
  })
  const more = () => run('more', async () => { const p = await read(next, settled); page.set((was) => ({ next: p.next, items: [...was.items, ...p.items.filter((x) => !was.items.some((y) => y.kind === x.kind && y.aboutId === x.aboutId))] })) })
  return (
    <div class="stf">
      {head}
      {settled ? null : <Objections />}
      {items.length ? <ul class="stf-list">{items.map((r) => <One key={r.key} r={r} busy={!!busy} decide={(what) => void decide(r, what)} back={() => void back(r)} />)}</ul> : <Empty icon="check" title={settled ? 'Nothing was settled yet' : 'No open reports'} />}
      {next ? <button type="button" class="k-btn stf-more" disabled={!!busy} onClick={() => void more()}>More</button> : null}
    </div>
  )
}

function One({ r, busy, decide, back }: { r: StaffReport; busy: boolean; decide: (what: Outcome) => void; back: () => void }) {
  const { now, who } = r, name = r.kind === 'club' || r.kind === 'challenge' ? r.about?.name ?? KIND[r.kind] : who?.name ?? (r.kind === 'notice' ? 'In their own words' : 'Nobody'), title = `${KIND[r.kind]} · ${name}`
  // Out of sight for others is out of sight for staff: only what can be opened is a link.
  const shown = !now.gone && !now.closed && !now.hidden && !now.shut, lap = r.kind === 'lap' ? r.aboutId : r.lap?.id
  const href = !shown ? null : r.kind === 'driver' ? who && to.user(now.who?.handle ?? who.handle) : r.kind === 'club' ? to.club(r.aboutId) : r.kind === 'challenge' ? to.challenge(r.aboutId) : r.kind === 'analysis' ? to.analysis(r.aboutId) : r.kind === 'story' && who ? to.stories(who.handle) : lap ? to.lap(lap) : null
  const renamed = r.kind === 'driver' && now.who && who && (now.who.name !== who.name || now.who.handle !== who.handle || now.who.bio !== who.bio) ? `${now.who.name} · @${now.who.handle}${now.who.bio ? `\n${now.who.bio}` : ''}` : null
  const other = [now.name && now.name !== r.about?.name ? now.name : '', r.kind !== 'driver' && r.kind !== 'notice' && (now.text ?? '') !== (r.text ?? '') ? now.text || 'No words any more' : ''].filter(Boolean).join('\n')
  const is = now.gone ? 'Deleted since' : [now.shut ? 'Their account is shut' : '', now.hidden ? 'Hidden from others' : '', now.closed ? 'Only its driver sees it' : (renamed ?? other)].filter(Boolean).join('\n')
  const was = r.kind === 'driver' ? who?.bio : r.text
  return (
    <li class="stf-one" aria-label={title}>
      {who ? <div class="stf-av"><Avatar user={who} size={40} /></div> : null}
      <div class="stf-who"><b>{href ? <a href={href}>{name}</a> : name}</b>
        <p class="k-meta">{[KIND[r.kind], who ? `@${who.handle}` : ''].filter(Boolean).join(' · ')}</p>
        <p class="k-meta" title={when(r.at)}>{plural(r.times, 'report')}{r.guests ? `, ${r.guests === r.times ? 'all' : r.guests} without an account` : ''} · {since(r.at)}{r.by ? ` · last by @${r.by}` : ''}</p></div>
      <div class="stf-why">{r.reasons.map((x) => <span key={x}>{x}</span>)}</div>
      <div><dl class="stf-was">
        {[...r.said.slice(0, 10), ...(r.unread ? [null] : []), ...r.said.slice(10)].map((x) => x === null ? <div key="more"><dt>{r.unread} more between these</dt><dd><button type="button" class="k-btn small" onClick={() => void readAll(r)}>Read all {r.said.length + r.unread!}</button></dd></div> : <div key={x.ref}><dt>{x.name ? `Somebody who gives the name “${x.name}”` : 'Somebody'} writes · {x.ref}{x.mail ? <> · {x.mail}, not checked</> : null}</dt><dd>{x.words}</dd></div>)}
        {r.lap ? <div><dt>Lap</dt><dd>{r.lap.trackName} <LapTime s={r.lap.lapTimeS} /></dd></div> : null}
        <div><dt>{r.kind === 'notice' ? 'Where' : is ? 'When reported' : 'When reported, and now'}</dt><dd>{was || 'No words'}</dd></div>
        {is ? <div><dt>Now</dt><dd class="is">{is}</dd></div> : null}
        {r.before ? <div><dt>Before</dt><dd title={when(r.before.at)}>{DONE[r.before.outcome] ?? 'Settled'} · {since(r.before.at)}</dd></div> : null}
        {r.outcome ? <div><dt>Decided</dt><dd title={when(r.doneAt!)}>{DONE[r.outcome]} · {since(r.doneAt!)}{r.doneBy ? ` · @${r.doneBy}` : ''}{r.why ? `\n“${r.why}”` : ''}</dd></div> : null}
      </dl></div>
      <div class="stf-do" role="group" aria-label={`What is done about ${title}`}>
        {r.outcome ? <button type="button" class="k-btn small" disabled={busy} onClick={back}>Undo</button> : (
          <>
            <button type="button" class="k-btn small" disabled={busy} onClick={() => decide('nothing')}>Nothing wrong</button>
            {r.kind === 'notice' ? <><button type="button" class="k-btn small" disabled={busy} onClick={() => void hideAt(r.text ?? '')}>Hide by its link…</button><button type="button" class="k-btn small" disabled={busy} onClick={() => decide('done')}>Something was done…</button></> : null}
            {r.kind === 'driver' || r.kind === 'notice' || now.gone ? null : <button type="button" class="k-btn small" disabled={busy} onClick={() => decide('hide')}>Hide…</button>}
            {who ? <button type="button" class="k-btn small danger" disabled={busy} onClick={() => decide('ban')}>Shut the account…</button> : null}
          </>
        )}
      </div>
    </li>
  )
}

/** All that was written of one thing, the first said first: who writes often buries nobody else's. */
const readAll = (r: StaffReport): Promise<void> => openSheet({ title: `What was written, ${r.said.length + (r.unread ?? 0)}`, tall: 0.9 }, () => <Said of={r.key} />)
function Said({ of }: { of: string }) {
  const read = (at: string | null) => ask<{ items: StaffReport['said']; next: string | null }>('more/staff/said', [of, at]), page = useAsync(() => read(null), []), [busy, set] = useState(false)
  if (page.error) return <Failed line={page.error} retry={page.retry} />
  if (!page.data) return <Skeleton h={120} />
  const { items, next } = page.data, more = async () => { set(true); try { const p = await read(next); page.set((was) => ({ next: p.next, items: [...was.items, ...p.items] })) } catch (e) { toast(lineOf(e), { bad: true }) } set(false) }
  return <><dl class="stf-was">{items.map((x) => <div key={x.ref}><dt>{x.name ? `Somebody who gives the name “${x.name}”` : 'Somebody'} writes · {x.ref}{x.mail ? ` · ${x.mail}, not checked` : ''}</dt><dd>{x.words}</dd></div>)}</dl>{next ? <button type="button" class="k-btn" disabled={busy} onClick={() => void more()}>More</button> : null}</>
}
/** For what was told in words: what a link names is taken out of sight. The report itself is settled by itself. */
const hideAt = (link: string): Promise<void> => openSheet({ title: 'Hide what a link names' }, (close) => <ByLink link={/#\/\S+/.exec(link) ? link : ''} close={close} />)
function ByLink(p: { link: string; close: () => void }) {
  const [link, put] = useState(p.link), [why, write] = useState(''), [busy, set] = useState(false), [error, say] = useState<string | null>(null)
  const go = async (e: Event) => { e.preventDefault(); set(true); say(null); try { const { kind, id } = await ask<{ kind: string; id: string }>('more/staff/hideAt', [link, why.trim() || undefined]); toast(`${(KIND as Record<string, string>)[kind] ?? 'It'} hidden`, { ms: 8000, action: { label: 'Undo', run: () => void ask('more/staff/hide', [kind, id, false]).then(() => toast('Undone'), (x: unknown) => toast(lineOf(x), { bad: true })) } }); p.close() } catch (x) { say(lineOf(x)) } set(false) }
  return (
    <form class="si stf-sure" onSubmit={(e) => void go(e)}><p>A lap, a comparison, a club or a challenge. Nobody but its author sees it then, and they are told. Open the link first: it is what somebody typed.</p>
      <label>Link<input required value={link} onInput={(e) => { put(e.currentTarget.value); say(null) }} /></label>
      <label>Why? They read this<textarea rows={3} maxLength={200} required value={why} onInput={(e) => write(e.currentTarget.value)} /></label>
      {error ? <p class="si-err" role="alert">{error}</p> : null}
      <button type="submit" class="k-btn big wide danger" disabled={busy || !link.trim() || !why.trim()}>Hide it</button></form>
  )
}
/** Before what is felt by whoever it is about: why, in words they are sent. Null: not done. */
async function sure(r: StaffReport, what: Outcome): Promise<string | null> {
  let why: string | null = null
  await openSheet({ title: what === 'ban' ? `Shut @${r.who!.handle}'s account?` : what === 'hide' ? `Hide the ${KIND[r.kind].toLowerCase()}?` : what === 'done' ? 'Was something done?' : 'Is nothing wrong?' }, (close) => <Why message={r.kind === 'message' && (what === 'ban' || what === 'hide')} line={what === 'ban' ? 'They are signed out, and nothing of theirs is seen any more. Undo brings back all but their likes and whom they follow.' : what === 'hide' ? 'Nobody but its author sees it then. Undo brings it back.' : what === 'done' ? 'Whoever wrote hears that you did something about it.' : 'Whoever wrote hears that it stays.'} hint={r.kind === 'message' ? undefined : r.reasons.join(', ')} must={what === 'ban' || what === 'hide'} act={what === 'ban' ? 'Shut the account' : what === 'hide' ? 'Hide it' : 'Send the answer'} danger={what === 'ban' || what === 'hide'} done={(w) => { why = w; close() }} />)
  return why
}
function Why(p: { line: string; hint?: string; act: string; danger?: boolean; /** Not to be left out: whoever it is about reads it. */ must?: boolean; /** Of a conversation: whoever wrote it knows who could read it. */ message?: boolean; done: (why: string) => void }) {
  const [text, write] = useState('')
  return (
    <form class="si stf-sure" onSubmit={(e) => { e.preventDefault(); p.done(text.trim()) }}><p>{p.line}</p>{p.message ? <p>Its author reads what you write. Name the rule, not what was reported or by whom.</p> : null}
      <label>Why? They and whoever reported it read this<textarea rows={3} maxLength={500} required={p.must} placeholder={p.hint} value={text} onInput={(e) => write(e.currentTarget.value)} /></label>
      <button type="submit" class={`k-btn big wide ${p.danger ? 'danger' : 'primary'}`} disabled={p.must && !text.trim()}>{p.act}</button></form>
  )
}
/** Those who are shut out and say that it is wrong. */
function Objections() {
  const got = useAsync(() => ask<Objection[]>('more/staff/objections'), [], 'still'), [busy, set] = useState(false)
  if (!got.data?.length) return got.error ? <Failed line={got.error} retry={got.retry} /> : null
  const answer = async (o: Objection, back: boolean) => {
    let why: string | null = null
    await openSheet({ title: back ? `Open @${o.who.handle}'s account again?` : `Leave @${o.who.handle}'s account shut?` }, (close) => <Why line="They get a mail that says so." must={!back} act={back ? 'Open it again' : 'Leave it shut'} done={(w) => { why = w; close() }} />)
    if (why === null || busy) return
    set(true)
    try { await ask('more/staff/answer', [o.id, back, why || undefined]); got.set((all) => all.filter((x) => x.id !== o.id)); toast(back ? 'Open again' : 'It stays shut') } catch (e) { toast(lineOf(e), { bad: true }) }
    set(false)
  }
  return (
    <section class="stf-obj" aria-label="Objections"><h2>They say it is wrong</h2><ul class="stf-list">{got.data.map((o) => (
      <li key={o.id} class="stf-one" aria-label={`Objection · ${o.who.name}`}><div class="stf-av"><Avatar user={o.who} size={40} /></div>
        <div class="stf-who"><b>{o.who.name}</b><p class="k-meta">@{o.who.handle} · {since(o.at)}</p></div>
        <div><dl class="stf-was"><div><dt>Shut {since(o.shutAt)}{o.shutBy ? ` by @${o.shutBy}` : ''}</dt><dd class="is">{o.why ?? 'No words'}</dd></div><div><dt>They write</dt><dd>{o.text}</dd></div></dl></div>
        <div class="stf-do" role="group" aria-label={`What is done about the objection of ${o.who.name}`}><button type="button" class="k-btn small" disabled={busy} onClick={() => void answer(o, true)}>Open again…</button><button type="button" class="k-btn small" disabled={busy} onClick={() => void answer(o, false)}>Leave it shut…</button></div></li>
    ))}</ul></section>
  )
}
/** All that staff did. */
function Log() {
  const page = useAsync(() => ask<LogPage>('more/staff/log', [null]), [], 'still'), [busy, set] = useState(false)
  if (page.code === 'not-found') return <NotHere title="This page isn't here" label="Back to Home" href="#/" />
  const head = <><div class="k-top"><Heading title="Log" /></div><Tabs at="log" /></>
  if (page.error) return <div class="stf">{head}<Failed line={page.error} retry={page.retry} /></div>
  if (!page.data) return <div class="stf" aria-busy="true">{head}<Skeleton h={180} /></div>
  const { items, next } = page.data, more = async () => { set(true); try { const p = await ask<LogPage>('more/staff/log', [next]); page.set((was) => ({ next: p.next, items: [...was.items, ...p.items] })) } catch (e) { toast(lineOf(e), { bad: true }) } set(false) }
  return (
    <div class="stf">{head}
      {items.length ? <section class="stf-facts" aria-label="What staff did"><dl>{items.map((x) => <div key={x.id}><dt>{x.by ? `@${x.by}` : 'Somebody who left'} {DID[x.did]}<span>{[(KIND as Record<string, string>)[x.kind] ?? x.kind, x.who ? `of @${x.who}` : '', x.why ? `“${x.why}”` : ''].filter(Boolean).join(' · ')}</span></dt><dd><span title={when(x.at)}>{since(x.at)}</span></dd></div>)}</dl></section> : <Empty icon="check" title="Staff did nothing yet" />}
      {next ? <button type="button" class="k-btn stf-more" disabled={busy} onClick={() => void more()}>More</button> : null}
    </div>
  )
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
