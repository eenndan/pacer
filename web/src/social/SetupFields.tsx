// What a lap was driven with, to be typed (WEB-283): the kart type, the age of the tyres, the weight and who sees it. On the share sheet and
// where a lap is edited. Nothing has to be said; a field left empty is not sent.
import { digits } from '../kit/digits'
import { useEffect, useState } from 'preact/hooks'
import { Chip, Segmented } from '../kit/controls'
import { KART_TYPES, VISIBILITIES, TYRE_UNITS, WEIGHT_KG, type LapSetup, type TyreAge } from './contracts'
import { TYRES_MAX } from './setup'
import { WHO } from './ui'
import { api } from './api'
import { openUnweigh } from './weight'
import './setup.css'

type Part = 'tyres' | 'weightKg'
/** `last`: the weight typed the last time, offered and never filled in. `onBad`: something that is typed cannot be kept. */
export function SetupFields(props: { value: LapSetup; set: (v: LapSetup) => void; last?: number; onBad?: (bad: boolean) => void; /** The weight went from every lap. */ onOff?: () => void }) {
  const { value: v } = props, [tyres, typeTyres] = useState(v.tyres ? String(v.tyres.n) : ''), [unit, setUnit] = useState<TyreAge['of']>(v.tyres?.of ?? 'sessions'), [weight, typeWeight] = useState(v.weightKg === undefined ? '' : String(v.weightKg))
  const [bad, setBad] = useState<Record<Part, boolean>>({ tyres: false, weightKg: false })
  const [laps, count] = useState(0), look = () => void api.weighed().then(count, () => {})
  useEffect(look, [])
  const wrong = (part: Part, is: boolean) => { const now = { ...bad, [part]: is }; setBad(now); props.onBad?.(now.tyres || now.weightKg) }
  const without = (k: keyof LapSetup): LapSetup => { const { [k]: _, ...rest } = v; return rest }
  const aged = (s: string, of: TyreAge['of']) => {
    typeTyres(s)
    setUnit(of)
    const t = digits(s).trim(), ok = /^\d{1,4}$/.test(t)
    wrong('tyres', !!t && !ok)
    props.set(ok ? { ...v, tyres: { n: Number(t), of } } : without('tyres'))
  }
  const weighed = (s: string) => {
    typeWeight(s)
    const t = digits(s).trim().replace(',', '.'), n = Number(t), ok = /^\d{1,4}(\.\d)?$/.test(t) && n >= WEIGHT_KG[0] && n <= WEIGHT_KG[1]
    wrong('weightKg', !!t && !ok)
    const { weightKg: _, weightFor, ...rest } = v
    props.set(ok ? { ...rest, weightKg: n, weightFor: weightFor ?? 'private' } : rest)
  }
  return (
    <div class="su">
      <div><h3>Kart type</h3><div class="k-chips" role="group" aria-label="Kart type">{KART_TYPES.map((k) => <Chip key={k} on={v.kartType === k} onClick={() => props.set(v.kartType === k ? without('kartType') : { ...v, kartType: k })}>{k}</Chip>)}</div></div>
      <div><h3>Tyre age</h3>
        <div class="su-line"><input type="text" inputMode="numeric" aria-label="Tyre age" placeholder="Not said" maxLength={8} value={tyres} aria-invalid={bad.tyres} aria-describedby={bad.tyres ? 'su-tyres' : undefined} onInput={(e) => aged(e.currentTarget.value, unit)} />
          <Segmented label="Tyre age in" options={TYRE_UNITS.map((u) => ({ value: u, label: u === 'laps' ? 'Laps' : 'Sessions' }))} value={unit} onChange={(u) => aged(tyres, u)} /></div>
        {bad.tyres ? <p id="su-tyres" class="soc-err" role="alert">A whole number up to {TYRES_MAX}</p> : null}
      </div>
      <div><h3>Weight, kart and driver</h3>
        <div class="su-line"><label class="su-kg"><input type="text" inputMode="decimal" aria-label="Weight, kart and driver, kg" placeholder="Not said" maxLength={8} autocomplete="off" value={weight} aria-invalid={bad.weightKg} aria-describedby={bad.weightKg ? 'su-kg' : undefined} onInput={(e) => weighed(e.currentTarget.value)} /><span>kg</span></label>
          {weight ? <button type="button" class="k-btn" onClick={() => weighed('')}>Leave it out</button> : props.last !== undefined ? <button type="button" class="k-btn" onClick={() => weighed(String(props.last))}>{props.last} kg, as last time</button> : null}</div>
        {bad.weightKg ? <p id="su-kg" class="soc-err" role="alert">{WEIGHT_KG[0]} to {WEIGHT_KG[1]} kg</p> : null}
        {v.weightKg === undefined ? null : <><h3 class="su-who">Who sees your weight</h3><Segmented label="Who sees your weight" options={[...VISIBILITIES].reverse().map((x) => ({ value: x, label: WHO[x] }))} value={v.weightFor ?? 'private'} onChange={(weightFor) => props.set({ ...v, weightFor })} /></>}
        {laps ? <button type="button" class="k-btn small su-all" onClick={() => openUnweigh(laps, () => { weighed(''); look(); props.onOff?.() })}>Remove my weight from every lap…</button> : null}
      </div>
    </div>
  )
}
