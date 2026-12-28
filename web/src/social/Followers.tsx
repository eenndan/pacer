// Who follows one, by name (SRV-103): "4 Followers" on one's own page could not be pressed, and the names stood in Activity alone. Told to nobody else.
import { withCircle } from '../community/reader'
import { Avatar } from '../kit/Avatar'
import { openSheet } from '../kit/Sheet'
import './myTracks.css'
import { to } from './routes'
import { Failed, useAsync } from './ui'

/** `back`: whom one follows oneself. */
function List(props: { n?: number; back?: boolean; close: () => void }) {
  const d = useAsync(async () => { const r = await withCircle(); return r.people.filter((u) => u.id !== r.id && (props.back ? r.follows(r.id, u.id) : r.follows(u.id, r.id))) }, [])
  if (d.error) return <Failed line={d.error} retry={d.retry} />
  return !d.data ? <div class="k-skel" style={{ height: '160px' }} aria-hidden="true" /> : <><ul class="fol">{d.data.map((u) => <li key={u.id}><a href={to.user(u.handle)} onClick={props.close}><Avatar user={u} size={40} /><span><b>{u.name}</b><small class="k-meta">@{u.handle}</small></span></a></li>)}</ul>{(props.n ?? 0) > d.data.length ? <p class="k-meta">{d.data.length ? `The last ${d.data.length} of ${props.n}.` : 'No names to show.'}</p> : props.n === undefined && !d.data.length ? <p class="k-meta">Nobody yet</p> : null}</>
}
/** `n`: as many as the page counts; more than are known here are not all named. */
export const openFollowers = (n: number): void => void openSheet({ title: 'Who follows you' }, (close) => <><List n={n} close={close} /><h3 class="k-head fol-back">Whom you follow</h3><List back close={close} /></>)
export const openFollowed = (): void => void openSheet({ title: 'Whom you follow' }, (close) => <List back close={close} />)
