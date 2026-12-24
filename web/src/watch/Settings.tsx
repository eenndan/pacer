// How it plays (WEB-214): what the gestures and keys do, as controls.
import { Segmented } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { Sheet, SheetRow } from '../kit/Sheet'
import type { Prefs } from './prefs'
import './Settings.css'

export function Settings(props: { prefs: Prefs; put: (p: Partial<Prefs>) => void; rate: number; onRate: (r: number) => void; wide: boolean; onClose: () => void }) {
  const { prefs, put } = props
  return (
    <Sheet title="Playback" onClose={props.onClose}>
      <div class="w-set"><span>Speed</span><Segmented label="Speed" value={String(props.rate)} onChange={(v) => props.onRate(Number(v))} options={[{ value: '0.25', label: '¼×' }, { value: '0.5', label: '½×' }, { value: '1', label: '1×' }, { value: '2', label: '2×' }]} /></div>
      {props.wide ? null : <div class="w-set"><span>Picture</span><Segmented label="Picture" value={prefs.fit ? 'fit' : 'fill'} onChange={(v) => put({ fit: v === 'fit' })} options={[{ value: 'fill', label: 'Fill' }, { value: 'fit', label: 'Fit' }]} /></div>}
      <SheetRow icon={<Icon name="gauge" />} title="Telemetry" line="Speed, track and gap over the video" on={prefs.hud} onClick={() => put({ hud: !prefs.hud })} />
      <SheetRow icon={<Icon name="chat-circle-dots" />} title="Comments as they pass" line="Reactions and comments at their place" on={prefs.said} onClick={() => put({ said: !prefs.said })} />
      {props.wide ? <p class="w-keys k-meta">{([['↑ ↓', 'Lap'], ['← →', 'Along the lap'], ['Space', 'Play'], ['L', 'Like'], ['C', 'Comments'], ['V', 'Compare'], ['M', 'Sound'], ['H', 'Telemetry']] as const).map(([k, what]) => <span key={k}><kbd>{k}</kbd> {what}</span>)}</p> : null}
    </Sheet>
  )
}
