// What the settings are made of (WEB-266): a group under its name, and a row of it with what is set at its end.
import type { ComponentChildren } from 'preact'
import { Icon, type IconName } from '../kit/Icon'
import './settings.css'

export const Group = (props: { id: string; title: string; children: ComponentChildren }) => (
  <section class="set-group" aria-labelledby={props.id}><h2 id={props.id} tabIndex={-1}>{props.title}</h2><div class="st-box">{props.children}</div></section>
)
/** `wide`: what is set goes under the words on a phone. */
export const Line = (props: { icon: IconName; title: string; line?: string; wide?: boolean; children?: ComponentChildren }) => (
  <div class={`st-line ${props.wide ? 'wide' : ''}`}><Icon name={props.icon} size={22} /><span><b>{props.title}</b>{props.line ? <small>{props.line}</small> : null}</span>{props.children}</div>
)
/** One of a few: what it is now, and a press opens the choice. */
export const Pick = (props: { icon: IconName; title: string; now: string; onClick: () => void }) => (
  <button type="button" class="st-line" aria-haspopup="dialog" onClick={props.onClick}><Icon name={props.icon} size={22} /><span><b>{props.title}</b></span><em>{props.now}</em><Icon name="caret-right" size={18} class="st-go" /></button>
)
