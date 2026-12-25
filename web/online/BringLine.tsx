// The row of the settings from which laps of this browser are brought to the server; there while there are any.
import { useEffect, useState } from 'preact/hooks'
import { Line } from '../src/social/settingsParts'
import { plural } from '../src/social/ui'
import { bringing, onBringing, openBring, waiting } from './bringing'
import { who } from './seen'

export function BringLine() {
  const [n, set] = useState(0), [, draw] = useState(0), now = bringing()
  useEffect(() => { void waiting().then((l) => set(l.length)); return onBringing(() => { draw((x) => x + 1); void waiting().then((l) => set(l.length)) }) }, [])
  if (!who() || (!n && !now?.on)) return null
  return <Line icon="upload-simple" title={now?.on ? 'Bringing your laps' : `Bring your ${n > 1 ? `${n} laps` : 'lap'}`} line={now?.on ? `${now.done} of ${now.of}` : `${plural(n, 'lap')} shared in this browser, not on the server yet`}><button type="button" class="k-btn small" onClick={openBring}>{now?.on ? 'Look' : 'Bring…'}</button></Line>
}
