// What can always be done on Compare (WEB-288), whoever there is to compare with: my best before, my lap to a friend, a friend's file. With no lap of my
// own there is only the last: the others began with a file dialog nobody had asked for (SRV-79).
import { useMemo, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { Icon, type IconName } from '../kit/Icon'
import { toast } from '../kit/toast'
import { chooseLapFile } from '../social/openFile'
import { lineOf } from '../social/ui'
import { choicesFor, myLatest } from './choose'
import { hrefTo, openChoices } from './Choices'
import './ways.css'

export default function Ways() {
  const [mine, set] = useState<string | null | undefined>(undefined), [prev, setPrev] = useState<string | null | undefined>(undefined), [title, called] = useState('My best before')
  const asked = useMemo(async () => {
    const x = await myLatest(), all = x ? await choicesFor(x) : [], best = all.find((c) => c.kind === 'best' || c.kind === 'previous') ?? null   // the best there is, where that is not this lap: "before" held a last run against an earlier lap of the same run
    if (best) called(best.title)
    set(x && lapTime(x.post.lapTimeS))
    setPrev(best && lapTime(best.slot.post.lapTimeS))
    return { x, best }
  }, [])
  const run = (f: (got: Awaited<typeof asked>, from: HTMLElement) => unknown) => (e: MouseEvent) => { const from = e.currentTarget as HTMLElement; void asked.then((got) => (got.x ? f(got, from) : dispatchEvent(new Event('pacer:add')))).catch((x) => toast(lineOf(x), { bad: true })) }
  const way = (icon: IconName, title: string, line: string, go: (e: MouseEvent) => void) => <li><button type="button" onClick={go}><Icon name={icon} size={24} /><span><b>{title}</b><small class="tnum">{line}</small></span></button></li>
  const own = mine === undefined ? document.documentElement.dataset.mine !== undefined : mine !== null
  return (
    <ul class="ways">
      {own ? way('arrow-counter-clockwise', title, prev ? prev : prev === null ? 'None yet: pick another lap' : 'Against my last lap', run(({ x, best }) => { if (best) location.hash = hrefTo(x!, best.slot); else return openChoices(x!.key) })) : null}
      {own ? way('paper-plane-tilt', 'Send my lap', mine ? `${mine}, as a file` : 'As a file', run(({ x }, from) => import('./SendFriend').then((m) => m.sendKey(from, x!.key)))) : null}
      {way('folder-open', 'Open a file', "A friend's lap", chooseLapFile)}
    </ul>
  )
}
