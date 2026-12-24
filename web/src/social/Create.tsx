// The sheets of the navigation (WEB-203): what can be added or posted, and what is chosen once.
import { useState } from 'preact/hooks'
import { store } from '../app/store'
import { Icon } from '../kit/Icon'
import { openSheet, SheetRow } from '../kit/Sheet'
import { Segmented } from '../kit/controls'
import { setTheme, themeChoice } from '../kit/theme'
import { toast } from '../kit/toast'
import { chooseLapFile } from './openFile'
import { demoHere, shareALap } from './shareFirst'

const lost = (e: unknown) => { console.error(e); toast("That didn't load. Try again.", { bad: true }) }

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
        <SheetRow icon={<Icon name="video-camera" />} title="Add video" line="A GoPro recording, timed lap by lap" onClick={row(() => dispatchEvent(new Event('pacer:add')))} />
        <SheetRow icon={<Icon name="flag-checkered" />} title="Post a lap" line={laps ? `From ${s!.track.name ?? s!.name}` : 'Choose its recording first'} onClick={row(() => (laps ? post(false) : shareALap()))} />
        {laps > 1 ? <SheetRow icon={<Icon name="rows" />} title="Post the whole session" line={`${laps} laps`} onClick={row(() => post(true))} /> : null}
        <SheetRow icon={<Icon name="square-split-horizontal" />} title="Post a comparison" line="Two laps side by side" href="#/compare" />
        <SheetRow icon={<Icon name="file-arrow-up" />} title="Open lap file" line="A .pacerlap somebody sent you" onClick={row(chooseLapFile)} />
        {demoHere() ? <SheetRow icon={<Icon name="gauge" />} title="Try the demo" line="A made-up session, fully analysed" onClick={row(() => document.querySelector<HTMLElement>('#demo')?.click())} /> : null}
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
        <SheetRow icon={<Icon name="users" />} title="Friends' laps" href="#/friends" />
        <SheetRow icon={<Icon name="bookmark-simple" />} title="Saved" href="#/me?saved" />
        <SheetRow icon={<Icon name="chart-line" />} title="Progress" href="#/me?progress" />
        <SheetRow icon={<Icon name="lock-simple" />} title="Who sees what" href="#/me?privacy" />
        <SheetRow icon={<Icon name="info" />} title="About and your data" href="#/about" />
        {store.get().session ? <SheetRow icon={<Icon name="keyboard" />} title="Shortcuts" onClick={() => { close(); location.hash = '#/analyse'; void import('../app/ShortcutCard').then((m) => m.openCard(document.querySelector<HTMLElement>('#nav .more')!)).catch(lost) }} /> : null}
      </div>
    </>
  ))
}
