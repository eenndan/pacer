// What a lap was driven with, on its page (WEB-283), and what of it is different beside another lap: typed by the drivers, never a time.
import { lapTime } from '../app/format'
import { Icon } from '../kit/Icon'
import type { LapPost } from './contracts'
import { apart, said } from './setup'
import './setupLine.css'

export function SetupLine(props: { post: LapPost; beside?: LapPost }) {
  const { post, beside } = props, all = said(post.setup), who = post.setup?.weightFor, far = beside ? apart(post.setup, beside.setup) : []
  if (!all.length) return null
  return (
    <div class="lp-setup">
      <p><Icon name="gauge" size={18} /><span>{all.join(' · ')}{who && who !== 'public' ? <small><Icon name="lock-simple" size={14} />{who === 'private' ? 'only you see the weight' : 'followers see the weight'}</small> : null}</span></p>
      {far.length ? <p class="lp-far"><span>Beside {beside!.mine ? 'your' : `${beside!.author.name}’s`} {lapTime(beside!.lapTimeS)}:</span> <b>{far.join(' · ')}</b></p> : null}
    </div>
  )
}
