// Films without GPS that were lined up with a lap (SRV-104.44), to go on with: they were found again only by going to that very lap, "Add", and choosing the film once more.
import { useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { ownFilm } from '../store/ownFilm'
import { askFilm, openVideo } from './pick'
import { type Kept, forget, goesOn, keyOf } from './plainKept'
import { slotOf } from './storeLaps'
import './OldFilms.css'

const said = (k: Kept): string => {
  if (!k.took || !k.lapS) return `${k.marks.length === 1 ? 'One place' : `${k.marks.length} places`} marked`
  const [s, off] = k.took, d = s - k.lapS
  return `${s.toFixed(2)} s, ${Math.abs(d) <= off ? 'as quick as far as a hand can tell' : `${Math.abs(d).toFixed(2)} s ${d > 0 ? 'slower' : 'quicker'}`}`
}
async function go(k: Kept): Promise<void> {
  const slot = await slotOf(k.post!)
  if (!slot) return void toast(`${k.who === 'You' ? 'Your' : `${k.who}’s`} lap is not here any more.`, { bad: true })
  const kept = await ownFilm(k.files ?? []).catch(() => null)
  if (kept?.length) return openVideo(slot, kept.map((f) => f.file), true)
  toast(`This browser has no copy of ${k.name}: choose it again.`)
  askFilm(slot)
}
export default function OldFilms() {
  const [all, set] = useState(goesOn), [open, more] = useState(false), shown = open ? all : all.slice(0, 2)
  if (!all.length) return null
  return (
    <section class="ofs" aria-labelledby="ofs-h">
      <h2 class="k-head" id="ofs-h">Lined up by you</h2>
      <ul>{shown.map((k) => (
        <li key={keyOf(k)}>
          <button type="button" class="ofs-go" onClick={() => void go(k).catch((e) => { console.error(e); toast("This didn't load. Check the connection and try again.", { bad: true }) })}><Icon name="video-camera" size={24} />
            <span><b>{k.name} beside {k.who === 'You' ? 'your' : `${k.who}’s`} {k.lapS?.toFixed(2)} s</b><small class="tnum">{said(k)}{k.track ? ` · ${k.track}` : ''}</small></span><Icon name="play" size={20} fill /></button>
          <button type="button" class="k-icon-btn" aria-label={`Forget ${k.name}`} title="Forget it" onClick={() => { forget(k); set(goesOn()); toast('Your marks are gone', { action: { label: 'Undo', run: () => { void import('./plainKept').then((m) => { m.keep(k); set(goesOn()) }) } } }) }}><Icon name="trash" size={20} /></button>
        </li>))}</ul>
      {all.length > shown.length ? <button type="button" class="k-btn small" onClick={() => more(true)}>{all.length - shown.length} more</button> : null}
    </section>
  )
}
