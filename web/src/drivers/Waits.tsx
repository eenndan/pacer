// What waits for the reader besides requests and duels (SRV-97.16): a question in a conversation that was read and not answered, and one inside a review of their own lap. Two of two pupils found the first by luck and the
// second had no place to be answered. And where nothing waits, it says so: "is there anything left for me to do?" had them look through five pages.
import { useLive } from '../community/use'
import { whoReads } from '../community/reader'
import { Avatar } from '../kit/Avatar'
import { ago } from '../kit/time'
import { toast } from '../kit/toast'
import { readMine } from '../reviews/mine'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { openOf } from './open'
import { STILL } from './still'
import { askedBack } from './waiting'

async function all() {
  let cut = false
  const [said, mine, me] = await Promise.all([openOf(), readMine(() => { cut = true }).catch(() => null), whoReads()]), back = askedBack(mine ?? [], Date.now(), me.muted)
  // "Nothing" only where all of it was read and nothing was left out, be it a request that is hidden here or a question of last season; without a server the invented drivers ask, which is not read here.
  return { all: [...said.all.filter((o) => o.says === 'Asked you'), ...back.all].sort((a, b) => a.at - b.at), none: !!import.meta.env.VITE_ONLINE && !said.all.length && !said.missed && !!mine && !cut && !back.left && !back.all.length }
}
/** As tall as the one sentence: most have nothing that waits. */
const Hold = () => <div style={{ minHeight: 'calc(20px + var(--s5))' }} />
/** `others`: so many stand over it already, under the same heading. */
export default function Waits({ others }: { others: number }) {
  const d = useLive(all, [], ['threads', 'reviews', 'review-marks', 'duels', ...STILL]).data
  if (!d) return <Hold />
  if (!d.all.length && (others || !d.none)) return null
  return <section class="ac-asks" aria-label="Questions to you">
    {d.all.length ? <>{others ? null : <h2 class="k-head">Waiting for your answer</h2>}<ol>{d.all.map((o) => <li key={`${o.href} ${o.text}`}><a class="ac-face" href={to.user(o.who.handle)} aria-label={o.who.name}><Avatar user={o.who} size={44} /></a><a class="ac-what" href={o.href}><span><b>{o.who.name}</b> {o.says === 'Asked you' ? 'asked you' : 'asks you in their review'}: <q>{o.text}</q></span><time>{ago(o.at, Date.now())}</time></a>{o.note ? <button type="button" class="k-btn small ac-strong" aria-haspopup="dialog" onClick={() => void import('../reviews/tell').then((m) => m.tellThem({ id: o.note!.id, text: o.text }, o.who)).catch((e) => toast(lineOf(e), { bad: true }))}>Answer</button> : <a class="k-btn small ac-strong" href={o.href}>Answer</a>}</li>)}</ol></>
      : <p class="k-meta" style={{ minHeight: '20px' }}>Nothing in your messages, reviews and duels waits for your answer.</p>}
  </section>
}
