// The one thing that was advised last, on Home (SRV-97.31): what came of it, once it was driven; and what is advised for next time as soon as something is. The driver of five track days came upon neither: "nothing I saw led me to it".
import { useEffect } from 'preact/hooks'
import { useLive } from '../community/use'
import { Icon } from '../kit/Icon'
import { to } from '../social/routes'
import { LAST, lasts } from './last'
import { askSaid } from './said'

/** Longer ago it is no news, and the list has it. */
const DAYS = 45
export default function LastSaid({ kept }: { /** When a corner was last put on the card for next time: that is newer, and stands there by itself. */ kept: number }) {
  const all = useLive(() => lasts.list(), [], [LAST]).data
  useEffect(() => void askSaid(), [])
  const x = all?.filter((l) => l.at > Date.now() - DAYS * 864e5).sort((a, b) => b.at - a.at)[0]
  if (!x || x.at < kept) return null
  return x.id === 'said' ? <a class="fd-open" href={to.review(x.review)}><Icon name="steering-wheel" size={20} /><span class="fd-kept"><span><b>C{x.n}</b> next time at {x.track}</span>{x.says ? <small class="fd-two">{x.by}: {x.says}</small> : null}</span><Icon name="caret-right" size={16} /></a>
    : <a class="fd-open" href="#/me?progress"><Icon name="chart-line" size={20} /><span class="fd-kept"><span>What {x.by} said for <b>C{x.n}</b>: <b class={x.tone}>{x.says}</b></span>{x.against ? <small>{x.against}</small> : null}</span><Icon name="caret-right" size={16} /></a>
}
