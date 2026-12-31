// What a page that was closed on the way had sent, and that will not go any more: refused by then, too old, or a change that is right only at once (due.ts; SRV-101). It said "not there", and the words were nowhere.
import { openSheet } from '../src/kit/Sheet'
import { toast } from '../src/kit/toast'
import { ago } from '../src/kit/time'
import { read, unread, type Unsent } from './due'

const KINDS: [RegExp, string][] = [[/messages\/send/, 'Message'], [/comment/i, 'Comment'], [/\/say/, 'Message'], [/review/i, 'Review'], [/analys/i, 'Comparison'], [/stor/i, 'Story'], [/updateMe/, 'Profile'], [/collection/i, 'Collection'], [/club/i, 'Club'], [/social\/(share|editPost)/, 'Lap'], [/privacy|visibility/i, 'Who sees what you post']]
const nameOf = (u: Unsent): string => KINDS.find(([r]) => r.test(u.path))?.[1] ?? 'Something you pressed'
const Body = ({ all, close }: { all: Unsent[]; close: () => void }) => (
  <div class="off-unsent">
    {all.map((u) => (
      <section key={u.id}><h3>{nameOf(u)} <span class="k-meta">{ago(u.at)}</span></h3><p class="k-meta">{u.no}</p>
        {u.words ? <><p class="off-words">{u.words}</p><button type="button" class="k-btn small" onClick={() => void navigator.clipboard.writeText(u.words!).then(() => toast('Copied'), () => toast('Select the words to copy them', { bad: true }))}>Copy the words</button></> : null}</section>
    ))}
    <button type="button" class="k-btn primary wide" onClick={close}>Done</button>
  </div>
)
let up = false
export async function tellUnsent(): Promise<void> {
  const all = unread()
  if (up || !all.length) return
  up = true
  // Read once somebody says so: gone with Back, or a tap beside it, it comes again the next time. It is the only copy.
  await openSheet({ title: 'This did not get there' }, (close) => <Body all={all} close={() => { read(all); close() }} />)
  up = false
}
