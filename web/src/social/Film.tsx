// How one comes to a lap of one's own: what it takes, what it costs, and what to do at the track (SRV-101, docs/walks/2026-12-29-by-a-link.md). Four people who came by a friend's link would have
// tried it, and gave up: "Add your video" opened their files, the cameras stood in one line with CSV and VBO, and nobody said what to switch on.
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { api } from './api'
import { demoHere } from './shareFirst'
import './film.css'

const Way = (props: { icon: Parameters<typeof Icon>[0]['name']; title: string; children: ComponentChildren }) => <li><Icon name={props.icon} size={24} /><span><b>{props.title}</b>{props.children}</span></li>

function Film(props: { close: () => void; here: (close: () => void) => void }) {
  useLayoutEffect(() => props.here(props.close), [])
  // Who is signed in wondered whether they were (eight of eight, SRV-100).
  const [me, set] = useState(false)
  useEffect(() => { if (import.meta.env.VITE_ONLINE) void api.me().then((m) => set(!!m), () => {}) }, [])
  const go = (run: () => void) => () => { run(); props.close() }   // a file dialog opens only within the press itself
  return (
    <div class="flm">
      <p>{me ? '' : 'You can open a file here without signing in. '}It has to know where your kart was, all the way round. One of these makes it:</p>
      <ul>
        <Way icon="film-slate" title="A GoPro with GPS">Hero 5 to 11, or 13. The Hero 12 has none: its film opens too, but without times or corners. A borrowed one is enough for a drive.</Way>
        <Way icon="gauge" title="Only your phone">A timing app in your pocket, such as RaceChrono. Afterwards it saves a file, called CSV or VBO. That gives your times and corners, without a film. Saving the file may need the app's paid version.</Way>
      </ul>
      <h3>At the track</h3>
      <ol>
        <li>Outdoors only: in a hall there is no GPS.</li>
        <li>Switch GPS on in the camera's settings, and wait outside a minute or two until it has found its place.</li>
        <li>Fix the camera to the kart or your helmet. Start it before you drive off, and let it run for all your laps.</li>
        <li>Take the file from the camera itself. One that was cut, or sent by a messenger, no longer knows where you were.</li>
      </ol>
      <div class="flm-do">
        <button type="button" class="k-btn primary big" onClick={go(() => dispatchEvent(new CustomEvent('pacer:add', { detail: 'film' })))}>I have such a file</button>
        {demoHere() ? <button type="button" class="k-btn big" onClick={go(() => document.querySelector<HTMLElement>('#demo')?.click())}>See what comes of it</button> : null}
      </div>
    </div>
  )
}
let open = false
export function openFilm(): void {
  if (open) return
  open = true
  // A film that comes all the same, dropped or chosen, is not behind this: also one that comes before the sheet is drawn.
  let shut: (() => void) | null = null, came = false
  const off = new AbortController(), comes = () => { came = true; shut?.() }
  addEventListener('drop', comes, { signal: off.signal })
  document.getElementById('file')?.addEventListener('change', comes, { signal: off.signal })
  void openSheet({ title: 'A lap of your own' }, (close) => <Film close={close} here={(f) => { shut = f; if (came) f() }} />).finally(() => { open = false; off.abort() })
}
