// WEB-223: what the pages of figures are laid out with: a card with its heading and the "i" that explains it, figures as tiles, a table
// that scrolls in its own box, and a corner's name with its Play.
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'

const NAMES: Record<string, string> = { 'SPEED · G': 'Speed and g', 'DATA TRUST': 'How far to trust it', 'CORNERS BY LAP': 'Every lap, every corner' }
/** "PACE · needs 1 clean lap" → Pace, and the rest small beside it. */
export function Heading({ text }: { text: string }) {
  const own = NAMES[text], [a = '', ...rest] = (own ?? text).split(' · ')
  return <>{own ?? a[0] + a.slice(1).toLowerCase()}{rest.length ? <>{' '}<small>{rest.join(' · ')}</small></> : null}</>
}

/** One section. `about`: what its figures are, behind the i (and read out with the table, by its id). */
export function Card(props: { id?: string; title: ComponentChildren; about?: ComponentChildren; aboutId?: string; hover?: string; class?: string; children: ComponentChildren }) {
  const [open, set] = useState(false), id = props.aboutId ?? (props.id ? `stats-cap-${props.id}` : undefined)
  return (
    <section class={`sc ${props.class ?? ''}`}>
      {props.id ? <span class="stats-at" id={`stats-sec-${props.id}`} /> : null}
      <div class="sc-head">
        <h3 class="stats-h" id={props.id && `stats-h-${props.id}`} {...(props.hover ? { 'data-hover': props.hover, tabIndex: 0 } : {})}>{typeof props.title === 'string' ? <Heading text={props.title} /> : props.title}</h3>
        {props.about ? <button type="button" class="dots" aria-expanded={open} aria-controls={id} aria-label="What this means" title="What this means" onClick={() => set(!open)}><Icon name="info" size={20} fill={open} /></button> : null}
      </div>
      {props.about ? <p class="stats-cap" id={id} hidden={!open}>{props.about}</p> : null}
      {props.children}
    </section>
  )
}

export function Tiles(props: { of: { caption: string; value: string }[]; name: string; by?: string | undefined; soft?: boolean | undefined }) {
  return (
    <dl class={props.soft ? 'tiles soft' : 'tiles'} aria-label={props.name} aria-describedby={props.by}>
      {props.of.map((t) => {
        const name = t.caption.replace(/^σ lap/, 'Lap-to-lap σ'), cut = name.indexOf(' · '), m = /^([+−-]?\d[\d.:]*(?![\d.:]))\s*([^\d–].*)$/.exec(t.value), up = name[0]!.toUpperCase() + name.slice(1)   // a capital σ is a sum
        return (
          <div key={t.caption} data-hover={`tile:${t.caption}`} tabIndex={0}>
            <dt>{cut < 0 ? up : up.slice(0, cut)}{cut < 0 ? null : <small>{name.slice(cut + 3)}</small>}</dt>
            <dd class={t.value.length > 14 ? 'long' : undefined}>{m ? <>{m[1]}<small> {m[2]}</small></> : t.value}</dd>
          </div>
        )
      })}
    </dl>
  )
}

