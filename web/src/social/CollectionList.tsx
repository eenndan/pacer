// Collections as albums (WEB-216): on Saved, on a driver's page and in Explore.
import type { Collection } from '../community/types'
import { Icon } from '../kit/Icon'
import { Cover, openCollectionForm } from './Collect'
import { to } from './routes'
import { WHO, plural } from './ui'

export const CollectionCard = (props: { of: Collection; by?: boolean }) => (
  <a class="col-card" href={to.collection(props.of.id)}><Cover of={props.of} /><b>{props.of.title}</b>
    <span class="k-meta">{plural(props.of.items.length, 'lap')} · {props.by ? (props.of.mine ? 'You' : props.of.owner.name) : WHO[props.of.visibility]}</span></a>
)
export const NewCollection = () => <button type="button" class="col-card" onClick={() => openCollectionForm({ onDone: (c) => (location.hash = to.collection(c.id)) })}><span class="col-cover n0"><Icon name="plus" size={28} /></span><b>New collection</b></button>
