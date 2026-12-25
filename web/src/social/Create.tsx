// The sheets of the navigation (WEB-203): what can be added or posted, and what is chosen once.
import { useState } from 'preact/hooks'
import { store } from '../app/store'
import { useCouple } from '../community/couple'
import { Duo, Shot } from '../community/Shot'
import { Icon } from '../kit/Icon'
import { openSheet, SheetRow } from '../kit/Sheet'
import { Segmented } from '../kit/controls'
import { setTheme, themeChoice } from '../kit/theme'
import { toast } from '../kit/toast'
import { chooseLapFile } from './openFile'
import './create.css'
import { Dusk } from './First'
import { demoHere } from './shareFirst'
import { shareALap } from './shareALap'

const lost = (e: unknown) => { console.error(e); toast("That didn't load. Try again.", { bad: true }) }

/** What can be made, as pictures of it: a video, a lap, two laps. */
function Make(props: { lap: string; onVideo: () => void; onLap: () => void }) {
  const two = useCouple()
  return (
    <div class="crt" data-theme="dark">
      <button type="button" class="crt-tile wide" onClick={props.onVideo}><Dusk /><span><b>Add video</b>GoPro, phone or lap timer (VBO, CSV, GPX)</span><i><Icon name="plus" size={28} /></i></button>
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
        <SheetRow icon={<Icon name="file-arrow-up" />} title="Open a lap file" line="From a friend" onClick={row(chooseLapFile)} />
        {demoHere() ? <SheetRow icon={<Icon name="gauge" />} title="Try the demo" line="A made-up session" onClick={row(() => document.querySelector<HTMLElement>('#demo')?.click())} /> : null}
      </>
    )
  })
}

function Theme() {
  const [t, set] = useState(themeChoice)
  return <Segmented label="Theme" value={t} onChange={(v) => { set(v); setTheme(v) }} options={[{ value: 'dark', label: 'Dark', icon: 'moon' }, { value: 'light', label: 'Light', icon: 'sun' }, { value: 'system', label: 'System' }]} />
}

export function openMore(): void {
  void openSheet({ title: 'More' }, (close) => (
    <>
      <Theme />
      <div class="nav-more">
        <SheetRow icon={<Icon name="folder-open" />} title="My recordings" href="#/library" />
        <SheetRow icon={<Icon name="flag-checkered" />} title="Days" href="#/days" />
        <SheetRow icon={<Icon name="users" />} title="Friends' laps" href="#/friends" />
        <SheetRow icon={<Icon name="bookmark-simple" />} title="Saved" href="#/me?saved" />
        <SheetRow icon={<Icon name="chart-line" />} title="Progress" href="#/me?progress" />
        <SheetRow icon={<Icon name="gear-six" />} title="Settings" href="#/me?privacy" />
        <SheetRow icon={<Icon name="info" />} title="About and your data" href="#/about" />
        {store.get().session ? <SheetRow icon={<Icon name="keyboard" />} title="Shortcuts" onClick={() => { close(); location.hash = '#/analyse'; void import('../app/ShortcutCard').then((m) => m.openCard(document.querySelector<HTMLElement>('#nav .more')!)).catch(lost) }} /> : null}
      </div>
    </>
  ))
}
