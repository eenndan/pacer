// The video slot, connected (WEB-18b): the Player on the store's session, files and selected
// lap, driving the shared marker from every presented frame and following the chart's scrub.
// Its own lazy chunk (lazySlots.tsx), so the session view paints without waiting for it.
//
// Journey step 5: a POINTER click on a lap row plays that lap from its start; ↑/↓ and the
// fastest-lap selection at scan end only show its first frame, paused (the Player's lap effect).
// Space plays the selected lap from its start if nothing has played for it yet, else toggles.

import type { ComponentType } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { mark } from '../perf'
import { Player } from '../video/Player'
import type { VideoSync } from '../video/videoSync'
import type { DemoPlayerProps } from '../demo/DemoPlayer'
import { setLapClickHandler, setSpaceHandler } from './keys'
import { setMarker, setScrubHandler } from './marker'
import { store, useStore } from './store'

/** What this panel drives: VideoSync, or the demo's VirtualClockSync (WEB-22). */
type SyncApi = Pick<VideoSync, 'playLap' | 'showLap' | 'toggle' | 'seek' | 'lapN'>

/** The demo's drawn player: its own chunk, fetched only when the demo is open. */
function DemoSlot(props: DemoPlayerProps) {
  const [P, setP] = useState<ComponentType<DemoPlayerProps> | null>(null)
  useEffect(() => {
    void import('../demo/DemoPlayer').then((m) => setP(() => m.default))
  }, [])
  return P ? <P {...props} /> : <div style="width:100%;height:100%;background:#000" />
}

export default function VideoPanel() {
  const session = useStore((s) => s.session)
  const files = useStore((s) => s.files)
  const lapN = useStore((s) => s.selectedLapN)
  const codec = useStore((s) => s.video?.[0]?.codec)
  const demo = useStore((s) => !!s.demo)
  const api = useRef<SyncApi | null>(null)
  // The lap last started with playLap: Space toggles it from there on.
  const played = useRef<number | null>(null)

  useEffect(() => {
    const lapOf = (n: number | null) => store.get().session?.laps.find((l) => l.n === n) ?? null
    const playFromStart = (n: number): void => {
      const sync = api.current
      const lap = lapOf(n)
      if (!sync || !lap) return
      mark('play')
      played.current = lap.n
      sync.playLap(lap)
    }
    // Called synchronously inside the row's pointerdown, before the store's re-render reaches
    // the Player: playLap sets sync.lapN, so the Player's lap effect does not re-show it paused.
    setLapClickHandler(playFromStart)
    setSpaceHandler(() => {
      const sync = api.current
      const n = store.get().selectedLapN
      if (!sync || n === null) return
      if (played.current !== n || sync.lapN !== n) playFromStart(n)
      else sync.toggle()
    })
    setScrubHandler((idx) => {
      const t = store.get().session?.mediaT[idx]
      if (t !== undefined) api.current?.seek(t)
    })
    return () => {
      setLapClickHandler(null)
      setSpaceHandler(null)
      setScrubHandler(null)
    }
  }, [])

  // A selection that did not come from a click (↑/↓, `f`, scan end) is shown, not played.
  useEffect(() => {
    if (played.current !== lapN) played.current = null
  }, [lapN])

  if (!session) return null
  if (demo) return <DemoSlot session={session} lapN={lapN} apiRef={api as DemoPlayerProps['apiRef']} onFrame={setMarker} />
  return <Player session={session} files={files} lapN={lapN} codec={codec} apiRef={api as { current: VideoSync | null }} onFrame={setMarker} />
}
