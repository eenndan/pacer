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
  if (!mod) return <div style="width:100%;height:100%;background:#000" />
  const P = mod.default
  return <P />
}

// The same look as ExportButton's own (export/ExportButton.tsx `css`), kept in step by hand: the
// stand-in must not shift the strip when the real one replaces it.
const css = {
  wrap: 'display:flex;flex-direction:column;gap:6px;align-items:flex-start;font:14px/1.4 system-ui,-apple-system,sans-serif',
  primary: 'padding:9px 16px;border:0;border-radius:8px;background:#3ea6ff;color:#0e1013;font-weight:600;cursor:pointer',
  secondary: 'padding:2px 0;border:0;background:none;color:#8a9099;text-decoration:underline;cursor:pointer;font-size:13px',
}

/** The demo has no video to export (WEB-22): one line instead of the buttons. */
function DemoExport() {
  return (
    <div style={css.wrap}>
      <button type="button" style={css.primary + ';opacity:.45;cursor:default'} disabled>
        Export fastest lap
      </button>
      <span style="color:#8a9099;font-size:13px">Export needs your own video — drop a GoPro file to try it.</span>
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
    <div style={css.wrap} onPointerDown={() => void loadExport()}>
      <button type="button" style={css.primary} onClick={click('overlay')}>
        Export fastest lap
      </button>
      <button type="button" style={css.secondary} onClick={click('quick')}>
        Quick clip (no overlay)
      </button>
    </div>
  )
}
