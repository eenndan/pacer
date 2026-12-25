// The way into the comparison from every other page (WEB-212): small, so that any page may import it.
import { Icon } from '../kit/Icon'
import type { LapPost } from '../social/contracts'
import { to } from '../social/routes'

/** The studio on this lap. With no other lap named it finds one: the reader's best of the class there, else the record, else the next driver's. */
export const compareHref = (postId: string, vs?: string | null): string => (vs ? to.compare(vs, postId) : to.compare(postId))

/** Somebody's lap with the reader's own beside it: theirs is the reference, so that the page says where the reader loses time (SRV-32). */
export const againstMine = (post: Pick<LapPost, 'id' | 'mine'>, mine?: string | null): string => (mine && !post.mine ? compareHref(mine, post.id) : compareHref(post.id, mine))

type Look = 'primary' | 'button' | 'chip' | 'icon' | 'media'
const CLASS: Record<Look, string> = { primary: 'k-btn primary big', button: 'k-btn', chip: 'k-chip', icon: 'k-icon-btn', media: 'k-icon-btn on-media' }
/** Compare, on any lap. `look`: the one filled button of a page, a quiet one, a chip, or an icon alone (`media`: over a picture). `vs`: against this lap; `own`: against this one of the reader's. */
export function CompareButton(props: { post: Pick<LapPost, 'id' | 'mine'> & { author?: { name: string } }; vs?: string | null; own?: string | null; look?: Look; label?: string; class?: string }) {
  const { post, look = 'button' } = props, bare = look === 'icon' || look === 'media', label = props.label ?? (post.mine || props.vs || props.own || bare ? 'Compare' : 'Compare with my lap')
  return (
    <a class={`${CLASS[look]} ${props.class ?? ''}`} href={props.own ? againstMine(post, props.own) : compareHref(post.id, props.vs)} aria-label={bare ? `${label}${post.author ? `: ${post.author.name}'s lap` : ''}` : undefined} title={bare ? label : undefined}>
      <Icon name="square-split-horizontal" size={bare ? 24 : 20} />{bare ? null : label}
    </a>
  )
}
