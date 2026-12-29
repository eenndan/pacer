// A collection (WEB-216; community.md §4.10): laps under a name, each with its owner's note. Any two to four of one track open side by side.
import { useState } from 'preact/hooks'
import { asMe } from '../community/asMe'
import { openSend } from '../community/send'
import { collect, collectionOf, COLLECTIONS, looked, orderLaps } from '../community/api/collections'
import type { Collection } from '../community/types'
import { Shot } from '../community/Shot'
import { useLive } from '../community/use'
import { MAX_LAPS } from '../compare/types'
import { Avatar } from '../kit/Avatar'
import { Empty } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { ago } from '../kit/time'
import { toast } from '../kit/toast'
import { openCollectionForm, openCollectionLaps, openLetSee } from '../social/Collect'
import type { LapPost } from '../social/contracts'
import { to } from '../social/routes'
import { Grid, Pic, Tile, Waiting } from '../social/Tile'
import { NotHere } from '../social/NotHere'
import { Heading, WHO, failed, plural } from '../social/ui'
import type { PageProps } from './index'
import './collection.css'

/** As api/collections.ts takes it. */
const NOTE_MAX = 140

function Note(props: { of: Collection; post: LapPost; note?: string; close: () => void }) {
  const [text, set] = useState(props.note ?? '')
  const all = props.of.items.map((i) => i.post.id), n = all.indexOf(props.post.id)
  const move = (to_: number) => { const now = all.filter((x) => x !== props.post.id); now.splice(to_, 0, props.post.id); return orderLaps(props.of.id, now) }
  // What was typed goes along; what was not touched is not written over what another device has.
  const moved = (to_: number) => run((text === (props.note ?? '') ? Promise.resolve() : collect(props.of.id, props.post.id, true, text)).then(() => move(to_)))
  const run = (f: Promise<unknown>) => void f.then(props.close, (e) => toast(failed(e), { bad: true }))
  return (
    <form class="col-form" onSubmit={(e) => { e.preventDefault(); run(collect(props.of.id, props.post.id, true, text)) }}>
      <label class="k-meta">What to look at<input value={text} maxLength={NOTE_MAX} autofocus onInput={(e) => set(e.currentTarget.value)} autocomplete="off" /></label>
      <button type="submit" class="k-btn primary wide">Save note</button>
      {all.length > 1 ? <div class="cln-move">{n > 0 ? <><button type="button" class="k-btn" onClick={() => moved(0)}>Put it first</button><button type="button" class="k-btn" onClick={() => moved(n - 1)}>One up</button></> : null}{n < all.length - 1 ? <button type="button" class="k-btn" onClick={() => moved(n + 1)}>One down</button> : null}</div> : null}
      <button type="button" class="k-btn wide danger" onClick={() => run(collect(props.of.id, props.post.id, false))}>Remove from collection</button>
    </form>
  )
}

/** Who looked, by their own word: to press it is to say so, and nothing is noted of who does not (SRV-98.25). */
function Looked({ c }: { c: Collection }) {
  const [busy, wait] = useState(false), first = c.owner.name.split(' ')[0]
  const say = (from: HTMLElement) => void asMe(from, () => { wait(true); return looked(c.id, !c.looked).catch((e: unknown) => toast(failed(e), { bad: true })).finally(() => wait(false)) })
  if (!c.mine) return <div class="cln-looked"><button type="button" class="k-btn" aria-pressed={!!c.looked} disabled={busy} onClick={(e) => say(e.currentTarget)}><Icon name="check" size={20} />{c.looked ? 'You said you looked at it' : 'I looked at it'}</button><p class="k-meta">{c.looked ? `${first} sees that, and nobody else. Press again to take it back.` : `Tells ${first}, and nobody else.`}</p></div>
  if (c.visibility === 'private') return null
  return <section class="cln-looked" aria-labelledby="cln-who"><h2 id="cln-who">Who says they looked at it</h2>{c.lookers?.length ? <ul>{c.lookers.map(({ user, at }) => <li key={user.id}><a href={to.user(user.handle)}><Avatar user={user} size={28} /><b>{user.name}</b></a><span class="k-meta">{ago(at)}</span></li>)}</ul> : <p class="k-meta">Nobody yet. There is a button for it on this page; that somebody only opened it, you are not told.</p>}</section>
}

/** The two to begin with: the first two of the track that has the most of them. */
function firstTwo(c: Collection): string[] {
  const n = new Map<string, LapPost[]>()
  for (const { post } of c.items) n.set(post.track.id, [...n.get(post.track.id) ?? [], post])
  return ([...n.values()].sort((a, b) => b.length - a.length)[0] ?? []).slice(0, 2).map((p) => p.id)
}

