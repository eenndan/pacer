// Choices, loading, nothing there (WEB-203).
import type { ComponentChildren } from 'preact'
import { Icon, type IconName } from './Icon'
import { TrackArt, type ArtLine } from './TrackArt'
import './kit.css'

export interface Option<T extends string> { value: T; label: string; icon?: IconName; /** A page of its own: a link then, not a choice. */ href?: string }
/** `look`: 'pill' one of a few on a ground; 'tabs' words with a line, that scroll where there is no room. */
export function Segmented<T extends string>(props: { options: readonly Option<T>[]; value: T; onChange?: (v: T) => void; label: string; look?: 'pill' | 'tabs'; class?: string }) {
  const { options, value } = props, links = options.some((o) => o.href), i = Math.max(0, options.findIndex((o) => o.value === value))
  const key = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step || links) return
    e.preventDefault()
    const n = (i + step + options.length) % options.length, box = e.currentTarget as HTMLElement
    props.onChange?.(options[n]!.value)
    box.querySelectorAll<HTMLElement>('button')[n]?.focus()
  }
  const Box = links ? 'nav' : 'div'
  return (
    <Box class={`${props.look === 'tabs' ? 'k-tabs' : 'k-seg'} ${props.class ?? ''}`} role={links ? undefined : 'radiogroup'} aria-label={props.label} style={{ '--n': options.length, '--i': i }} onKeyDown={key}>
      {props.look === 'tabs' ? null : <span class="k-seg-on" aria-hidden="true" />}
      {options.map((o) => {
        const on = o.value === value, in_ = <>{o.icon ? <Icon name={o.icon} size={18} fill={on} /> : null}{o.label}</>
        return o.href ? <a key={o.value} href={o.href} aria-current={on ? 'page' : undefined}>{in_}</a>
          : <button key={o.value} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => props.onChange?.(o.value)}>{in_}</button>
      })}
    </Box>
  )
}

/** With `onClick` a button (`on`: pressed or not), with `href` a link, else a small tag. */
export function Chip(props: { children: ComponentChildren; icon?: IconName; on?: boolean; onClick?: (e: MouseEvent) => void; href?: string; label?: string; class?: string }) {
  const { on, icon } = props, cls = `k-chip ${props.class ?? ''}`, in_ = <>{icon ? <Icon name={icon} size={18} fill={on} /> : null}{props.children}</>
  if (props.href) return <a class={cls} href={props.href} aria-current={on ? 'true' : undefined} aria-label={props.label}>{in_}</a>
  if (props.onClick) return <button type="button" class={cls} aria-pressed={on} aria-label={props.label} onClick={props.onClick}>{in_}</button>
  return <span class={`${cls} tag`}>{in_}</span>
}

/** The room of what is coming, in its exact size: px, or any css length. */
export const Skeleton = (props: { w?: number | string; h?: number | string; ratio?: string; radius?: number | string; class?: string }) => (
  <span class={`k-skel ${props.class ?? ''}`} aria-hidden="true" style={{ width: px(props.w ?? '100%'), height: px(props.h), aspectRatio: props.ratio, borderRadius: px(props.radius) }} />
)
const px = (v?: number | string) => (typeof v === 'number' ? `${v}px` : v)

/** Nothing here yet: a drawing, one line, one filled button; `children` under them (three drivers to follow, say). */
export function Empty(props: { title: string; line?: string; icon?: IconName; art?: ArtLine; action?: { label: string; href?: string; onClick?: (e: MouseEvent) => void }; children?: ComponentChildren }) {
  const { action: a } = props
  return (
    <div class="k-empty">
      {props.art ? <TrackArt line={props.art} /> : <Icon name={props.icon ?? 'flag-checkered'} size={56} class="k-empty-icon" />}
      <p class="k-head">{props.title}</p>
      {props.line ? <p class="k-meta">{props.line}</p> : null}
      {a ? a.href ? <a class="k-btn primary" href={a.href}>{a.label}</a> : <button type="button" class="k-btn primary" onClick={a.onClick}>{a.label}</button> : null}
      {props.children}
    </div>
  )
}