export interface Row { key: string | number; class?: string | undefined; head: ComponentChildren; cells: ComponentChildren[]; onClick?: (() => void) | undefined; onMenu?: ((e: MouseEvent) => void) | undefined }
/** `cells` are whole <td>s where a row wants its own, else what is in them. */
export function Grid(props: { name: string; class: string; /** Its columns are of one kind, and those out of sight are named, with a way to them. */ rest?: boolean; hover?: string; by?: string; heads: readonly string[]; tips?: readonly string[]; rows: Row[]; more?: (r: Row, e: MouseEvent) => void }) {
  const { more } = props, box = useRef<HTMLDivElement>(null), [out, set] = useState('')
  // SRV-100: "Every lap, every corner" ended at C4 of seven, and nothing said that it goes on (two of two).
  useEffect(() => {
    const el = box.current!
    if (!props.rest) return
    const look = (): void => {
      const all = [...el.querySelectorAll<HTMLElement>('thead th')], edge = el.getBoundingClientRect().right + 2, gone = all.filter((h) => h.getBoundingClientRect().right > edge)
      set(gone.length ? [gone[0]!.textContent, gone.length > 1 ? gone.at(-1)!.textContent : ''].filter(Boolean).join(' to ') : '')
    }
    const ro = new ResizeObserver(look)
    ro.observe(el)
    ro.observe(el.firstElementChild!)
    el.addEventListener('scroll', look, { passive: true })
    return () => { ro.disconnect(); el.removeEventListener('scroll', look) }
  }, [props.rest, props.heads.length])
  return (<>
    {out ? <button type="button" class="stats-rest" aria-label={`Show ${out}`} onClick={() => box.current!.scrollBy({ left: box.current!.clientWidth - 150, behavior: 'smooth' })}>{out}<Icon name="caret-right" size={16} /></button> : null}
    <div ref={box} class="stats-scroll" tabIndex={0} role="region" aria-label={`${props.name}, scrolls sideways`} data-hover={props.hover}>
      <table class={`stats-table ${props.class}`} aria-describedby={props.by}>
        <thead><tr>{props.heads.map((c, k) => <th scope="col" key={c} title={props.tips?.[k]}>{c}</th>)}{more ? <th class="end"><span class="app-sr">More</span></th> : null}</tr></thead>
        <tbody>
          {props.rows.map((r) => (
            <tr key={r.key} class={r.class} onClick={r.onClick} data-still={r.onClick ? undefined : ''} onContextMenu={more && ((e) => { e.preventDefault(); more(r, e) })}>
              <th scope="row">{r.head}</th>
              {r.cells.map((c, k) => (c && typeof c === 'object' && 'type' in c && c.type === 'td' ? c : <td key={k}>{c}</td>))}
              {more ? <td class="end"><MoreButton name={`${r.key}`} onClick={(e) => more(r, e)} /></td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </>)
}
/** Where the menu opens: at the pointer for the right button, else at the three dots. */
export const placeOf = (e: MouseEvent): HTMLElement | readonly [number, number] => (e.type === 'contextmenu' && (e.clientX || e.clientY) ? [e.clientX, e.clientY] : e.currentTarget as HTMLElement)
export const MoreButton = (props: { name: string; onClick: (e: MouseEvent) => void }) => (
  <button type="button" class="dots" aria-haspopup="menu" aria-label={`${props.name}: more`} title="More" onClick={(e) => { e.stopPropagation(); props.onClick(e) }}><Icon name="dots-three" size={20} /></button>
)

const Turn = ({ way }: { way: 'left' | 'right' }) => <svg class={`turn ${way}`} viewBox="0 0 16 16" aria-hidden="true"><path d="M12 14V9.500A3.500 3.500 0 0 0 8.500 6H3.500M6.500 2.800 3.300 6l3.200 3.200" /></svg>
/** ▶ C5 and which way it turns. `play` null: nothing to play. */
export function CornerName(props: { name: string; way?: 'left' | 'right' | null; play: (() => void) | null; says: string }) {
  return (
    <span class="cn">
      <button type="button" class="stats-go cn-play" disabled={!props.play} aria-label={props.says} title={props.play ? props.says : undefined} onClick={(e) => { e.stopPropagation(); props.play?.() }}><Icon name="play" size={14} fill /></button>
      <b>{props.name}</b>{props.way ? <Turn way={props.way} /> : null}
    </span>
  )
}
/** A row's own name, pressed for what the row does. */
export const Go = (props: { onClick: () => void; says: string; on?: boolean; off?: boolean; children: ComponentChildren }) => (
  <button type="button" class="stats-go" disabled={props.off} aria-pressed={props.on} aria-label={props.says} onClick={(e) => { e.stopPropagation(); props.onClick() }}>{props.children}</button>
)
