// A lap put in one's collections (WEB-216), and a collection made or changed: two sheets, opened after Save, from the send sheet and from Saved.
import { learned } from './meanwhile'
import { useEffect, useRef, useState } from 'preact/hooks'
import { lapsOf, reader, withLaps } from '../community/reader'
import { collect, collectionOf, collections, COLLECTIONS, orderLaps, putCollection, removeCollection } from '../community/api/collections'
import type { Collection } from '../community/types'
import { useLive } from '../community/use'
import { Segmented } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { api } from './api'
import './collect.css'
import { LapRow } from '../messages/LapRow'
import { VISIBILITIES, type LapPost, type Visibility } from './contracts'
import { requestKey } from './kept'
import { matches } from './maths'
import { Pic } from './Tile'
import { WHO, failed, plural } from './ui'

/** As api/collections.ts takes them. */
const SET_TITLE_MAX = 60, SET_ABOUT_MAX = 160

/** Up to four of its laps, as one picture. */
export const Cover = (props: { of: Collection }) => {
  const four = props.of.items.slice(0, 4)
  return <span class={`col-cover n${four.length}`} data-theme="dark">{four.length ? four.map(({ post }) => <Pic key={post.id} post={post} />) : <Icon name="bookmark-simple" size={28} />}</span>
}

function Form(props: { of?: Collection; /** A new one gets this lap. */ postId?: string; close: () => void; onDone?: (c: Collection) => void }) {
  const { of, close } = props, [title, setTitle] = useState(of?.title ?? ''), [about, setAbout] = useState(of?.about ?? ''), [who, setWho] = useState<Visibility>(of?.visibility ?? 'private'), [error, say] = useState<string | null>(null), [sure, ask] = useState(false), key = useRef(requestKey()).current, began = useRef({ title: of?.title ?? '', about: of?.about ?? '', visibility: of?.visibility ?? 'private' as Visibility })
  const save = async (e: SubmitEvent) => {
    e.preventDefault()
    try {
      const d = { title, about, visibility: who }, c = await putCollection(of ? { ...d, id: of.id, was: began.current } : { ...d, key: key.of(d), ...(import.meta.env.VITE_ONLINE && props.postId ? { lap: props.postId } : {}) }) /* in one question: closed between the two, the collection was there without its lap (SRV-101) */
      if (props.postId) await collect(c.id, props.postId)
      key.forget()
      close()
      props.onDone?.(c)
    } catch (err) { began.current = learned(began.current, err); say(failed(err)) }
  }
  const remove = async () => {
    if (!sure) return ask(true)
    try { await removeCollection(of!.id); close(); location.hash = '#/me?saved' } catch (err) { say(failed(err)) }
  }
  return (
    <form class="col-form" onSubmit={save}>
      <label class="k-meta">Name<input value={title} maxLength={SET_TITLE_MAX} required autofocus onInput={(e) => setTitle(e.currentTarget.value)} autocomplete="off" /></label>
      <label class="k-meta">About<input value={about} maxLength={SET_ABOUT_MAX} onInput={(e) => setAbout(e.currentTarget.value)} autocomplete="off" /></label>
      <Segmented label="Who sees it" options={VISIBILITIES.map((v) => ({ value: v, label: WHO[v] }))} value={who} onChange={setWho} />
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <button type="submit" class="k-btn primary wide">{of ? 'Save' : 'Create'}</button>
      {of ? <button type="button" class="k-btn wide danger" onClick={() => void remove()} onBlur={() => ask(false)}>{sure ? 'Delete it for good?' : 'Delete collection'}</button> : null}
    </form>
  )
}
export const openCollectionForm = (o: { of?: Collection; postId?: string; onDone?: (c: Collection) => void } = {}): void =>
  void openSheet({ title: o.of ? 'Edit collection' : 'New collection', typed: true }, (close) => <Form {...o} close={close} />)

/** A new one, at once the laps to choose for it, and then its page: a sheet goes with the page it was opened on. */
export const newWithLaps = (): void => openCollectionForm({ onDone: (c) => setTimeout(() => { const at = location.hash; void openCollectionLaps(c).then(() => { if (location.hash === at) location.hash = `#/collection/${encodeURIComponent(c.id)}` }) }, 220) })

