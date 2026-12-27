// The screen a video is added on (WEB-260): two laps of one track, one against the other, behind its words. index.html has the words and their place.
import { render } from 'preact'
import { useCouple } from '../community/couple'
import { Duo } from '../community/Shot'
import { lapLevel } from '../compare/level'
import { DeltaPill, LapTime } from '../kit/marks'
import { Avatar } from '../kit/Avatar'
import type { LapPost } from './contracts'
import './openHero.css'

const Side = ({ p, class: c }: { p: LapPost; class: string }) => <span class={`oh-who ${c}`}><Avatar user={p.author} size={32} /><span><b>{p.author.name}</b><LapTime s={p.lapTimeS} size="m" /></span></span>
function Hero() {
  const two = useCouple()
  return two ? (
    <Duo a={two[0]} b={two[1]} ratio="4:5" look="fit" class="oh">
      <Side p={two[0]} class="l" /><Side p={two[1]} class="r" />
      <DeltaPill s={two[1].lapTimeS - two[0].lapTimeS} level={lapLevel(two[0], two[1])} size="l" class="oh-gap" />
      <span class="k-chip tag oh-tag">Sample</span>
    </Duo>
  ) : null
}
export function openHero(): void {
  const drop = document.getElementById('drop')
  if (!drop || document.getElementById('hero')) return
  const box = document.createElement('div')
  box.id = 'hero'
  box.setAttribute('aria-hidden', 'true')
  drop.prepend(box)
  render(<Hero />, box)
}
