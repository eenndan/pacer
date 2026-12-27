// What else can be done with a post, behind its three dots (WEB-213).
import { Icon } from '../kit/Icon'
import { SheetRow, openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { compareHref } from '../compare/href'
import type { LapPost } from './contracts'
import { refreshFeed } from './kept'
import './lapPage.css'   // the sheet's own look (.lp-own)
import { to } from './routes'
import { Later } from './ui'

const copy = (id: string) => navigator.clipboard.writeText(new URL(to.lap(id), location.href).href).then(() => import('./linkOf').then((m) => m.copiedOf({ kind: 'lap', postId: id })), () => toast("The link couldn't be copied.", { bad: true }))
const Rows = ({ post, close }: { post: LapPost; close: () => void }) => (
  <>
    <SheetRow icon={<Icon name="film-slate" />} title="Watch from this lap" href={to.watch(post.id)} />
    <SheetRow icon={<Icon name="square-split-horizontal" />} title="Compare" href={compareHref(post.id)} />
    <SheetRow icon={<Icon name="chart-line" />} title="Telemetry" href={to.study(post.id)} />
    <SheetRow icon={<Icon name="flag-checkered" />} title={`Leaderboard of ${post.track.name}`} href={to.track(post.track.id)} />
    <SheetRow icon={<Icon name="link-simple" />} title="Copy link" onClick={() => { close(); void copy(post.id) }} />
  </>
)
/** What is done with one's own is done here: a row for it led to the lap's page, where its menu had to be found again (SRV-101). */
export const openMine = (post: LapPost, onChange: () => void) => openSheet({ title: 'Your lap', class: 'lp-own soc' }, (close) => (
  <><Later load={() => import('./OwnMenu')} with={{ post, onChange, onGone: close, whole: !!post.session }} /><div class="soc-acts"><SheetRow icon={<Icon name="link-simple" />} title="Copy link" onClick={() => { close(); void copy(post.id) }} /></div></>
))
export const openMore = (post: LapPost, from: HTMLElement) => openSheet({ title: post.author.name }, (close) => (
  <><Rows post={post} close={close} /><SheetRow icon={<Icon name="eye-slash" />} title="Mute, block or report" onClick={() => {
    close()
    setTimeout(() => void import('./Moderate').then((m) => m.openModeration(from, { user: post.author, post }, refreshFeed)), 220)
  }} /></>
))
