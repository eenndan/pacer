// The lazy entry of the session view (WEB-PLAN §3.1). While the scan runs, the ack screen of
// index.html stays up (it is already painted and costs no script), driven by `store.scan`;
// when a session arrives — `onSessionReady`, called by the scan wiring (WEB-18), or at once
// under `?fixture` — Preact takes over #app and the fastest lap is selected.

import { h, render } from 'preact'
import type { ChapterFile, Session } from '../contracts'
import { hideAck, setProgress } from '../ack'
import { mark } from '../perf'
import { App, type AppProps } from './App'
import { store } from './store'

let root: HTMLElement | null = null
let mounted = false
let unwatchScan: (() => void) | null = null

/** Slots the integration package fills (map, chart, video, export); empty until then. */
export const slots: AppProps = {}

function mount(): void {
  if (mounted || !root) return
  mounted = true
  unwatchScan?.()
  root.textContent = '' // drop the static drop/ack markup; Preact owns #app from here
  render(h(App, slots), root)
}

/** A session has arrived: show it and select the fastest lap. */
export function onSessionReady(session: Session): void {
  store.set({ session, selectedLapN: session.summary.fastestN, scan: null, error: null })
  hideAck()
  mount()
  mark('first-lap')
  mark('scan-done')
}

export async function boot(files: ChapterFile[], el: HTMLElement): Promise<void> {
  root = el
  store.set({ files })
  const fixture = window.__fixtureSession
  if (fixture) {
    onSessionReady(fixture)
    return
  }
  // The ack's bar follows the scan until the view mounts.
  unwatchScan = store.subscribe((s) => {
    if (s.scan) setProgress(s.scan.done, s.scan.total)
  })
  // WEB-18: start scan worker here — post `files`; on `progress` store.set({ scan }), on
  // `session` call onSessionReady(session), on `error` store.set({ error: line }) and mount().
}

/** Shows the view without a session (its own scanning state, and any error line). */
export function showView(): void {
  hideAck()
  mount()
}
