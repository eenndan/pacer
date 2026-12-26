// A collection (WEB-216; community.md §4.10): laps under a name, each with its owner's note. Any two to four of one track open side by side.
import { useState } from 'preact/hooks'
import { openSend } from '../community/send'
import { collect, collectionOf, COLLECTIONS } from '../community/api/collections'
import type { Collection } from '../community/types'
import { Shot } from '../community/Shot'
import { useLive } from '../community/use'
import { MAX_LAPS } from '../compare/types'
import { Avatar } from '../kit/Avatar'
import { Empty } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { openCollectionForm, openCollectionLaps } from '../social/Collect'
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
  const run = (f: Promise<unknown>) => void f.then(props.close, (e) => toast(failed(e), { bad: true }))
  return (
    <form class="col-form" onSubmit={(e) => { e.preventDefault(); run(collect(props.of.id, props.post.id, true, text)) }}>
      <label class="k-meta">Note<input value={text} maxLength={NOTE_MAX} autofocus onInput={(e) => set(e.currentTarget.value)} autocomplete="off" /></label>
      <button type="submit" class="k-btn primary wide">Save note</button>
      <button type="button" class="k-btn wide danger" onClick={() => run(collect(props.of.id, props.post.id, false))}>Remove from collection</button>
    </form>
  )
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
  const can = firstTwo(c).length > 1
  return (
    <div class="cln">
      <header class="cln-head" data-theme="dark">
        {c.items.length ? <span class="cln-art">{c.items.slice(0, 5).map(({ post }) => <span key={post.id}><Shot post={post} ratio="4:5" /></span>)}</span> : null}
        <div class="cln-id">
          <Heading title={c.title} class="k-title" />
          {c.about ? <p>{c.about}</p> : null}
          <p class="cln-by"><a href={to.user(c.owner.handle)}><Avatar user={c.owner} size={28} /><b>{c.mine ? 'You' : c.owner.name}</b></a><span class="k-meta">{plural(c.items.length, 'lap')}{c.mine ? ` · ${WHO[c.visibility]}` : ''}</span>{c.sample ? <span class="k-chip tag">Sample</span> : null}</p>
        </div>
      </header>
      <div class="cln-acts">
        {can ? <button type="button" class={`k-btn ${picked ? '' : 'primary'}`} aria-pressed={!!picked} onClick={() => pick(picked ? null : firstTwo(c))}><Icon name="square-split-horizontal" size={20} />{picked ? 'Cancel' : 'Compare'}</button> : null}
        <button type="button" class="k-btn" onClick={(e) => (c.mine && c.visibility === 'private' ? toast('Only you see this collection', { action: { label: 'Let others see it', run: () => openCollectionForm({ of: c }) } }) : void openSend({ kind: 'collection', id }, e.currentTarget))}><Icon name="paper-plane-tilt" size={20} />Send</button>
        {c.mine ? <button type="button" class="k-icon-btn" aria-label="Add laps" title="Add laps" onClick={() => openCollectionLaps(c)}><Icon name="plus" size={20} /></button> : null}
        {c.mine ? <button type="button" class="k-icon-btn" aria-label="Edit collection" onClick={() => openCollectionForm({ of: c })}><Icon name="pencil-simple" size={20} /></button> : null}
      </div>
      {c.items.length ? (
        <Grid label="Laps" class={`cln-grid ${c.items.length < 4 ? 'few' : ''}`}>
          {c.items.map(({ post, note }) => {
            const at = picked?.indexOf(post.id) ?? -1, other = !!track && post.track.id !== track
            return (
              <div key={post.id} class="cln-item">
                {picked ? (
                  <button type="button" class={`pt cln-pick ${at >= 0 ? 'on' : ''}`} aria-pressed={at >= 0} disabled={other} aria-label={`${post.author.name}, ${post.track.name}`} onClick={() => flip(post)}>
                    <Pic post={post} /><span class="cln-n">{at >= 0 ? at + 1 : ''}</span></button>
                ) : <Tile post={post} by />}
                <span class="cln-note"><span>{note ?? post.author.name}</span>
                  {c.mine && !picked ? <button type="button" class="k-icon-btn" aria-label={`Note on ${post.author.name}'s lap`} onClick={() => void openSheet({ title: 'Lap in this collection' }, (close) => <Note of={c} post={post} note={note} close={close} />)}><Icon name="dots-three" size={20} /></button> : null}</span>
              </div>
            )
          })}
        </Grid>
      ) : <Empty icon="bookmark-simple" title="No laps in it yet" action={c.mine ? { label: 'Add saved laps', onClick: () => openCollectionLaps(c) } : undefined} />}
      {picked ? (
        <div class="cln-bar">{picked.length < 2 ? <span class="k-btn big wide" aria-disabled="true">Pick {2 - picked.length} more</span>
          : <a class="k-btn primary big wide" href={to.compare(...picked)}>Compare {picked.length} laps</a>}</div>
      ) : null}
    </div>
  )
}
