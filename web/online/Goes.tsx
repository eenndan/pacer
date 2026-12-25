// What a share sends and what it does not (SRV-11), over the button that does it: open beside the words until the first lap was shared from here, else a line to press
// (open from the first step it lay over the times of the laps to choose from, on a phone).
import { useEffect, useState } from 'preact/hooks'
import { Icon } from '../src/kit/Icon'
import './online.css'

const KNOWN = 'pacer.online.told'
const known = (): boolean => { try { return localStorage.getItem(KNOWN) === '1' } catch { return false } }
export function Goes(props: { video: boolean; picture: boolean; whole: boolean; busy: boolean; last: boolean; day: boolean }) {
  const [was] = useState(known)
  useEffect(() => { if (props.busy) try { localStorage.setItem(KNOWN, '1') } catch { /* said again next time */ } }, [props.busy])
  return (
    <details class="on-goes" open={!was && props.last}>
      <summary><Icon name="info" size={18} /><span>What goes to the server</span><Icon name="caret-right" size={16} /></summary>
      <dl>
        <div><dt><Icon name="upload-simple" size={18} />Goes up</dt><dd>{props.whole ? "The laps' times, and the speed and line of the best" : "The lap's times, speed and line"}{props.day ? ', the day you drove' : ''}, your words{props.video ? ', and the video of this lap with its sound' : props.picture ? ', and the picture' : ''}</dd></div>
        <div><dt><Icon name="lock-simple" size={18} />Stays here</dt><dd>The recording, and where it was filmed</dd></div>
      </dl>
    </details>
  )
}
