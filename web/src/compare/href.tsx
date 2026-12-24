// The way into the comparison from every other page (WEB-212): small, so that any page may import it.
import { Icon } from '../kit/Icon'
import type { LapPost } from '../social/contracts'
import { to } from '../social/routes'

/** The studio on this lap. With no other lap named it finds one: the reader's best of the class there, else the record, else the next driver's. */
export const compareHref = (postId: string, vs?: string | null): string => (vs ? to.compare(vs, postId) : to.compare(postId))

type Look = 'primary' | 'button' | 'chip' | 'icon' | 'media'
const CLASS: Record<Look, string> = { primary: 'k-btn primary big', button: 'k-btn', chip: 'k-chip', icon: 'k-icon-btn', media: 'k-icon-btn on-media' }
/** Compare, on any lap. `look`: the one filled button of a page, a quiet one, a chip, or an icon alone (`media`: over a picture). `vs`: against this lap. */
export function CompareButton(props: { post: Pick<LapPost, 'id' | 'mine'> & { author?: { name: string } }; vs?: string | null; look?: Look; label?: string; class?: string }) {
  const { post, look = 'button' } = props, bare = look === 'icon' || look === 'media', label = props.label ?? (post.mine || props.vs || bare ? 'Compare' : 'Compare with my lap')
  return (
    <a class={`${CLASS[look]} ${props.class ?? ''}`} href={compareHref(post.id, props.vs)} aria-label={bare ? `${label}${post.author ? `: ${post.author.name}'s lap` : ''}` : undefined} title={bare ? label : undefined}>
      <Icon name="square-split-horizontal" size={bare ? 24 : 20} />{bare ? null : label}
    </a>
  )
}
