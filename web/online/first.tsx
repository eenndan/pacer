// What somebody brand new is offered where there is nothing yet (SRV-16): a friend to invite, the demo to try, and a road to look at while no lap was shared.
import { TrackArt, type ArtLine } from '../src/kit/TrackArt'
import { toast } from '../src/kit/toast'
import './first.css'

const lost = (e: unknown): void => { console.error(e); toast("That didn't load. Try again", { bad: true }) }
/** `club`: into it. Otherwise to one's own page. `title`: as the button that was pressed. */
export const invite = (club?: { id: string; name: string }, title?: string): void => void import('./invite').then((m) => m.openInvite(club, title), lost)
export const Invite = (props: { main?: boolean; small?: boolean }) => <button type="button" class={`k-btn ${props.main ? 'primary' : ''} ${props.small ? 'small' : ''}`} onClick={() => invite()}>Invite a friend</button>
export const tryDemo = (): void => document.querySelector<HTMLElement>('#demo')?.click()
export const Demo = () => <button type="button" class="k-btn" onClick={tryDemo}>Try the demo</button>
/** Nobody to choose: not that the name was wrong. */
export const Nobody = (props: { asked: string; class?: string }) => (props.asked.trim() ? <p class={`k-meta ${props.class ?? ''}`}>Nobody by that name.</p> : <div class="on-nobody"><p class="k-meta">Your friends aren't here yet.</p><Invite main /></div>)

/** A road that is nowhere: a circle, bent. */
const ROAD: ArtLine = (() => {
  const x: number[] = [], y: number[] = [], speed: number[] = []
  for (let i = 0; i <= 240; i++) {
    const a = (i / 240) * 2 * Math.PI, r = 100 + 26 * Math.sin(2 * a + 0.6) + 19 * Math.sin(3 * a + 1.9) + 9 * Math.cos(5 * a)
    x.push(1.5 * r * Math.cos(a)); y.push(r * Math.sin(a)); speed.push(20 + 9 * Math.sin(3 * a + 0.4) + 5 * Math.cos(5 * a))
  }
  return { x, y, speed }
})()
export const Road = () => <span class="on-road" aria-hidden="true"><TrackArt line={ROAD} foot={0.35} zoom={1.05} /></span>
