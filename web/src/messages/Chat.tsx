// One conversation (WEB-220): newest at the foot, older ones as the page is scrolled up. What is sent is there at once.
import { focusBack } from '../kit/back'
import { gently } from '../kit/theme'
import { useMemo, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { SheetRow, openSheet } from '../kit/Sheet'
import { Skeleton } from '../kit/controls'
import { toast } from '../kit/toast'
import { addToThread, answerRequest, leaveThread, messages, muteThread, nameThread, reactToMessage, readThread, send, thread, unsend, writing, MESSAGES } from '../community/api/messages'
import { resolve } from '../community/attach'
import { whoReads, withOwn } from '../community/reader'
import { GROUP_MAX, GROUP_NAME_MAX, type Message, type Reaction, type Thread, type User } from '../community/types'
import { useLive } from '../community/use'
import { to } from '../social/routes'
import { NoRoom, dropDraft } from '../talk/keep'
import { talkHref } from '../talk/live'
import { sentKeys } from '../social/kept'
import { lineOf } from '../social/ui'
import { and, byFile } from '../friends/names'
import { BETWEEN, Beside } from './Beside'
import { Bubble } from './Bubble'
import { Composer, giveBack, type ComposerHandle, type Draft } from './Composer'
import { Faces, first, nameOf } from './faces'
import { People } from './People'
import { GROUP, SILENCE, stamp } from './when'

interface Shown { t: Thread; all: Message[]; more: boolean }
async function read(id: string, pages: number): Promise<Shown> {
  const all: Message[] = []
  let cursor: string | null = null, t: Thread | null = null
  for (let i = 0; i < pages && (i === 0 || cursor); i++) { const [p, th]: [Awaited<ReturnType<typeof messages>>, Thread] = await Promise.all([messages(id, cursor), t ?? thread(id)]); all.push(...p.items); cursor = p.next; t = th }
  return { t: t!, all: all.reverse(), more: !!cursor }
}

export default function Chat(props: { id: string }) {
  const { id } = props, [pages, more] = useState(1), pagesNow = useRef(1)
  pagesNow.current = pages
  const from = useMemo(() => document.activeElement, [id])
  const live = useLive(() => read(id, pagesNow.current), [id], MESSAGES), { data } = live
  const [mine, setMine] = useState<Message[]>([]), [arrived, setArrived] = useState<ReadonlySet<string>>(new Set()), [open, setOpen] = useState<string | null>(null), [who, setWho] = useState<User | null>(null)
  const box = useRef<HTMLDivElement>(null), foot = useRef(true), was = useRef(0), say = useRef<ComposerHandle>(null), keys = useRef(sentKeys()).current, unread = useRef<number | null>(null), begins = useRef('')
  useEffect(() => { if (pages > 1) live.retry() }, [pages])
  const kept = new Set(data?.all.map((m) => m.id)), all = [...(data?.all ?? []), ...mine.filter((m) => !kept.has(m.id))], last = all[all.length - 1]
  if (data && unread.current === null) unread.current = data.t.unread
  // What was asked, answered and raced between the two stands among their words: it was looked for here, and the conversation was empty.
  const peer = data && !data.t.group ? data.t.people[0]?.handle ?? null : null
  const beside = useLive(async () => (peer === null ? [] : (await import('./between')).between(peer)), [peer], BETWEEN).data ?? []

  // Read while it is looked at.
  useEffect(() => {
    const seen = () => { if (last && !document.hidden && data?.t.unread) void readThread(id, last.at).catch(() => {}) }
    seen()
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [last?.id, data?.t.unread])

  // The sample driver who is about to answer is seen writing.
  useEffect(() => {
    let on = true, timer = 0
    setWho(null)
    void writing(id).then((w) => { if (on && w) timer = window.setTimeout(() => setWho(w.who), Math.max(0, w.at - Date.now() - 6000)) }, () => {})
    return () => { on = false; clearTimeout(timer) }
  }, [last?.id, kept.size])

  // Online somebody is seen writing while they do.
  if (import.meta.env.VITE_ONLINE) {
    const people = useRef<readonly User[]>([])
    people.current = data?.t.people ?? []
    useEffect(() => {
      let off: (() => void) | undefined, on = true
      void import('../../online/typing').then((m) => { if (on) off = m.hearWriting(id, (w) => setWho(people.current.find((u) => u.id === w) ?? null)) }, () => {})
      return () => { on = false; off?.() }
    }, [id])
  }

  // At its foot, unless the reader went up; and older ones put above move nothing.
  const settle = () => { const b = box.current; if (!b) return; if (foot.current) b.scrollTop = b.scrollHeight; else if (was.current) b.scrollTop += b.scrollHeight - was.current; was.current = 0 }
  useLayoutEffect(settle, [last?.id, data?.all[0]?.id, who, !!data])
  // These come after the words, and must not use up what older words are to be put above (`was`).
  useLayoutEffect(() => { const b = box.current; if (b && foot.current) b.scrollTop = b.scrollHeight }, [beside.length])
  useEffect(() => {
    const b = box.current
    if (!b) return
    const ro = new ResizeObserver(() => { if (foot.current) b.scrollTop = b.scrollHeight })
    ro.observe(b)
    if (b.firstElementChild) ro.observe(b.firstElementChild)
    return () => ro.disconnect()
  }, [!!data])
  const scrolled = () => {
    const b = box.current
    if (!b) return   // a scroll told of after the chat was left (WebKit)
    foot.current = b.scrollHeight - b.scrollTop - b.clientHeight < 60
    if (b.scrollTop < 120 && data?.more && !was.current) { was.current = b.scrollHeight; more(pages + 1) }
  }
  useEffect(() => {
    if (!open) return
    const off = (e: Event) => { if (!(e.target as HTMLElement).closest?.('.ms-pop, .ms-do, .ms-does, .ms-text')) setOpen(null) }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null) }
    addEventListener('pointerdown', off)
    addEventListener('keydown', esc, true)
    return () => { removeEventListener('pointerdown', off); removeEventListener('keydown', esc, true) }
  }, [open])

  const going = useRef(0), post = async ({ waits, ...d }: Draft) => {
    // From the press on, for who writes is asked first: its field is empty already, and the page is not made anew meanwhile (online/offline.ts).
    const list = box.current
    if (list && !going.current++) list.dataset.going = ''
    try { await posted(waits, d) } catch (e) { giveBack(id, { ...d, ...(waits ? { waits } : {}) }, false); toast(lineOf(e), { bad: true }) } finally { if (list && !--going.current) delete list.dataset.going }
  }
  const posted = async (waits: Draft['waits'], d: Omit<Draft, 'waits'>) => {
    // One that was on its way when the line broke may have arrived: it goes again as the same one.
    const r = await withOwn(), key = keys.take([id, d]), m: Message = { id: `ms-${key}`, threadId: id, from: r.me!, at: Date.now(), text: d.text, mine: true, ...(d.attach ? { attach: await resolve(d.attach, r) } : {}), ...(d.talk ? { talk: d.talk } : {}), ...(d.replyTo ? { replyTo: d.replyTo } : {}) }
    foot.current = true
    setMine((a) => [...a, m])
    try { await send(id, { key, ...d }); setArrived((was) => new Set(was).add(m.id)); if (waits) await dropDraft(waits).catch(() => {}) } catch (e) {
      keys.back([id, d], key)
      setMine((a) => a.filter((x) => x !== m))
      // Back where it was written, the talk too: it waits in the store until it is sent.
      giveBack(id, { ...d, ...(waits ? { waits } : {}) }, e instanceof NoRoom)
      if (!(e instanceof NoRoom)) toast(lineOf(e), { bad: true })
    }
  }
  const react = (m: Message, what: Reaction | null) => { setOpen(null); void reactToMessage(m.id, what).catch((e) => toast(lineOf(e), { bad: true })) }
  const goTo = (mid: string) => { const e = document.getElementById(`m-${mid}`); foot.current = false; e?.scrollIntoView({ block: 'center', behavior: gently() }); e?.classList.add('lit'); setTimeout(() => e?.classList.remove('lit'), 1200) }
  const here = (m: Message) => { if (m.attach && !m.attach.gone) say.current?.put(m.attach.ref, m) }

  // What comes, and not all that was said before: opened, the whole conversation was read out.
  // Blocked from here, they stood there on with "Accept" under them: the conversation is nobody's to ask for any more (SRV-101).
  const [cut, block] = useState(''), after = (blocked: boolean): void => { block(blocked ? id : ''); if (!blocked) live.retry() }
  const [heard, hear] = useState(false), here_ = !!data, called = data ? nameOf(data.t) : '', head = useRef<HTMLHeadingElement>(null)
  // Back to it from another conversation the focus was on nothing.
  useLayoutEffect(() => { if (live.error) document.title = 'Messages — Pacer' }, [live.error])
  useLayoutEffect(() => { if (called) { document.title = `${called} — Pacer`; focusBack(head.current) } }, [called])
  useEffect(() => { if (!here_) return; const t = setTimeout(() => hear(true), 1000); return () => clearTimeout(t) }, [here_])

  if (live.error) return <section class="ms-chat"><header class="ms-top"><Back /></header><div class="ms-idle"><h1 class="k-head" tabIndex={-1}>{live.error}</h1><div class="k-chips"><a class="k-btn" href={to.messages()}>All messages</a><button type="button" class="k-btn" onClick={live.retry}>Try again</button></div></div></section>
  const t = data?.t, one = t && !t.group ? t.people[0] ?? null : null, name = t ? nameOf(t) : '', since = data?.more ? all[0]?.at ?? 0 : 0, put = (from: number, to: number) => beside.filter((x) => x.at >= Math.max(from, since) && x.at < to).map((x) => <Beside key={x.id} x={x} />), by = new Map(all.map((m) => [m.id, m])), theirs = all.filter((m) => !m.mine)
  // Where the new begins as it was opened: with an answer that came the line went between two read ones, seen by two of two (SRV-101).
  if (unread.current && !begins.current && (theirs.length >= unread.current || !data?.more)) begins.current = theirs.at(-unread.current)?.id ?? theirs[0]?.id ?? ''
  const news = begins.current || (unread.current ? theirs[0]?.id : null)
  return (
    <section class="ms-chat" aria-label={name || 'Conversation'}>
      <h1 ref={head} class="soc-sr" tabIndex={-1} key={t?.id ?? 'wait'}>{name || 'Conversation'}</h1>{t?.people.length && !t.request && !t.people.every(byFile) ? <button type="button" class="k-btn small ms-skip" onClick={() => box.current?.closest('.ms-chat')?.querySelector<HTMLElement>('.ms-say textarea')?.focus()}>Write a message</button> : null}
      <header class="ms-top">
        <Back />
        {t ? <>
          {one ? <a class="ms-who" href={to.user(one.handle)}><Faces people={t.people} size={40} /><span><b>{name}</b><span class="k-meta">@{one.handle}{t.sample ? ' · Sample' : ''}</span></span></a>
            : <button type="button" class="ms-who" aria-haspopup="dialog" onClick={() => void menu(t, after)}><Faces people={t.people} size={40} /><span><b>{name}</b><span class="k-meta">{t.people.length + 1} drivers{t.sample ? ' · Sample' : ''}</span></span></button>}
          {one ? <Against with={one} /> : null}
          <button type="button" class="k-icon-btn" aria-label="More about this conversation" onClick={() => void menu(t, after)}><Icon name="dots-three" /></button>
        </> : null}
      </header>
      <div class="ms-scroll" ref={box} onScroll={scrolled}>
        <div class="ms-in">
          {t && !data!.more ? (
            <div class="ms-intro"><Faces people={t.people} size={88} /><b class="k-head">{name}</b>{one?.bio ? <span class="k-meta">{one.bio}</span> : null}{t.sample ? <span class="ms-note">Sample drivers answer by themselves. It all stays in this browser.</span> : null}</div>
          ) : null}
          {data ? null : <div class="ms-wait"><Skeleton w="60%" h={150} radius={18} /><Skeleton w="44%" h={40} radius={18} /><Skeleton w="52%" h={40} radius={18} class="r" /></div>}
          <ol class="ms-all" aria-live={heard ? 'polite' : 'off'} aria-relevant="additions">
            {all.flatMap((m, i) => {
              const p = all[i - 1], n = all[i + 1], still = !p || m.at - p.at > SILENCE, together = (a?: Message, b?: Message) => !!a && !!b && a.from.id === b.from.id && b.at - a.at < GROUP
              return [
                ...put(p ? p.at : 0, m.at),
                still ? <li key={`t${m.id}`} class="ms-time"><time>{stamp(m.at)}</time></li> : null,
                m.id === news ? <li key="new" class="ms-new">New</li> : null,
                <Bubble key={m.id} m={m} to={t?.people ?? []} of={m.replyTo ? by.get(m.replyTo) : undefined} head={still || !together(p, m)} tail={!together(m, n)} group={!one} open={open === m.id} onOpen={(on) => setOpen(on ? m.id : null)}
                  onReact={(w) => react(m, w)} onAnswer={() => { setOpen(null); say.current?.answer(m) }} onHere={() => here(m)} onTalk={() => { const at = m.attach && !m.attach.gone && m.attach.ref; if (at && at.kind === 'compare') location.hash = talkHref([at.b, at.a], { to: 'thread', id, re: m.id }, at.at?.atM) }}
                  onUnsend={() => { setOpen(null); void unsend(m.id).then((undo) => { setMine((a) => a.filter((x) => x.id !== m.id)); toast('Deleted for everybody here', { action: { label: 'Undo', run: () => void undo().catch((e) => toast(lineOf(e), { bad: true })) } }) }, (e) => toast(lineOf(e), { bad: true })) }} onGo={goTo} />,
              ]
            })}
            {/* As under every messenger's last one: a bubble that was still on its way looked like one that had gone (SRV-101). */}
            {last?.mine && !last.deleted && !t?.people.every(byFile) ? <li key="went" class="ms-went">{kept.has(last.id) || arrived.has(last.id) ? <><Icon name="check" size={14} />Sent</> : 'Sending'}</li> : null}
            {data ? put(last?.at ?? 0, Infinity) : null}
          </ol>
          {who ? <div class="ms-typing" role="status"><span class="ms-dots" aria-hidden="true"><i /><i /><i /></span><span class="k-meta">{first(who)} is writing</span></div> : null}
        </div>
      </div>
      {t && cut === id ? (
        <div class="ms-ask"><p class="k-body"><b>{name}</b> is blocked.</p><div><a class="k-btn" href={to.messages()}>All messages</a></div></div>
      ) : t?.request ? (
        <div class="ms-ask"><p class="k-body"><b>{name}</b> wants to write to you.</p><div><button type="button" class="k-btn" onClick={() => void answerRequest(id, false).then(() => { location.hash = to.messages() }, sorry)}>Delete</button>{one ? <button type="button" class="k-btn" aria-haspopup="dialog" onClick={(e) => { const from = e.currentTarget; void import('../social/Moderate').then((m) => m.openModeration(from, { user: one }, after), (x) => toast(lineOf(x), { bad: true })) }}>Block…</button> : null}<button type="button" class="k-btn primary" onClick={() => void answerRequest(id, true).catch(sorry)}>Accept</button></div></div>
      ) : t?.people.length && t.people.every(byFile) ? (
        <div class="ms-ask"><p class="k-body"><b>{and(t.people.map((u) => u.name))}</b> came in a lap file. Nothing written here reached them.</p><div><button type="button" class="k-btn primary" onClick={(e) => { const from = e.currentTarget; void import('../friends/SendFriend').then((m) => m.sendMine(from, t.people[0]!)).catch((x) => toast(lineOf(x), { bad: true })) }}>Send my lap as a file</button></div></div>
      ) : t ? <Composer key={id} from={from} thread={id} people={t.people} name={name} onSend={(d) => void post(d)} handle={say} said={(m) => by.get(m)} /> : null}
    </section>
  )
}
/** What was pressed was not done. */
const sorry = (e: unknown): void => { toast(lineOf(e), { bad: true }) }
const Back = () => <a class="k-icon-btn ms-back" href={to.messages()} aria-label="All conversations"><Icon name="arrow-left" /></a>
/** The driver against me: their page of two drivers. */
function Against(props: { with: User }) {
  const [me, set] = useState<User | null>(null)
  useEffect(() => { void whoReads().then((r) => set(r.me), () => {}) }, [])
  return me ? <a class="k-icon-btn" href={to.versus(me.handle, props.with.handle)} aria-label={`You against ${props.with.name}`} title={`You against ${props.with.name}`}><Icon name="square-split-horizontal" /></a> : null
}
function Named({ t, close }: { t: Thread; close: () => void }) {
  const [name, set] = useState(t.name ?? ''), [busy, hold] = useState(false)
  const go = (e: Event) => { e.preventDefault(); if (busy) return; hold(true); nameThread(t.id, name).then(close, (x) => { hold(false); toast(lineOf(x), { bad: true }) }) }
  return (
    <form class="nm nm-name" onSubmit={go}>
      <input type="text" autofocus class="snd-say" maxLength={GROUP_NAME_MAX} placeholder={t.people.map(first).join(', ')} aria-label="Name of the group" autocomplete="off" value={name} onInput={(e) => set(e.currentTarget.value)} />
      <button type="submit" class="k-btn primary" disabled={busy || name.trim() === (t.name ?? '')}>Save</button>
    </form>
  )
}
const named = (t: Thread): Promise<void> => openSheet({ title: 'Name of the group', typed: true }, (close) => <Named t={t} close={close} />)
function More({ t, close }: { t: Thread; close: () => void }) {
  const [picked, pick] = useState<string[]>([]), [busy, hold] = useState(false), there = new Set(t.people.map((u) => u.id))
  const go = () => { hold(true); addToThread(t.id, picked).then(() => { close(); toast(picked.length > 1 ? `${picked.length} drivers added` : 'Added') }, (x) => { hold(false); toast(lineOf(x), { bad: true }) }) }
  return <div class="nm"><People caret picked={picked} onPick={pick} max={GROUP_MAX - 1 - t.people.length} only={(u) => (there.has(u.id) ? 'In the group' : byFile(u) ? 'Reads no messages here' : null)} /><div class="nm-foot"><button type="button" class="k-btn primary wide" disabled={!picked.length || busy} onClick={go}>{picked.length > 1 ? `Add ${picked.length}` : 'Add'}</button></div></div>
}
const more = (t: Thread): Promise<void> => openSheet({ title: 'Add a driver', tall: 0.86 }, (close) => <More t={t} close={close} />)
function menu(t: Thread, again: (blocked: boolean) => void): Promise<void> {
  const one = t.group ? null : t.people[0] ?? null
  return openSheet({ title: nameOf(t) }, (close) => <>
    {!t.group || t.request ? null : <>
      <SheetRow icon={<Icon name="pencil-simple" />} title={t.name ? 'Change the name' : 'Name this group'} onClick={() => { close(); setTimeout(() => void named(t), 220) }} />
      {t.people.length < GROUP_MAX - 1 ? <SheetRow icon={<Icon name="plus" />} title="Add a driver" line="They see what is written from now on" onClick={() => { close(); setTimeout(() => void more(t), 220) }} /> : null}
    </>}
    {one ? null : t.people.map((u) => <SheetRow key={u.id} icon={<Faces people={[u]} size={44} />} title={u.name} line={`@${u.handle}`} href={to.user(u.handle)} />)}
    {one && !byFile(one) ? <SheetRow icon={<Icon name="flag-checkered" />} title="Challenge to a duel" onClick={() => { close(); setTimeout(() => void import('../duels/DuelForm').then((m) => m.openDuelForm({ handle: one.handle }), (x) => toast(lineOf(x), { bad: true })), 220) }} /> : null}
    <SheetRow icon={<Icon name={t.muted ? 'speaker-high' : 'speaker-slash'} />} title={t.muted ? 'Unmute' : 'Mute'} onClick={() => { close(); void muteThread(t.id, !t.muted).then(() => toast(t.muted ? 'Unmuted' : 'Muted'), sorry) }} />
    {one ? <SheetRow icon={<Icon name="warning-circle" />} title="Mute, block or report the driver" onClick={(e) => { const from = e.currentTarget as HTMLElement; void import('../social/Moderate').then((m) => m.openModeration(from, { user: one }, (blocked) => { close(); again(blocked) })) }} /> : null}
    <SheetRow icon={<Icon name="trash" />} title={one ? 'Delete conversation' : 'Leave conversation'} line="It is back when somebody writes in it" onClick={() => { close(); void leaveThread(t.id).then(() => { location.hash = to.messages(); toast(one ? 'Deleted' : 'Left') }, sorry) }} />
  </>)
}
