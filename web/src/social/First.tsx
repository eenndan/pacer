// A place of one's own with nothing in it yet (WEB-228): a picture of what will be there, a line, and the two ways on that Home's card has.
import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { reader } from '../community/reader'
import { useCouple } from '../community/couple'
import { Duo } from '../community/Shot'
import { usePoster } from '../world/WorldPoster'
import type { LapPost } from './contracts'
import './first.css'
import { to } from './routes'
import { ownLap } from './ownLap'

/** The sample's track at sundown. */
export function Dusk() {
  const [post, set] = useState<LapPost | null>(null), url = usePoster(post, '16:9')
  useEffect(() => { void (import.meta.env.VITE_ONLINE ? import('./taste').then((m) => m.two()).then((p) => set(p?.[1] ?? null)) : reader().then((r) => set(r.posts.find((p) => p.track.id === 'marrow-bay' && !p.mine) ?? null))).catch(() => {}) }, [])
  return <img class={`fst-dusk ${url ? 'on' : ''}`} src={url ?? undefined} alt="" width={1280} height={720} draggable={false} />
}

/** `way`: the first way on, `also`: the second; without them, the way to add a video and a comparison to look at. */
export interface Way { label: string; go: (e: MouseEvent) => void }
/** Two drivers against each other. */
function Two() { const two = useCouple(); return <Duo a={two?.[0]} b={two?.[1]} ratio="4:5" /> }
export function First(props: { title: string; line: string; bare?: boolean; /** Two drivers instead of one. */ duo?: boolean; way?: Way; also?: Way; children?: ComponentChildren }) {
  const [see, set] = useState('#/compare')
  useEffect(() => { if (!props.also) void import('./taste').then((m) => m.two()).then((p) => { if (p) set(to.compare(p[0].id, p[1].id)) }).catch(() => {}) }, [])
  return (
    <div class={`fst ${props.bare ? 'bare' : ''}`} data-theme={props.bare ? undefined : 'dark'}>
      {props.bare ? null : <>{props.duo ? <Two /> : <Dusk />}<span class="k-chip tag fst-tag">Sample</span></>}
      <div class="fst-in">
        <p class="fst-title">{props.title}</p>
        <p class="fst-line">{props.line}</p>
        {/* The button opens the files and says no word: two of two strangers went looking for what is asked of them, and gave up (SRV-101). */}
        {props.way ? null : <p class="fst-line needs">Pacer is free. It takes a GoPro with GPS, or a timing app on your phone. <button type="button" class="flm-ask" aria-haspopup="dialog" onClick={ownLap}>What you need, and what to do at the track</button></p>}
        <div class="fst-do">
          <button type="button" class="k-btn primary" onClick={props.way?.go ?? (() => dispatchEvent(new Event('pacer:add')))}>{props.way?.label ?? 'Add your video'}</button>
          {props.also ? <button type="button" class="k-btn" onClick={props.also.go}>{props.also.label}</button> : <a class="k-btn" href={see}>See a comparison</a>}
        </div>
      </div>
    </div>
  )
}
