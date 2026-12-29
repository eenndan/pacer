// The sheets of the navigation (WEB-203): what can be added or posted, and what is chosen once.
import { store } from '../app/store'
import { asMe } from '../community/asMe'
import { useCouple } from '../community/couple'
import { Duo, Shot } from '../community/Shot'
import { Icon } from '../kit/Icon'
import { openSheet, SheetRow } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { chooseLapFile } from './openFile'
import './create.css'
import { Dusk } from './First'
import { demoHere } from './shareFirst'
import { hasRecordings } from './hasRecordings'
import { ownLap } from './ownLap'
import { to } from './routes'
import { shareALap } from './shareALap'

const lost = (e: unknown) => { console.error(e); toast("That didn't load. Try again.", { bad: true }) }

/** What can be made, as pictures of it: a video, a lap, two laps. */
function Make(props: { lap: string; onVideo: () => void; onLap: () => void }) {
  const two = useCouple()
  return (
    <div class="crt" data-theme="dark">
      <button type="button" class="crt-tile wide" onClick={props.onVideo}><Dusk /><span><b>Add video</b>A GoPro with GPS, or a lap timer's file</span><i><Icon name="plus" size={28} /></i></button>
      <button type="button" class="crt-tile" onClick={props.onLap}><Shot post={two?.[0]} ratio="4:5" /><span><b>Post a lap</b>{props.lap}</span></button>
      <a class="crt-tile" href="#/compare"><Duo a={two?.[0]} b={two?.[1]} ratio="4:5" /><span><b>Compare</b>Two laps, side by side</span></a>
    </div>
  )
}
export function openCreate(): void {
  const s = store.get().session, laps = s && !s.videoOnly ? s.laps.filter((l) => l.valid).length : 0
  // The share sheet gives the focus back to a button that is there.
  const from = () => document.querySelector<HTMLElement>('#nav .create')!
  const post = (whole: boolean) => void import('./ShareSheet').then((m) => m.openShareSheet(from(), whole)).catch(lost)
  void openSheet({ title: 'Create' }, (close) => {
    // A file dialog opens only within the press itself: first that, then the sheet goes.
    const row = (run: () => void) => () => { run(); close() }
    return (
      <>
        <Make lap={laps ? `From ${s!.track.name ?? s!.name}` : 'From a recording'} onVideo={row(() => dispatchEvent(new Event('pacer:add')))} onLap={row(() => (laps ? post(false) : shareALap()))} />
        {laps > 1 ? <SheetRow icon={<Icon name="rows" />} title="Post the whole session" line={`${laps} laps`} onClick={row(() => post(true))} /> : null}
        <SheetRow icon={<Icon name="plus-circle" />} title="Add to your story" onClick={row(() => setTimeout(() => void asMe(from(), () => import('../stories/AddStory').then((m) => m.openAddStory())).catch(lost), 220))} />
        {/* Three of three coaches looked for it here (SRV-101); it was under Me, Saved. */}
        <SheetRow icon={<Icon name="bookmark-simple" />} title="Put laps together" line="A collection, for you or for others" onClick={row(() => setTimeout(() => void asMe(from(), () => import('./Collect').then((m) => m.newWithLaps())).catch(lost), 220))} />
        <SheetRow icon={<Icon name="file-arrow-up" />} title="Open a lap file" line="From a friend" onClick={row(chooseLapFile)} />
        {hasRecordings() ? null : <SheetRow icon={<Icon name="info" />} title="What do I need?" line="For a lap of your own. It is free" onClick={row(() => setTimeout(ownLap, 220))} />}
        {demoHere() ? <SheetRow icon={<Icon name="gauge" />} title="Try the demo" line="A made-up session" onClick={row(() => document.querySelector<HTMLElement>('#demo')?.click())} /> : null}
      </>
    )
  })
}

/** The one menu: the pages that no tab leads to. What is a tab of Me, or a line of Settings, is not here again. */
export function openMore(): void {
  void openSheet({ title: 'More' }, (close) => (
    <>
      <SheetRow icon={<Icon name="folder-open" />} title="Library" line="Your recordings" href="#/library" />
      <SheetRow icon={<Icon name="calendar-blank" />} title="Days" line="Track days, and who was there" href="#/days" />
      {/* Whoever runs one looked for it here and went round (SRV-101); on one's own page "Find a club" stood over one's laps. */}
      <SheetRow icon={<Icon name="users" />} title="Clubs" line="Yours, and others to join" href="#/clubs" />
      <SheetRow icon={<Icon name="chat-circle-dots" />} title="Reviews" line="Asked of you, and your own" href={to.reviews()} />
      {/* A phone that never had a recording has "Add video" for Create, and there was no other way to these but by Me (SRV-98). */}
      <SheetRow icon={<Icon name="bookmark-simple" />} title="Collections" line="Laps put together, and those you saved" href="#/me?saved" />
      <SheetRow icon={<Icon name="flag-checkered" />} title="Duels" href={to.duels()} />
      <SheetRow icon={<Icon name="trophy" />} title="Season" line="Your year in a few pictures" href={to.recap(String(new Date().getFullYear()))} />
      <SheetRow icon={<Icon name="gear-six" />} title="Settings" href="#/me?privacy" />
      <SheetRow icon={<Icon name="info" />} title="About and your data" href="#/about" />
      {store.get().session ? <SheetRow icon={<Icon name="keyboard" />} title="Shortcuts" onClick={() => { close(); location.hash = '#/analyse'; void import('../app/ShortcutCard').then((m) => m.openCard(document.querySelector<HTMLElement>('#nav .more')!)).catch(lost) }} /> : null}
    </>
  ))
}
