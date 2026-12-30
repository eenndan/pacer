// #/staff (SRV-14): what was reported, what it is by now, and what is done about it; and how the server is (SRV-44). To everybody who is not staff there is no such page: the server says so.
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Decision, Did, Health, LogPage, Objection, Outcome, StaffPage, StaffReport, Them } from '../../server/src/staff'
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
const DONE: Record<Outcome, string> = { nothing: 'Nothing wrong', hide: 'Hidden', ban: 'Account shut', done: 'Something was done' }, DECIDED: Record<Decision, string> = { ...DONE, tell: 'They are written to. It stays' }
const DID: Record<Did, string> = { nothing: 'found nothing wrong', hide: 'hid', ban: 'shut the account', done: 'did something about it', show: 'put back', unban: 'opened the account again', undo: 'took a decision back', stays: 'left the account shut', tell: 'wrote to whoever it is of' }
const Tabs = ({ at }: { at: 'open' | 'settled' | 'log' | 'health' }) => <Segmented look="tabs" label="What staff look after" value={at} options={[{ value: 'open', label: 'Open', href: '#/staff' }, { value: 'settled', label: 'Settled', href: '#/staff?settled' }, { value: 'log', label: 'Log', href: '#/staff?log' }, { value: 'health', label: 'Server', href: '#/staff?health' }]} />
const read = (cursor: string | null, settled: boolean) => ask<StaffPage>('more/staff/reports', [cursor, settled])
const since = (at: number): string => { const a = ago(at); return a === 'now' ? 'just now' : /^\d+ (min|h|d)$/.test(a) ? `${a} ago` : a }

