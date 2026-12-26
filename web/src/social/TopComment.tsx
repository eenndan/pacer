// The one comment of a post that says most, on Home's card (WEB-330): one that names a corner before one that names none, then the better liked,
// then the newer. Of nobody blocked (gistAt leaves them out) or muted. Its line's room is the card's (.fd-said).
import { gistAt } from '../community/api/places'
import { visible, whoReads } from '../community/reader'
import { useLive } from '../community/use'
import { Avatar } from '../kit/Avatar'
import { api } from './api'
import { askCorners } from './askCorners'
import type { Comment, LapPost } from './contracts'
import { cornerAt } from './CornersLater'
import './topComment.css'

const NAMED = /\b(?:C|(?:corner|turn) )(\d{1,2})\b/i
export function telling(all: readonly Comment[]): Comment | null {
  const says = (c: Comment) => Number(c.atM !== undefined || NAMED.test(c.text))
  return all.filter((c) => !c.replyTo).sort((a, b) => says(b) - says(a) || (b.likeCount ?? 0) - (a.likeCount ?? 0) || b.createdAt - a.createdAt)[0] ?? null
}
/** The corner it is about: of its place on the lap, else the one its words name. */
async function cornerOf(post: LapPost, c: Comment): Promise<number | null> {
  const said = NAMED.exec(c.text)
  if (c.atM === undefined) return said ? Number(said[1]) : null
  const [a, t] = await Promise.all([api.telemetry(post.id), api.track(post.track.id)]), { corners } = await askCorners({ a, b: null, outline: t.track.outline })
  return cornerAt(corners, c.atM / post.trace.lengthM, post.trace.lengthM)?.n ?? null
}
async function load(post: LapPost): Promise<{ c: Comment; n: number | null } | 'none'> {
  const [all, r] = await Promise.all([gistAt(post.id), whoReads()]), c = telling(all.items.filter((x) => visible(r, { by: x.author.id })))
  return c ? { c, n: await cornerOf(post, c).catch(() => null) } : 'none'
}

export default function TopComment(props: { post: LapPost; open: (id: string) => void }) {
  const { data, error } = useLive(() => load(props.post), [props.post.id], ['comments'])
  if (error || data === 'none') return <i hidden />
  if (!data) return null
  const { c, n } = data
  return (
    <button type="button" class="tc" aria-haspopup="dialog" aria-label={`${c.author.name}${n ? ` about corner ${n}` : ''}: ${c.text}`} onClick={() => props.open(c.id)}>
      <Avatar user={c.author} size={22} />{n ? <span class="tc-at">C{n}</span> : null}<span class="tc-line"><b>{c.author.name}</b> {c.text}</span>
    </button>
  )
}
