// One of a few, as chips under their name (WEB-217): what a form had a select for. With a `name`, a form's data has it too.
import { useState } from 'preact/hooks'
import { Chip } from '../kit/controls'

export function Pick<T extends string>(props: { label: string; options: readonly (readonly [T, string])[]; value: T; onChange?: (v: T) => void; name?: string }) {
  const [own, set] = useState(props.value), v = props.onChange ? props.value : own
  return (
    <div class="full gr-pick" role="group" aria-label={props.label}>
      <span>{props.label}</span>
      <div class="gr-chips">{props.options.map(([o, t]) => <Chip key={o} on={o === v} onClick={(e) => { e.preventDefault(); (props.onChange ?? set)(o) }}>{t}</Chip>)}</div>
      {props.name ? <input type="hidden" name={props.name} value={v} /> : null}
    </div>
  )
}