export default function Staff({ q }: PageProps) {
  const settled = q === 'settled'
  if (q === 'health') return <Server />
  if (q === 'log') return <Log />
  return <List key={String(settled)} settled={settled} />
}
/** The open ones as they stood when something was opened from them: gone back to, the list had begun anew without what was decided, and "Nothing wrong" stood under somebody else (SRV-98). */
let stood: { page: StaffPage; did: Record<string, Decision>; at: number } | null = null
const STANDS = 20 * 6e4
function List({ settled }: { settled: boolean }) {
  const was = !settled && stood && Date.now() - stood.at < STANDS ? stood : null, page = useAsync(async () => was?.page ?? read(null, settled), [], 'still'), [busy, set] = useState(''), /** Decided since the page was opened: each stays in its place, for two of two pressed what had slid under their finger (SRV-98). */ [did, mark] = useState<Record<string, Decision>>(was?.did ?? {}), [grown, grow] = useState(false)
  useEffect(() => { if (!settled && page.data) stood = { page: page.data, did, at: stood && was && stood.page === page.data ? stood.at : Date.now() } }, [page.data, did])
  const anew = () => { stood = null; mark({}); grow(false); void run('anew', async () => { page.set(await read(null, false)); scrollTo(0, 0) }) }
  if (page.code === 'not-found') return <NotHere title="This page isn't here" label="Back to Home" href="#/" />
  const head = (
    <>
      <div class="k-top"><Heading title="Reports" /></div>
      <Tabs at={settled ? 'settled' : 'open'} />
    </>
  )
  if (page.error) return <div class="stf">{head}<Failed line={page.error} retry={page.retry} /></div>
  if (!page.data) return <div class="stf" aria-busy="true">{head}{[0, 1, 2].map((i) => <div key={i} class="stf-one"><Skeleton w={40} h={40} radius={20} /><div><Skeleton w="55%" h={16} /><Skeleton h={64} /></div></div>)}</div>
  const { items, next, open } = page.data, here = Object.keys(did).length, first = items.filter((r) => r.first), rest = items.filter((r) => !r.first)
  const run = async (key: string, f: () => Promise<unknown>) => {
    if (busy) return
    set(key)
    try { await f() } catch (e) { toast(lineOf(e), { bad: true }) }
    set('')
  }
  const off = (key: string) => page.set((was) => ({ ...was, items: was.items.filter((x) => x.key !== key) }))
  /** Taken back, from the toast, from its place or from the settled ones: it is open again. */
  const back = (r: StaffReport) => run(r.key, async () => {
    await ask('more/staff/undo', [r.key])
    if (settled) off(r.key); else mark(({ [r.key]: _, ...all }) => all)
    toast(r.outcome === 'ban' || did[r.key] === 'ban' ? 'The account is open again, and so is the report. A mail tells them' : 'Undone, with all that was done. It is open again', { ms: 6000 })
  })
  const decide = (r: StaffReport, what: Decision) => run(r.key, async () => {
    // Who wrote from outside gets an answer: it may say why nothing is wrong.
    const why = what === 'nothing' && !r.said.some((x) => x.ref) ? '' : await sure(r, what)
    if (why === null) return
    await ask('more/staff/decide', [r.key, what, why || undefined])
    mark((all) => ({ ...all, [r.key]: what }))
  })
  const more = () => run('more', async () => { const p = await read(next, settled); if (p.open && open && p.open.first > open.first) grow(true); page.set((was) => ({ ...was, next: p.next, items: [...was.items, ...p.items.filter((x) => !was.items.some((y) => y.kind === x.kind && y.aboutId === x.aboutId))] })) })
  const list = (some: StaffReport[]) => <ul class="stf-list">{some.map((r) => <One key={r.key} r={r} busy={!!busy} did={did[r.key]} decide={(what) => void decide(r, what)} by={() => void run(r.key, async () => { if (await byName(r)) mark((all) => ({ ...all, [r.key]: 'done' })) })} back={() => void back(r)} />)}</ul>
  return (
    <div class="stf">
      {head}
      {settled ? null : <Objections />}
      {grown || (here && !settled) ? <p class="stf-new" role={grown ? 'alert' : undefined}><span>{grown ? 'Something new stands first.' : `You decided ${here}. They stay here until you begin anew.`}</span><button type="button" class="k-btn small" disabled={!!busy} onClick={anew}>{grown ? 'Show it' : 'Begin anew'}</button></p> : null}
      {items.length ? settled ? list(items) : <>
        {first.length ? <section class="stf-part" aria-labelledby="stf-1"><h2 id="stf-1">Look at these first <span class="k-meta tnum">{open?.first ?? first.length}</span></h2><p class="k-meta">Somebody says that it is a threat, about a child or about a person who did not agree, or wrote it in their own words.</p>{list(first)}</section> : null}
        {rest.length ? <section class="stf-part" aria-labelledby="stf-2"><h2 id="stf-2">{first.length ? 'The others' : 'Open'} <span class="k-meta tnum">{open ? open.all - open.first : rest.length}</span></h2><p class="k-meta">Who waits the longest comes first.</p>{list(rest)}</section> : null}
      </> : <Empty icon="check" title={settled ? 'Nothing was settled yet' : 'No open reports'} />}
      {next ? <button type="button" class="k-btn stf-more" disabled={!!busy} onClick={() => void more()}>{open && !settled ? `${open.all - items.length} more` : 'More'}</button> : null}
      {settled ? null : <details class="stf-help"><summary>Somebody asks by mail for all their data, or to be deleted</summary><p>Send nothing to an address you do not know to be theirs, and do not say whether there is such an account. Answer that they sign in with the address they signed up with: in Settings, “Take everything out” gives them their laps, films and words, and “Close the account” deletes it. Who cannot sign in any more has to show in another way that it is them. What is not in that file (what others reported about them, what staff decided) has to be put together by hand. An answer is owed within a month, as a rule.</p></details>}
    </div>
  )
}

