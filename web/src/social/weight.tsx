// My weight, taken off every lap I shared at once (WEB-292): from Settings, and from where it is typed and it is chosen who sees it. The next lap
// is not offered it either: what is offered is the last lap's. A file that was saved or sent is out of reach, and that is said.
import { useState } from 'preact/hooks'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { api } from './api'
import { refreshFeed } from './kept'
import { failed, plural } from './ui'
import './setup.css'

function Ask(props: { n: number; close: () => void; done: () => void }) {
  const [busy, hold] = useState(false), [error, say] = useState<string | null>(null)
  const go = async () => {
    hold(true)
    say(null)
    try {
      const n = await api.unweigh()
      refreshFeed()
      props.close()
      props.done()
      toast(`Weight removed from ${plural(n, 'lap')}`)
    } catch (e) { say(failed(e)); hold(false) }
  }
  return (
    <div class="su-off">
      <p>It goes from {plural(props.n, 'lap')} you shared, and is not offered for the next one. Kart type and tyre age stay.</p>
      <p>Lap files and backups you already saved or sent still hold it: they can’t be called back.</p>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <button type="button" class="k-btn danger wide" disabled={busy} onClick={() => void go()}>Remove my weight</button>
    </div>
  )
}
/** `n`: how many laps have it now. */
export const openUnweigh = (n: number, done: () => void): void => void openSheet({ title: 'Remove my weight' }, (close) => <Ask n={n} close={close} done={done} />)
