// Collections as albums (WEB-216): on Saved, on a driver's page and in Explore.
import { shelf } from '../community/api/collections'
import type { Collection, ShelfPage } from '../community/types'
import { Icon } from '../kit/Icon'
import { Cover, openCollectionForm } from './Collect'
import { Rest, usePages } from './pages'
import { to } from './routes'
import { WHO, plural } from './ui'

export const CollectionCard = (props: { of: Collection; by?: boolean }) => (
  <a class="col-card" href={to.collection(props.of.id)}><Cover of={props.of} /><b>{props.of.title}</b>
    <span class="k-meta">{plural(props.of.of ?? props.of.items.length, 'lap')} · {props.by ? (props.of.mine ? 'You' : props.of.owner.name) : WHO[props.of.visibility]}</span></a>
)
export const NewCollection = () => <button type="button" class="col-card" onClick={() => openCollectionForm({ onDone: (c) => (location.hash = to.collection(c.id)) })}><span class="col-cover n0"><Icon name="plus" size={28} /></span><b>New collection</b></button>

/** Everyone's in a row, or those with `q` in them; more of them once one has gone along it: under the row all pages came one after another, to a phone that shows two (SRV-99.38). `first`: the first page, where that is there already. */
export function Shelf(props: { id: string; class?: string; head?: string; q?: string; first?: ShelfPage; others?: boolean }) {
  const { q = '', first } = props, all = usePages(`shelf ${q}`, async (at) => (!at && first) || shelf(q, at), (c: Collection) => c.id), list = all.data?.items.filter((c) => !props.others || !c.mine) ?? []
  return list.length ? <section class={props.class} aria-labelledby={props.id}><h2 class={props.head} id={props.id}>Collections</h2><div class="col-shelf">{list.map((c) => <CollectionCard key={c.id} of={c} by />)}<Rest of={all} /></div></section> : null
}