export default function CollectionPage({ args }: PageProps) {
  const id = args[0]!, { data: c, error, retry } = useLive(() => collectionOf(id), [id], COLLECTIONS), [picked, pick] = useState<string[] | null>(null)
  if (error) return <NotHere title={error} label="Explore laps" href="#/explore" retry={retry} />
  if (!c) return <div class="cln"><Waiting /></div>
  const track = picked?.length ? c.items.find((i) => i.post.id === picked[0])?.post.track.id : null
  const flip = (p: LapPost) => pick((was) => {
    const now = was ?? []
    if (now.includes(p.id)) return now.filter((x) => x !== p.id)
    if (now.length === MAX_LAPS) { toast(`Up to ${MAX_LAPS} laps at once`); return now }
    return [...now, p.id]
  })
  const can = firstTwo(c).length > 1, edit = (post: LapPost, note?: string) => void openSheet({ title: 'Lap in this collection', typed: true }, (close) => <Note of={c} post={post} note={note} close={close} />)
  return (
    <div class="cln">
      <header class="cln-head" data-theme="dark">
        {c.items.length ? <span class="cln-art">{c.items.slice(0, 5).map(({ post }) => <span key={post.id}><Shot post={post} ratio="4:5" /></span>)}</span> : null}
        <div class="cln-id">
          <Heading title={c.title} class="k-title" />
          {c.about ? <p>{c.about}</p> : null}{c.items.length > 1 && !c.mine && !c.sample ? <p class="k-meta">In the order {c.owner.name.split(' ')[0]} put them</p> : null}
          <p class="cln-by"><a href={to.user(c.owner.handle)}><Avatar user={c.owner} size={28} /><b>{c.mine ? 'You' : c.owner.name}</b></a><span class="k-meta">{plural(c.items.length, 'lap')}{c.mine ? ` · ${WHO[c.visibility]}` : ''}</span>{c.sample ? <span class="k-chip tag">Sample</span> : null}</p>
        </div>
      </header>
      <div class="cln-acts">
        {can ? <button type="button" class={`k-btn ${picked ? '' : 'primary'}`} aria-pressed={!!picked} onClick={() => pick(picked ? null : firstTwo(c))}><Icon name="square-split-horizontal" size={20} />{picked ? 'Cancel' : 'Compare'}</button> : null}
        <button type="button" class="k-btn" onClick={(e) => { const from = e.currentTarget, go = () => void openSend({ kind: 'collection', id }, from); if (c.mine && c.visibility === 'private') openLetSee(c, go); else go() }}><Icon name="paper-plane-tilt" size={20} />Send</button>
        {c.mine ? <button type="button" class="k-icon-btn" aria-label="Add laps" title="Add laps" onClick={() => void openCollectionLaps(c)}><Icon name="plus" size={20} /></button> : null}
        {c.mine ? <button type="button" class="k-icon-btn" aria-label="Edit collection" onClick={() => openCollectionForm({ of: c })}><Icon name="pencil-simple" size={20} /></button> : null}
      </div>
      {c.items.length ? (
        <Grid label="Laps" class={`cln-grid ${c.items.length < 4 ? 'few' : ''}`}>
          {c.items.map(({ post, note }) => {
            const at = picked?.indexOf(post.id) ?? -1, nth = c.items.length > 1 ? `${c.items.findIndex((i) => i.post.id === post.id) + 1}. ` : '', other = !!track && post.track.id !== track
            return (
              <div key={post.id} class="cln-item">
                <span class="cln-note"><span><b>{nth}{post.author.name}</b>{note ? ` ${note}` : ''}{!note && c.mine && !picked ? <button type="button" class="cln-say" onClick={() => edit(post)}>Say what to look at</button> : null}</span>
                  {c.mine && !picked ? <button type="button" class="k-icon-btn" aria-label={`Note and place of ${post.author.name}'s lap`} onClick={() => edit(post, note)}><Icon name="dots-three" size={20} /></button> : null}</span>
                {picked ? (
                  <button type="button" class={`pt cln-pick ${at >= 0 ? 'on' : ''}`} aria-pressed={at >= 0} disabled={other} aria-label={`${post.author.name}, ${post.track.name}`} onClick={() => flip(post)}>
                    <Pic post={post} /><span class="cln-n">{at >= 0 ? at + 1 : ''}</span></button>
                ) : <Tile post={post} by />}
              </div>
            )
          })}
        </Grid>
      ) : <Empty icon="bookmark-simple" title="No laps in it yet" action={c.mine ? { label: 'Add laps', onClick: () => void openCollectionLaps(c) } : undefined} />}
      {import.meta.env.VITE_ONLINE && (c.items.length || c.looked) && !picked ? <Looked c={c} /> : null}
      {picked ? (
        <div class="cln-bar">{picked.length < 2 ? <span class="k-btn big wide" aria-disabled="true">Pick {2 - picked.length} more</span>
          : <a class="k-btn primary big wide" href={to.compare(...picked)}>Compare {picked.length} laps</a>}</div>
      ) : null}
    </div>
  )
}
