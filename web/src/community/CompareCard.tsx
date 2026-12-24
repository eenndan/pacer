// One lap, or two laps compared, drawn small (WEB-204). A first form; its props stay.
import type { Attached } from './types'
import { hrefOf } from './attach'
export function CompareCard(props: { of: Attached; /** Instead of going to the page. */ onOpen?: () => void; class?: string }) {
  const { of } = props
  return of.gone ? <p class="cc-gone">This isn't here any more.</p> : <a class={props.class} href={hrefOf(of.ref)}>{of.title}</a>
}
