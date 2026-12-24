// "Following" with nobody in it (WEB-213): who there is, to follow from here.
import { People, people } from '../community/cards/home'
import { Empty } from '../kit/controls'
import { useAsync } from './ui'

export default function NobodyYet(props: { onFollow: () => void }) {
  const r = useAsync(() => people(6), [])
  return <Empty title="Your grid is empty" line="Follow a few drivers and their laps show up here." icon="users">{r.data?.length ? <People people={r.data} onFollow={props.onFollow} /> : null}</Empty>
}