function Pick(props: { postId: string; handle: string; close: () => void }) {
  const { data } = useLive(() => collections(props.handle), [props.postId], COLLECTIONS)
  const flip = (c: Collection, on: boolean) => void collect(c.id, props.postId, on).catch((e) => toast(failed(e), { bad: true }))
  return (
    <div class="col-pick">
      <button type="button" class="k-row" onClick={() => { props.close(); setTimeout(() => openCollectionForm({ postId: props.postId, onDone: (c) => toast(`Added to ${c.title}`, { action: { label: 'Add more', run: () => void collectionOf(c.id).then(async (x) => { const at = location.hash; await openCollectionLaps(x); if (location.hash === at) location.hash = `#/collection/${encodeURIComponent(c.id)}` }, (e) => toast(failed(e), { bad: true })) } }) }), 200) }}>
        <span class="k-row-icon"><Icon name="plus" /></span><span class="k-row-what"><b>New collection</b></span></button>
      {data?.map((c) => {
        const on = c.items.some((i) => i.post.id === props.postId)
        return <button key={c.id} type="button" class="k-row" aria-pressed={on} onClick={() => flip(c, !on)}><Cover of={c} /><span class="k-row-what"><b>{c.title}</b><span class="k-meta">{plural(c.items.length, 'lap')} · {WHO[c.visibility]}</span></span><span class={`col-tick ${on ? 'on' : ''}`}>{on ? <Icon name="check" size={16} /> : null}</span></button>
      })}
    </div>
  )
}
/** Laps to put in: those I saved, or found by their driver or track; each in this collection or not (SRV-101): each had to be opened, and put in from under Send, six presses a lap. */
function Laps(props: { of: Collection; close: () => void }) {
  const [all, set] = useState<readonly LapPost[] | null>(null), [next, go] = useState<string | null>(null), [error, say] = useState<string | null>(null), [had, put] = useState<ReadonlySet<string>>(new Set(props.of.items.map((i) => i.post.id)))
  const more = (at?: string) => void api.saved(at).then((p) => { set((was) => [...was ?? [], ...p.items.filter((x) => !was?.some((y) => y.id === x.id))]); go(p.next) }, (e) => (at ? void toast(failed(e), { bad: true }) : say(failed(e))))
  useEffect(() => more(), [])
  const flip = (id: string) => {
    const on = !had.has(id), to = (on: boolean) => put((was) => { const now = new Set(was); if (on) now.add(id); else now.delete(id); return now })
    to(on)
    // Put back after a slip it has its note and its place again.
    collect(props.of.id, id, on, on ? props.of.items.find((i) => i.post.id === id)?.note : undefined).then(async () => { if (on && props.of.items.some((i) => i.post.id === id)) await orderLaps(props.of.id, props.of.items.map((i) => i.post.id)) }).catch((e) => { to(!on); toast(failed(e), { bad: true }) })
  }
  // Below them the newest of whom I follow: a coach's four pupils had each to be opened, and put in one by one.
  const [theirs, know] = useState<readonly LapPost[]>([])
  useEffect(() => { void api.feed(null, { scope: 'following' }).then((p) => know(p.items.filter((x) => !x.mine && !x.source)), () => {}) }, [])
  const row = (p: LapPost) => <LapRow key={p.id} post={p} who on={had.has(p.id)} onClick={() => flip(p.id)} />, new_ = theirs.filter((p) => !all?.some((x) => x.id === p.id))
  // Of a track that is looked for, the quickest first: the newest thirty of all that is there were offered, the quickest among them or not.
  const [best, lead] = useState<{ name: string; laps: readonly LapPost[] } | null>(null)
  const [q, find] = useState(''), [hits, hit] = useState<readonly LapPost[] | null>(null)
  useEffect(() => {
    const w = q.trim()
    hit(null)   // not the last words' laps under these
    lead(null)
    if (w.length < 2) return
    let on = true
    const t = setTimeout(() => void (async () => {
      void Promise.all([api.search(w.slice(0, 80)), api.me()]).then(async ([s, me]) => {
        const t = s.tracks[0]?.track, top = async (vehicleClass?: LapPost['vehicleClass']) => (t ? await api.leaderboard(t.id, vehicleClass ? { vehicleClass } : {}) : []), own = me?.vehicleClass ? await top(me.vehicleClass) : [], rows = own.length ? own : await top()
        if (on && t && rows.length) lead({ name: own.length ? `${t.name}, ${me!.vehicleClass}` : t.name, laps: rows.slice(0, 5).map((e) => e.post) })
      }).catch(() => {})
      const r = import.meta.env.VITE_ONLINE ? await reader({ text: w.slice(0, 80) }) : await withLaps(), of = r.posts.filter((p) => !r.muted(p.author.id) && [p.author.name, p.author.handle, p.track.name, p.caption].some((x) => matches(x, w))).sort((a, b) => b.createdAt - a.createdAt).slice(0, 30), whole = await lapsOf(of.map((p) => p.id), r)
      if (on) hit(of.flatMap((p) => whole.get(p.id) ?? []))
    })().catch((e) => { if (on) { hit([]); toast(failed(e), { bad: true }) } }), 250)
    return () => { on = false; clearTimeout(t) }
  }, [q])
  if (error) return <p class="soc-err" role="alert">{error}</p>
  const asks = q.trim().length > 1
  return <div aria-busy={asks ? !hits : !all}>
    <label class="pp-find"><Icon name="magnifying-glass" size={20} /><input type="search" placeholder="Driver or track" aria-label="Find a lap" autocomplete="off" value={q} onInput={(e) => find(e.currentTarget.value)} /></label>
    <p class="k-meta col-none" role="status">{asks ? hits && !hits.length ? 'No lap like that' : hits ? '' : 'Looking…' : all?.length ? 'Saved' : ''}</p>
    {asks && best ? <><p class="k-meta col-none">Quickest at {best.name}, one a driver</p>{best.laps.map(row)}{hits?.some((p) => !best.laps.some((x) => x.id === p.id)) ? <p class="k-meta col-none">The newest</p> : null}</> : null}
    {(asks ? hits?.filter((p) => !best?.laps.some((x) => x.id === p.id)) : all)?.map(row)}{next && !asks ? <button type="button" class="k-btn wide" onClick={() => more(next)}>Show more</button> : null}
    {!asks && all && new_.length ? <><p class="k-meta col-none">New from drivers you follow</p>{new_.map(row)}</> : null}
    <button type="button" class="k-btn primary big wide col-done" onClick={props.close}>{had.size ? `Done, ${plural(had.size, 'lap')}` : 'Done'}</button></div>
}
export const openCollectionLaps = (of: Collection): Promise<void> => openSheet({ title: 'Add laps', tall: 0.86 }, (close) => <Laps of={of} close={close} />)
/** Before one that only I see is sent: to whom it reaches it would be nothing. `go`: once it may be seen, and this was not put away meanwhile. */
function LetSee(props: { of: Collection; done: () => void }) {
  const { of } = props, [busy, wait] = useState(false)
  const pick = (v: Visibility) => { wait(true); putCollection({ id: of.id, title: of.title, about: of.about, visibility: v, was: { title: of.title, about: of.about, visibility: of.visibility } }).then(props.done, (e) => { wait(false); toast(failed(e), { bad: true }) }) }
  return <>
    <p class="k-meta">Only you see this collection. Whoever you send it to has to be among those who may see it. It stays so until you change it.</p>
    {([['followers', 'My followers', 'users', 'All of them can find it on your page, not only whom you send it to'], ['public', 'Everybody', 'eye', import.meta.env.VITE_ONLINE ? 'Anybody can find it; a whole club can be told of it' : 'Anybody can find it']] as const).map(([v, title, icon, line]) => <button key={v} type="button" class="k-row" disabled={busy} onClick={() => pick(v)}><span class="k-row-icon"><Icon name={icon} /></span><span class="k-row-what"><b>{title}</b><span class="k-meta">{line}</span></span></button>)}
  </>
}
export function openLetSee(of: Collection, go: () => void): void {
  let may = false, on = true
  void openSheet({ title: 'Who may see it?' }, (close) => <LetSee of={of} done={() => { if (on) { may = true; close() } }} />).then(() => { on = false; if (may) go() })
}
/** Which of my collections a lap is in. */
export function openCollect(postId: string): void {
  void api.me().then((me) => {
    if (!me) return void (location.hash = '#/me')
    void openSheet({ title: 'Add to a collection' }, (close) => <Pick postId={postId} handle={me.handle} close={close} />)
  }).catch((e) => toast(failed(e), { bad: true }))
}
