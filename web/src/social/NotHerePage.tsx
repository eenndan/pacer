// A page whose thing is not here any more, or could not be read (WEB-260): the track at sundown, what is the matter, and the way on.
import { Dusk } from './First'
import './first.css'
import { Heading } from './ui'

export interface GoneProps { title: string; label: string; href: string; retry?: () => void }
export default function Gone(props: GoneProps) {
  return (
    <div class="fst gone" data-theme="dark">
      <Dusk />
      <div class="fst-in">
        <Heading title={props.title.replace(/\.$/, '')} class="fst-title" />
        <div class="fst-do"><a class="k-btn primary" href={props.href}>{props.label}</a>{props.retry ? <button type="button" class="k-btn" onClick={props.retry}>Try again</button> : null}</div>
      </div>
    </div>
  )
}
