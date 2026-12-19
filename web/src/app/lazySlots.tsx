// The video and export slots as lazy chunks (WEB-PLAN §3.1): the session view mounts with a
// same-sized stand-in, and each panel replaces it once its chunk has arrived. Both are fetched on
// idle by main.ts and again as soon as a session is shown, so a user's first click almost always
// finds them loaded.
//
// Export's stand-in is the real-looking primary button, enabled. If it is clicked before the
// chunk is in, the chunk is loaded then and the export starts on mount: Chrome's transient user
// activation lasts ~5 s from the click, so showSaveFilePicker still counts as user-initiated
// (pointerdown already started the fetch, so the wait is the chunk's parse, not a round trip).

import type { ComponentType } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { ExportMode } from '../export/index'
import { useStore } from './store'

type VideoMod = { default: ComponentType }
type ExportMod = { default: ComponentType<{ autoStart?: ExportMode }> }

let videoP: Promise<VideoMod> | null = null
let exportP: Promise<ExportMod> | null = null
export const loadVideo = (): Promise<VideoMod> => (videoP ??= import('./VideoPanel'))
export const loadExport = (): Promise<ExportMod> => (exportP ??= import('./ExportPanel'))

function useLoaded<M>(load: () => Promise<M>): M | null {
  const [mod, setMod] = useState<M | null>(null)
  useEffect(() => {
    let live = true
    load().then((m) => live && setMod(() => m), (e) => console.error(e))
    return () => void (live = false)
  }, [])
  return mod
}

export function LazyVideo() {
  const mod = useLoaded(loadVideo)
  if (!mod) return <div class="player" />
  const P = mod.default
  return <P />
}

// The same markup as ExportButton's idle state (export/ExportButton.tsx), styled by app.css's
// `.export`: the stand-in must not shift the strip when the real one replaces it.

/** The demo has no video to export (WEB-22): one line instead of "More". */
function DemoExport() {
  return (
    <div class="export">
      <button type="button" class="primary" disabled>
        Export fastest lap
      </button>
      <div class="export-line wrap">
        Export needs your own video — drop a GoPro file to try it.
      </div>
    </div>
  )
}

export function LazyExport() {
  return useStore((s) => !!s.demo) ? <DemoExport /> : <RealExport />
}

function RealExport() {
  const mod = useLoaded(loadExport)
  const [pending, setPending] = useState<ExportMode | undefined>(undefined)
  if (mod) {
    const P = mod.default
    return <P autoStart={pending} />
  }
  const click = (m: ExportMode) => () => setPending(m)
  return (
    <div class="export" onPointerDown={() => void loadExport()}>
      <button type="button" class="primary" onClick={click('overlay')}>
        Export fastest lap
      </button>
      <div class="export-foot">
        <details class="more">
          <summary>More</summary>
          <div class="more-body">
            <button type="button" onClick={click('quick')}>
              Quick clip (no overlay, starts up to 1 s early)
            </button>
          </div>
        </details>
      </div>
    </div>
  )
}
