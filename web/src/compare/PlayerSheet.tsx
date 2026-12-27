// What the player's bar has no room for (WEB-206), and since WEB-310 all that a phone's bar once showed beside playing, stepping and the corner: how the
// laps are seen, at what speed and with whose sound. Fetched when it is opened first.
import type { ComponentChildren, VNode } from 'preact'
import type { Sound } from './ComparePlayer'
import type { View } from './types'
import { Ico, type Sign } from './ComparePlayerIcons'
import './PlayerSheet.css'

type Seg = <T extends string | number>(label: string, all: readonly (readonly [T, string, Sign?])[], is: T, on: (v: T) => void) => VNode
type Press = (is: Sign, label: string, on: () => void, more?: { pressed?: boolean; disabled?: boolean }) => VNode
export interface PlayerSheetProps {
  phone: boolean; compact: boolean; seg: Seg; button: Press; close: () => void
  more?: { laps: number; on: boolean; turn: () => void }
  views: readonly (readonly [View, string])[]; view: View; setView: (v: View) => void
  rates: readonly (readonly [number, string])[]; rate: number; setRate: (n: number) => void
  /** Whose video has a sound. */ sounds: readonly (readonly [Sound, string])[]; sound: Sound; setSound: (s: Sound) => void
  loop: boolean; setLoop: (on: boolean) => void
  lock?: VNode
  even?: { on: boolean; names: readonly string[]; set: (on: boolean) => void }
  zooms?: ComponentChildren; pads?: ComponentChildren
  talking: boolean
  /** Each a thing to do once the sheet is gone; what is not there cannot be done now. */
  lineUp?: () => void; swap?: () => void; corner?: () => void; full?: () => void; picture?: () => void; draw?: () => void
}
export default function PlayerSheet(p: PlayerSheetProps) {
  const { phone, seg, button } = p, then = (f: () => void) => () => { p.close(); f() }
  const line = (name: string, what: ComponentChildren, small?: string) => <div class="cmp-line"><span>{name}{small ? <small>{small}</small> : null}</span>{what}</div>
  const act = (is: Sign, name: string, f?: () => void, off?: boolean) => (f ? <button type="button" class="cmp-t" disabled={off} onClick={then(f)}><Ico is={is} />{name}</button> : null)
  return (
    <div>
      <i class="cmp-grab" aria-hidden="true" />
      <h2 tabIndex={-1} autofocus>{p.compact ? 'More' : 'View and options'}</h2>
      {p.more && !p.compact ? line(`All ${p.more.laps} laps on video`, button('stack', `All ${p.more.laps} laps on video`, then(p.more.turn), { pressed: p.more.on })) : null}
      {p.views.length ? <div class="cmp-tiles">
        {p.views.map(([v, name]) => <button key={v} type="button" aria-pressed={v === p.view} onClick={then(() => p.setView(v))}><span class="cmp-tile" data-view={v} aria-hidden="true"><i /><i /></span>{name}</button>)}
      </div> : null}
      {phone ? line('Speed', seg('Playback speed', p.rates, p.rate, p.setRate)) : null}
      {phone && p.sounds.length > 1 ? line('Sound', seg('Sound', p.sounds, p.sound, p.setSound)) : null}
      {phone ? line('Loop', button('loop', 'Loop', () => p.setLoop(!p.loop), { pressed: p.loop })) : null}
      {p.lock ? line('Videos', p.lock) : null}
      {p.even ? line('Even pace', button('even', 'Even pace', () => p.even!.set(!p.even!.on), { pressed: p.even.on }), `${p.even.names[0]} slows down where ${p.even.names[1]} would run at over 2×`) : null}
      {p.zooms ? line('Zoom', p.zooms) : null}
      {p.pads ? line('Move', p.pads) : null}
      <div class="cmp-do">
        {act('full', 'Full screen', p.full)}
        {act('swap', 'Swap the pictures', p.swap)}
        {act('pip', 'Move the small picture', p.corner)}
        {act('lineup', 'Line up the pictures', p.lineUp, p.talking)}
        {act('camera', 'Save a picture', p.picture)}
        {act('draw', 'Draw on the picture', p.draw)}
      </div>
    </div>
  )
}