const FIRSTS = /^(Threatens|Shows someone|A child)/
/** "3 h", "9 days", "5 months": how old an account is. */
const aged = (at: number): string => { const d = Math.floor((Date.now() - at) / 864e5); return d < 1 ? `${Math.max(1, Math.floor((Date.now() - at) / 36e5))} h` : d < 61 ? plural(d, 'day') : `${Math.floor(d / 30.4)} months` }
/** What is known of somebody whose thing it is: facts, and no word of what they mean. */
const known = (t: Them): string => [`Here for ${aged(t.since)}`, t.open > 1 ? `${t.open} things of theirs are reported now` : '', [t.shut ? 'shut out before' : '', t.hidden ? `${t.hidden} hidden before` : '', t.told ? `written to ${t.told === 1 ? 'once' : `${t.told} times`} before` : '', t.nothing ? `${t.nothing} found to be nothing` : ''].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase()) || 'Nothing decided about them before', t.last ? `The last time ${since(t.last.at)}${t.last.why ? `: “${t.last.why}”` : ''}` : ''].filter(Boolean).join('. ')
/** A link of ours in what somebody typed, to be pressed. */
const Linked = ({ text }: { text: string }) => { const m = /#\/(?:lap|watch|u|club|challenge|analysis)\/[^\s?]+/.exec(text); return m ? <>{text.trim() === text && /^\S+$/.test(text) ? null : `${text} `}<a href={m[0]}>Open what it links to</a></> : <>{text}</> }

function One({ r, busy, did, decide, by, back }: { r: StaffReport; busy: boolean; /** Decided a moment ago: it stays where it is. */ did?: Decision; decide: (what: Decision) => void; /** By a link or a name, for what was told in words. */ by: () => void; back: () => void }) {
  const row = useRef<HTMLDivElement>(null), high = useRef(0)
  // As high as it was with its buttons: what stands below does not move under the finger.
  useLayoutEffect(() => { if (!did && row.current) high.current = row.current.offsetHeight })
  const { now, who } = r, name = r.kind === 'club' || r.kind === 'challenge' ? r.about?.name ?? KIND[r.kind] : who?.name ?? (r.kind === 'notice' ? 'In their own words' : 'Nobody'), title = `${KIND[r.kind]} · ${name}`
  // Out of sight for others is out of sight for staff: only what can be opened is a link.
  const shown = !now.gone && !now.closed && !now.hidden && !now.shut, lap = r.kind === 'lap' ? r.aboutId : r.lap?.id
  const href = !shown ? null : r.kind === 'driver' ? who && to.user(now.who?.handle ?? who.handle) : r.kind === 'club' ? to.club(r.aboutId) : r.kind === 'challenge' ? to.challenge(r.aboutId) : r.kind === 'analysis' ? to.analysis(r.aboutId) : r.kind === 'story' && who ? to.stories(who.handle) : lap ? to.lap(lap) : null
  const renamed = r.kind === 'driver' && now.who && who && (now.who.name !== who.name || now.who.handle !== who.handle || now.who.bio !== who.bio) ? `${now.who.name} · @${now.who.handle}${now.who.bio ? `\n${now.who.bio}` : ''}` : null
  const other = [now.name && now.name !== r.about?.name ? now.name : '', r.kind !== 'driver' && r.kind !== 'notice' && (now.text ?? '') !== (r.text ?? '') ? now.text || 'No words any more' : ''].filter(Boolean).join('\n')
  const is = now.gone ? 'Deleted since' : [now.shut ? 'Their account is shut' : '', now.hidden ? 'Hidden from others' : '', now.closed ? 'Only its driver sees it' : (renamed ?? other)].filter(Boolean).join('\n')
  const was = r.kind === 'driver' ? who?.bio : r.text
  return (
    <li class={`stf-one ${did ? 'did' : ''}`} aria-label={title}>
      {who ? <div class="stf-av"><Avatar user={who} size={40} /></div> : null}
      <div class="stf-who"><b>{href ? <a href={href}>{name}</a> : name}</b>
        <p class="k-meta">{[KIND[r.kind], who ? `@${who.handle}` : ''].filter(Boolean).join(' · ')}</p>
        <p class="k-meta" title={when(r.at)}>{plural(r.times, 'report')}{r.guests ? `, ${r.guests === r.times ? r.times === 1 ? '' : 'all ' : `${r.guests} `}without an account` : ''} · {since(r.at)}{r.by && !r.from?.by.length ? ` · last by @${r.by}` : ''}</p></div>
      {r.said.some((x) => x.ref) && r.reasons.join() === 'Something else' ? null : <div class="stf-why">{r.reasons.map((x) => <span key={x} class={FIRSTS.test(x) ? 'first' : undefined}>{x}</span>)}</div>}
      <div><dl class="stf-was">
        {[...r.said.slice(0, 10), ...(r.unread ? [null] : []), ...r.said.slice(10)].map((x, i) => x === null ? <div key="more"><dt>{r.unread} more between these</dt><dd><button type="button" class="k-btn small" onClick={() => void readAll(r)}>Read all {r.said.length + r.unread!}</button></dd></div> : <Wrote key={x.ref ?? i} x={x} />)}
        {r.lap ? <div><dt>Lap</dt><dd>{r.lap.trackName} <LapTime s={r.lap.lapTimeS} /></dd></div> : null}
        {r.kind === 'driver' && !was && !is ? null : <div><dt>{r.kind === 'notice' ? 'Where' : r.kind === 'driver' ? 'What they say of themselves' : is ? 'When reported' : 'When reported, and now'}</dt><dd>{r.kind === 'notice' ? <Linked text={was ?? ''} /> : was || 'No words'}</dd></div>}
        {is ? <div><dt>Now</dt><dd class="is">{is}</dd></div> : null}
        {r.same ? <div><dt>The same words</dt><dd>{[r.same.times > 1 ? `They said it ${r.same.times} times` : '', r.same.others ? `${plural(r.same.others, 'other')} said the very same` : ''].filter(Boolean).join('. ')}{r.same.times > 1 ? '. Hidden, this one goes and the rest stays' : ''}</dd></div> : null}
        {r.twin ? <div><dt>The same time, to the thousandth</dt><dd>@{r.twin.handle} had it there {aged(Date.now() - r.twin.before)} before. <a href={`#/compare/${encodeURIComponent(r.aboutId)}/${encodeURIComponent(r.twin.id)}`}>Look at both</a></dd></div> : null}
        {who && r.them ? <div><dt>@{(now.who ?? who).handle}</dt><dd>{known(r.them)}</dd></div> : null}
        {r.named?.map((x) => <div key={x.who.id}><dt>They name <a href={to.user(x.who.handle)}>@{x.who.handle}</a></dt><dd>{x.shut ? 'Their account is shut. ' : ''}{known(x.them)}</dd></div>)}
        {r.from?.by.length ? <div><dt>Reported by</dt><dd>{r.from.by.map((b) => `@${b.handle}${Date.now() - b.since < 7 * 864e5 ? ` (here for ${aged(b.since)})` : ''}`).join(', ')}{r.times > r.from.by.length ? ` and ${r.times - r.from.by.length} more` : ''}{r.from.club ? `. Of the ${r.from.club.of} who report something of theirs ${r.from.club.n} are in ${r.from.club.name}` : ''}</dd></div> : null}
        {r.before ? <div><dt>Before</dt><dd title={when(r.before.at)}>{DONE[r.before.outcome] ?? 'Settled'} · {since(r.before.at)}</dd></div> : null}
        {r.outcome ? <div><dt>Decided</dt><dd title={when(r.doneAt!)}>{DONE[r.outcome]} · {since(r.doneAt!)}{r.doneBy ? ` · @${r.doneBy}` : ''}{r.why ? `\n“${r.why}”` : ''}</dd></div> : null}
      </dl></div>
      <div class="stf-do" ref={row} style={did && high.current ? { minHeight: `${high.current}px` } : undefined} role="group" aria-label={`What is done about ${title}`}>
        {r.outcome || did ? <>{did ? <span class="stf-did" role="status"><Icon name="check" size={18} /><span>{DECIDED[did]}<small>{r.guests === r.times ? r.said.some((x) => x.mail) ? 'Whoever wrote gets a mail within half an hour' : 'Whoever wrote left no address' : 'Whoever reported it hears within half an hour'}</small></span></span> : null}<button type="button" class="k-btn small" disabled={busy} onClick={back}>Undo</button></> : (
          <>
            <button type="button" class="k-btn small" disabled={busy} onClick={() => decide('nothing')}>Nothing wrong</button>
            {r.kind === 'notice' ? <><button type="button" class="k-btn small" disabled={busy} onClick={by}>Hide or shut what they mean…</button><button type="button" class="k-btn small" disabled={busy} onClick={() => decide('done')}>Something was done…</button></> : null}
            {who && r.kind !== 'notice' && shown ? <button type="button" class="k-btn small" disabled={busy} onClick={() => decide('tell')}>Write to them…</button> : null}
            {r.kind === 'driver' || r.kind === 'notice' || now.gone ? null : <button type="button" class="k-btn small" disabled={busy} onClick={() => decide('hide')}>Hide…</button>}
            {who ? <button type="button" class="k-btn small danger" disabled={busy} onClick={() => decide('ban')}>Shut the account…</button> : null}
          </>
        )}
      </div>
    </li>
  )
}

/** A letter, with its number; or a word why beside the reason. */
const Wrote = ({ x }: { x: StaffReport['said'][number] }) => <div><dt>{x.ref ? <>{x.name ? `Somebody who gives the name “${x.name}”` : 'Somebody'} writes · {x.ref}{x.mail ? <> · {x.mail}, not checked</> : null}</> : `“${x.of}”, and why`}</dt><dd dir="auto">{x.words}</dd></div>
/** All that was written of one thing, the first said first: who writes often buries nobody else's. */
const readAll = (r: StaffReport): Promise<void> => openSheet({ title: `What was written, ${r.said.length + (r.unread ?? 0)}`, tall: 0.9 }, () => <Said of={r.key} />)
function Said({ of }: { of: string }) {
  const read = (at: string | null) => ask<{ items: StaffReport['said']; next: string | null }>('more/staff/said', [of, at]), page = useAsync(() => read(null), []), [busy, set] = useState(false)
  if (page.error) return <Failed line={page.error} retry={page.retry} />
  if (!page.data) return <Skeleton h={120} />
  const { items, next } = page.data, more = async () => { set(true); try { const p = await read(next); page.set((was) => ({ next: p.next, items: [...was.items, ...p.items] })) } catch (e) { toast(lineOf(e), { bad: true }) } set(false) }
  return <><dl class="stf-was">{items.map((x, i) => <Wrote key={x.ref ?? i} x={x} />)}</dl>{next ? <button type="button" class="k-btn" disabled={busy} onClick={() => void more()}>More</button> : null}</>
}
/** For what was told in words: what a link names is taken out of sight, or whoever is named is shut out, and whoever wrote hears that something was done. One of two found the girl's report and nothing on it to press: they reported the man themselves, and looked for that at the other end of the list. True: done. */
const byName = async (r: StaffReport): Promise<boolean> => { let done = false; await openSheet({ title: 'What do they mean?' }, (close) => <ByName r={r} close={(d) => { done = d; close() }} />); return done }
function ByName({ r, close }: { r: StaffReport; close: (done: boolean) => void }) {
  // Not filled in: whoever is named may be the one it was done to.
  const named = r.named?.filter((x) => !x.shut) ?? [], [what, put] = useState(/#\/\S+/.test(r.text ?? '') ? r.text! : ''), [why, write] = useState(''), [busy, set] = useState(false), [error, say] = useState<string | null>(null)
  const link = /#\/([a-z]+)\/([^/?#\s]+)/.exec(what), who = link ? link[1] === 'u' ? link[2]! : null : /^\s*@?([a-z0-9_]{2,20})\s*$/i.exec(what)?.[1] ?? null
  const go = async (e: Event) => {
    e.preventDefault(); set(true); say(null)
    try {
      await ask('more/staff/mean', [r.key, what.trim(), why.trim()]); close(true)
    } catch (x) { say(lineOf(x)); set(false) }
  }
  return (
    <form class="si stf-sure" onSubmit={(e) => void go(e)}><p>A link to a lap, a comparison, a club or a challenge hides that. A name, as @somebody, shuts the account. Look at it first: it is what somebody typed.</p>
      <label>Link or @name<input required autocapitalize="none" spellcheck={false} value={what} onInput={(e) => { put(e.currentTarget.value); say(null) }} /></label>
      {named.length ? <div class="stf-names"><span class="k-meta">They name</span>{named.map((x) => <button key={x.who.id} type="button" class="k-btn small" aria-pressed={who?.toLowerCase() === x.who.handle} onClick={() => { put(`@${x.who.handle}`); say(null) }}>@{x.who.handle}</button>)}</div> : null}
      <label>Why? {who ? `@${who} reads` : 'Its author reads'} this<textarea rows={3} maxLength={200} required value={why} onInput={(e) => write(e.currentTarget.value)} /></label>
      <p class="k-meta">Do not say who told you, nor what only they can know. {who ? 'They get it by mail at once.' : 'They read it in Activity at once.'} “Undo” takes back both, this and the report.</p>
      {error ? <p class="si-err" role="alert">{error}</p> : null}
      <button type="submit" class="k-btn big wide danger" disabled={busy || !(who || link) || !why.trim()}>{who ? `Shut @${who}'s account` : 'Hide it'}</button></form>
  )
}
/** Before what is felt by whoever it is about: why, in words they are sent. Null: not done. */
async function sure(r: StaffReport, what: Decision): Promise<string | null> {
  let why: string | null = null
  const felt = what === 'ban' || what === 'hide' || what === 'tell', both = ` Whoever reported it reads the same words ${r.guests === r.times ? 'in a mail, if they left an address,' : r.guests ? 'in Activity or in a mail,' : 'in Activity,'} ten minutes to half an hour from now.`
  await openSheet({ title: what === 'ban' ? `Shut @${r.who!.handle}'s account?` : what === 'hide' ? `Hide the ${KIND[r.kind].toLowerCase()}${r.who ? ` of @${r.who.handle}` : ''}?` : what === 'tell' ? `Write to @${r.who!.handle}` : what === 'done' ? 'Was something done?' : 'Is nothing wrong?' }, (close) => <Why message={felt} line={what === 'ban' ? `They are signed out, and nothing of theirs is seen any more. They get a mail at once.${both} Undo brings back all but their likes and whom they follow.` : what === 'hide' ? `Nobody but its author sees it then, and they read why in Activity at once.${both} Undo brings it back.` : what === 'tell' ? 'It stays as it is, and they read this in Activity at once: a slip they can put right, or a word before you hide the next one. Whoever reported it hears only that you did something.' : what === 'done' ? 'Whoever wrote hears that you did something about it.' : 'Whoever wrote hears that it stays.'} hint={r.kind === 'message' ? undefined : what === 'tell' ? 'The track is another one, I think. You can change it in the lap’s menu.' : r.reasons.join(', ')} label={what === 'tell' ? 'What do you write?' : r.kind === 'notice' ? 'What do you answer? They read this' : 'Why? They and whoever reported it read this'} must={felt} act={what === 'ban' ? 'Shut the account' : what === 'hide' ? 'Hide it' : what === 'tell' ? 'Send it' : 'Send the answer'} danger={what === 'ban' || what === 'hide'} done={(w) => { why = w; close() }} />)
  return why
}
function Why(p: { line: string; label?: string; hint?: string; act: string; danger?: boolean; /** Not to be left out: whoever it is about reads it. */ must?: boolean; /** Its author reads it, and would know by a word too many who told. */ message?: boolean; done: (why: string) => void }) {
  const [text, write] = useState('')
  return (
    <form class="si stf-sure" onSubmit={(e) => { e.preventDefault(); p.done(text.trim()) }}><p>{p.line}</p>{p.message ? <p>Name the rule, and not who reported it or what only they can know.</p> : null}
      <label>{p.label ?? 'Why? They read this'}<textarea rows={3} maxLength={500} required={p.must} placeholder={p.hint} value={text} onInput={(e) => write(e.currentTarget.value)} /></label>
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
  const back = async (x: LogPage['items'][number]) => { set(true); try { await ask('more/staff/back', [x.id]); stood = null; toast(x.did === 'ban' ? `@${x.who} is open again. A mail tells them. All is back but their likes and whom they follow` : 'It can be seen again. If it was a report, that is open again'); page.set(await ask<LogPage>('more/staff/log', [null])) } catch (e) { toast(lineOf(e), { bad: true }) } set(false) }
  const { items, next } = page.data, more = async () => { set(true); try { const p = await ask<LogPage>('more/staff/log', [next]); page.set((was) => ({ next: p.next, items: [...was.items, ...p.items] })) } catch (e) { toast(lineOf(e), { bad: true }) } set(false) }
  return (
    <div class="stf">{head}
      {items.length ? <section class="stf-facts" aria-label="What staff did"><dl>{items.map((x) => <div key={x.id}><dt>{x.by ? `@${x.by}` : 'Somebody who left'} {DID[x.did]}<span>{[(KIND as Record<string, string>)[x.kind] ?? x.kind, x.who ? `of @${x.who}` : '', x.why ? x.did === 'undo' ? DONE[x.why as Outcome] ?? '' : `“${x.why}”` : ''].filter(Boolean).join(' · ')}</span></dt><dd><span title={when(x.at)}>{since(x.at)}</span>{x.on ? <button type="button" class="k-btn small" disabled={busy} aria-label={x.did === 'ban' ? `Open the account of @${x.who} again` : `Put back the ${((KIND as Record<string, string>)[x.kind] ?? x.kind).toLowerCase()}${x.who ? ` of @${x.who}` : ''}`} onClick={() => void back(x)}>Take back</button> : null}</dd></div>)}</dl></section> : <Empty icon="check" title="Staff did nothing yet" />}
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
