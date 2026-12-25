// Phosphor icons, inlined (WEB-203). Regular is off, `fill` is on: that swap is the selected state.
import { ICONS, type IconName } from './icons'
import './kit.css'
export type { IconName }

export function Icon(props: { name: IconName; fill?: boolean; /** Its halves in the two laps' colours: Compare, wherever it is the way in. */ two?: boolean; size?: number; class?: string; /** Said by a screen reader; without it the icon is decoration. */ label?: string }) {
  const { size = 24, label } = props, p: readonly [string, string?] = ICONS[props.name], d = (props.fill && p[1]) || p[0]
  return (
    <svg class={`k-icon ${props.two ? 'two' : ''} ${props.class ?? ''}`} width={size} height={size} viewBox="0 0 256 256" fill="currentColor" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
      <path d={d} />{props.two ? <path class="b" d={d} /> : null}
    </svg>
  )
}

/** The same for code without Preact. `both`: the regular and the filled drawing, of which css shows one (`[aria-current] .on`). */
export function iconEl(name: IconName, size = 24, both = false): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), p: readonly [string, string?] = ICONS[name]
  for (const [k, v] of Object.entries({ class: 'k-icon', width: size, height: size, viewBox: '0 0 256 256', fill: 'currentColor', 'aria-hidden': 'true' })) svg.setAttribute(k, String(v))
  for (const [cls, d] of [['off', p[0]], ['on', both ? p[1] : undefined]] as const) {
    if (!d) continue
    const path = document.createElementNS(NS, 'path')
    path.setAttribute('d', d)
    if (both && p[1]) path.setAttribute('class', cls)
    svg.append(path)
  }
  return svg
}
