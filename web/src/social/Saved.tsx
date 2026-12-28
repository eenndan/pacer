// Saved, on Me: my collections, the laps being studied (WEB-120), then the shelf itself (WEB-107): every lap I saved.
import { useState } from 'preact/hooks'
import { collections, COLLECTIONS } from '../community/api/collections'
import { useLive } from '../community/use'
import { Empty } from '../kit/controls'
import { LapTime } from '../kit/marks'
import { api } from './api'
import { CollectionCard, NewCollection } from './CollectionList'
import { standing } from './gone'
import { More } from './grow'
import { to } from './routes'
import './saved.css'
import { Grid, Pic, Tile, Waiting } from './Tile'
import { Failed, useAsync, whose } from './ui'

export default function Saved(props: { handle: string }) {
  const sets = useLive(() => collections(props.handle), [props.handle], COLLECTIONS), study = useAsync(() => api.lessons(), []), laps = useAsync(() => api.saved(), []), [busy, wait] = useState(false)
  const more = () => {
    const { next } = laps.data!
    if (busy || !next) return
    wait(true)
    standing(() => api.saved(next)).then((q) => laps.set((was) => { const had = new Set(was.items.map((p) => p.id)); return { items: [...was.items, ...q.items.filter((p) => !had.has(p.id))], next: q.next } }), () => {}).finally(() => wait(false))
  }
  if (laps.error) return <Failed line={laps.error} retry={laps.retry} />
  // Without one yet, the laps come first (SRV-101): an empty album filled a phone, and the lap just saved lay below it.
  const albums = (
    <section aria-labelledby="sv-c"><h2 class="k-head" id="sv-c">Collections</h2>
      <div class="col-list"><NewCollection />{sets.data?.map((c) => <CollectionCard key={c.id} of={c} />)}</div></section>
  )
  return (
    <div class="sv">
      {sets.data?.length ? albums : null}
      {study.data?.items.length ? (
        <section aria-labelledby="sv-s"><h2 class="k-head" id="sv-s">Studying</h2>
          <div class="sv-study">
            {study.data.items.map(({ post, tried, of }) => (
              <a key={post.id} href={to.learn(post.id)}><span class="sv-art"><Pic post={post} ratio="1:1" /></span><LapTime s={post.lapTimeS} size="m" /><span class="k-meta">{post.author.name}</span>
                <span class="sv-bar" role="img" aria-label={`${tried.length} of ${of} corners tried`}><i style={{ width: `${(100 * tried.length) / Math.max(1, of)}%` }} /></span><span class="k-meta">{tried.length} of {of} corners</span></a>
            ))}
          </div></section>
      ) : null}
      <section aria-labelledby="sv-a"><h2 class="k-head" id="sv-a">All saved</h2>
        {!laps.data || !(sets.data || sets.error) ? <Waiting n={6} /> : laps.data.items.length ? <><Grid label="Saved laps">{laps.data.items.map((p) => <Tile key={p.id} post={p} by under={whose(p)} />)}</Grid>{laps.data.next ? <More more={more} /> : null}</>
          : <Empty icon="bookmark-simple" title="Nothing saved yet" action={{ label: 'Find laps', href: '#/explore' }} />}</section>
      {(sets.data || sets.error) && !sets.data?.length ? albums : null}
    </div>
  )
}
