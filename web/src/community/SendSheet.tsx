// What can be done with a lap or a comparison (WEB-204), one sheet from everywhere: whom to send it to, then the actions (actions/*.action.ts).
import { focusBack } from '../kit/back'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Avatar } from '../kit/Avatar'
import { heard } from '../kit/caret'
import { Icon } from '../kit/Icon'
import { SheetRow, openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { mayTell, tellClub } from '../clubs/tell'
import '../clubs/sign.css'
import type { Club, LapPost, User, Visibility } from '../social/contracts'
import { myClubs } from '../social/lists'
import { lineOf } from '../social/ui'
import { friendsIn } from '../friends/names'
import { actionsFor, type Action } from './actions'
import { asMe } from './asMe'
import { hrefOf, resolve } from './attach'
import { CompareCard } from './CompareCard'
import { threads } from './api/messages'
import { Faces, nameOf } from '../messages/faces'
import { withCircle } from './reader'
import type { Attach, Attached, Thread } from './types'
import './SendSheet.css'

/** Whoever is in it (a comparison is made to be sent to who is in it, SRV-101), then whom one writes to and the groups one is in, the latest first, whom one follows, and the rest; nobody blocked or muted. */
async function whom(laps: readonly LapPost[]): Promise<(User | Thread)[]> {
  const r = await withCircle(), recent = r.me ? (await threads()).items.filter((t) => !t.request && (t.group ? t.people.length : t.people.length === 1)).map((t) => (t.group ? t : t.people[0]!)).filter((x) => 'people' in x || r.sample(x.id)) : []
  const within = r.me ? laps.filter((p) => !p.mine && p.author.id !== r.id && r.sample(p.author.id) && !r.blocked(p.author.id)).map((p) => p.author) : []
  const rest = [...within, ...r.people].filter((u) => u.id !== r.id && r.sample(u.id) /* a friend from a file is reached by a file */ && !r.blocked(u.id) && !r.muted(u.id)).sort((a, b) => +r.follows(r.id, b.id) - +r.follows(r.id, a.id))
  const near = new Set(within.map((u) => u.id))
  return [...new Map([...recent, ...rest].map((u): [string, User | Thread] => [u.id, u])).values()].sort((a, b) => +near.has(b.id) - +near.has(a.id)).slice(0, 16)
}

function Body({ what, from, words, close }: { what: Attach; from: HTMLElement; words?: string; close: () => void }) {
  const [of, set] = useState<Attached | null>(null), [people, some] = useState<(User | Thread)[] | null>(null), [clubs, tells] = useState<Club[]>([]), [shut, know] = useState<{ to: Visibility; of?: string } | null>(null)
  useEffect(() => { void resolve(what).then((x) => { set(x); return whom(x.gone ? [] : x.laps) }).then(some, () => some([])) }, [])
  // A collection has who may see it of its own, whatever its laps are: a club was told of one that not all of it could open.
  useEffect(() => { if (what.kind === 'collection') void import('./api/collections').then((m) => m.collectionOf(what.id)).then((c) => know({ to: c.visibility, ...(c.mine ? {} : { of: c.owner.name }) }), () => {}) }, [])
  // A club one can tell something (SRV-101): both organisers who had a lap to show looked for theirs here, and carried the address over by hand. Only what all of it can open.
  useEffect(() => { if (import.meta.env.VITE_ONLINE) void myClubs().then((all) => tells(all.filter(mayTell)), () => {}) }, [])
  // The sheet leaves first: what is pressed may open one of its own. Once: a second press on its way out opened two, and what they send goes twice.
  const gone = useRef(false), then = (f: () => void | Promise<void>) => { if (gone.current) return; gone.current = true; close(); setTimeout(() => void Promise.resolve(f()).catch((e: unknown) => toast(lineOf(e), { bad: true })), 220) }
  // A name typed here is looked for: there is no field on this sheet, and the letters went nowhere (SRV-104.36). From when it is drawn: a step later the first letter was lost.
  useLayoutEffect(() => {
    const key = (e: KeyboardEvent) => { if (gone.current || (e.target as Element).matches('input, textarea') || e.ctrlKey || e.metaKey || e.altKey || !/^\p{L}$/u.test(e.key)) return; e.preventDefault(); heard(e.key); then(() => asMe(from, () => import('../messages/SendTo').then((m) => m.openSendTo(what, undefined, undefined, words)))) }
    addEventListener('keydown', key, true)   // a sheet lets none of them out
    return () => removeEventListener('keydown', key, true)
  }, [])
  const laps = of && !of.gone ? of.laps : [], acts = laps.length || (of && !of.gone) ? actionsFor(what, laps) : []
  // What a link says to whoever does not follow: nothing is here. Before it is sent, that is said (SRV-102).
  const mine = import.meta.env.VITE_ONLINE ? laps.filter((p) => p.mine && !p.demo) : [], few = mine.some((p) => p.visibility === 'private') ? 'private' : mine.some((p) => p.visibility === 'followers') ? 'followers' : shut && shut.to !== 'public' ? shut.to : null
  const told = laps.length && laps.every((p) => p.visibility === 'public') && (what.kind !== 'collection' || shut?.to === 'public') ? clubs : []
  // A friend's lap, or laps of my own (WEB-345): what reaches somebody real is a file, so that comes before those who are invented (WEB-287).
  const first = friendsIn(laps).length || (!import.meta.env.VITE_ONLINE && laps.length && laps.every((p) => p.mine)) ? acts.find((a) => a.id === 'file') : undefined
  const row = (a: Action) => <SheetRow key={a.id} icon={<Icon name={a.icon} />} title={a.name?.(laps) ?? a.label} line={a === first ? 'A file, which you send yourself' : undefined} onClick={() => then(() => a.run(what, from, words))} />
  return (
    <div class="sd">
      {of ? <CompareCard of={of} look="row" sent onOpen={() => {}} /> : <div class="k-skel sd-wait" />}
      {few ? <p class="k-meta" role="note"><Icon name={few === 'private' ? 'lock-simple' : 'users'} size={16} /> {few === 'private' ? 'Only you can open it' : shut?.of ? `Only who follows ${shut.of} can open it` : 'Only your followers can open it'}{shut && !shut.of && shut.to !== 'public' && clubs.length ? '. A club can be told of it once everybody can: that is under the pencil' : ''}</p> : null}
      {import.meta.env.VITE_ONLINE && what.kind === 'collection' && shut && !shut.of ? <p class="k-meta">On its page is a button to say “I looked at it”. You see there who pressed it.</p> : null}
      {first ? row(first) : null}
      {people && !people.length && !told.length ? null : <><h3 class="k-meta sd-h">Sample drivers</h3>
      <ul class="sd-people" aria-label="Send to">
        {told.map((c) => (
          <li key={c.id}><button type="button" aria-label={`Tell ${c.name}`} onClick={() => then(() => tellClub(c.id, `${words ?? (what.kind === 'lap' ? `${laps[0]!.author.name}, ${of!.gone ? '' : of!.title}` : of!.gone ? '' : of!.title)}`, ['lap', 'compare', 'analysis'].includes(what.kind) ? what : new URL(hrefOf(what), location.href).href))}><span class="cb-sign"><Icon name="users" size={26} /></span><span class="sd-name">{c.name}</span></button></li>
        ))}
        {people?.map((u) => (
          <li key={u.id}><button type="button" onClick={() => then(() => asMe(from, () => import('../messages/SendTo').then((m) => m.openSendTo(what, undefined, 'people' in u ? u : u.handle, words))))} aria-label={`Send to ${'people' in u ? nameOf(u) : u.name}`}>
            {'people' in u ? <Faces people={u.people} size={56} /> : <Avatar user={u} size={56} />}
            <span class="sd-name">{'people' in u ? nameOf(u) : u.name}</span>
          </button></li>
        ))}
      </ul></>}
      <div class="sd-acts">
        {acts.filter((a) => a !== first).map(row)}
      </div>
    </div>
  )
}
export async function openSendSheet(what: Attach, from: HTMLElement, words?: string): Promise<void> {
  await openSheet({ title: 'Send' }, (close) => <Body what={what} from={from} words={words} close={close} />)
  focusBack(from)
}
