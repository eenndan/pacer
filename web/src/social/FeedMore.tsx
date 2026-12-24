// What else can be done with a post, behind its three dots (WEB-213).
import { Icon } from '../kit/Icon'
import { SheetRow, openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { compareHref } from '../compare/href'
import type { LapPost } from './contracts'
import { refreshFeed } from './kept'
import { to } from './routes'

const copy = (id: string) => navigator.clipboard.writeText(new URL(to.lap(id), location.href).href).then(() => import('./linkWords').then((m) => m.copiedOf({ kind: 'lap', postId: id })), () => toast("The link couldn't be copied.", { bad: true }))
const Rows = ({ post, close }: { post: LapPost; close: () => void }) => (
  <>
    <SheetRow icon={<Icon name="film-slate" />} title="Watch from this lap" href={to.watch(post.id)} />
    <SheetRow icon={<Icon name="square-split-horizontal" />} title="Compare" href={compareHref(post.id)} />
    <SheetRow icon={<Icon name="chart-line" />} title="Open in analysis" href={to.study(post.id)} />
    <SheetRow icon={<Icon name="flag-checkered" />} title={`Leaderboard of ${post.track.name}`} href={to.track(post.track.id)} />
    <SheetRow icon={<Icon name="link-simple" />} title="Copy link" onClick={() => { close(); void copy(post.id) }} />
  </>
)
export const openMine = (post: LapPost) => openSheet({ title: 'Your post' }, (close) => (
  <><Rows post={post} close={close} /><SheetRow icon={<Icon name="pencil-simple" />} title="Edit, audience, delete" href={to.lap(post.id)} /></>
))
export const openMore = (post: LapPost, from: HTMLElement) => openSheet({ title: post.author.name }, (close) => (
  <><Rows post={post} close={close} /><SheetRow icon={<Icon name="eye-slash" />} title="Mute, block or report" onClick={() => {
    close()
    setTimeout(() => void import('./Moderate').then((m) => m.openModeration(from, { user: post.author, post }, refreshFeed)), 220)
  }} /></>
))
