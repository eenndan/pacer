// The sentence of whoQuicker.ts, where two laps stand on a card.
import type { LapPost } from '../social/contracts'
import { called, resultOf } from './whoQuicker'
import './Result.css'

/** `all`: how sure in any case; else only of two that are level, for that is what the sentence leaves open. */
export function Result(props: { a: LapPost; b: LapPost; all?: boolean; /** What a lap's driver is called; "You" where it is the reader's, unless said. */ called?: (p: LapPost) => string; /** The numbers beside the two, b's first. */ no?: readonly [number, number]; class?: string }) {
  const { says, sure, level } = resultOf(props.b, props.a, { names: called(props.b, props.a, props.called, props.no) })
  return <span class={`cr ${props.class ?? ''}`}><b>{says}</b>{(props.all || level) && sure ? <small>{sure}</small> : null}</span>
}
