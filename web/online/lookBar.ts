// What stands over the page while one looks at it as others do (look.ts): as whom, the other of the two, and the way back. Nobody else's page is gone to: it would be shown as to a stranger.
import './look.css'
import { iconEl } from '../src/kit/Icon'
import { toast } from '../src/kit/toast'
import type { LapPost, UserProfile } from '../src/social/contracts'
import { to } from '../src/social/routes'
import { ONLY, type As } from './look'
import { ask } from './wire'

const WHO: readonly (readonly [As, string, string])[] = [['anybody', 'Anybody', 'Who doesn’t follow you sees this'], ['follower', 'A follower', 'Whoever follows you sees this']]
/** Whose club, or a day of it, is at this address. */
const clubIn = (hash: string): string | undefined => { const m = /^#\/(?:club|clubday)\/([^/?]+)/.exec(hash); try { return m ? decodeURIComponent(m[1]!) : undefined } catch { return undefined } }
const said = new URLSearchParams(location.search), of = said.get('of') ?? '', club = clubIn(location.hash) === of, n = Number(said.get('n') ?? NaN), lapIn = (hash: string): string | undefined => /^#\/(?:lap|session)\/([^/?]+)/.exec(hash)?.[1]
/** From a club to its drivers and their laps as well: to somebody outside those are as anybody has them, and "what does she get if she presses his name" had no answer. */
const goes = (hash: string): boolean => club ? clubIn(hash) === of || !!lapIn(hash) || /^#\/u\/[^/?]/.test(hash) : !!lapIn(hash) || hash.split('?')[0] === to.user(of)
const out = (): void => location.replace(`${location.pathname}${club ? (clubIn(location.hash) === of ? location.hash : to.club(of)) : lapIn(location.hash) ? location.hash : '#/me'}`)
export function bar(as: As): void {
  const box = document.createElement('div'), say = document.createElement('p'), pick = document.createElement('div'), done = document.createElement('button'), many = document.createElement('small')
  box.id = 'as'
  box.setAttribute('role', 'region')
  box.setAttribute('aria-label', 'As others see it')
  const [, , who] = WHO.find(([w]) => w === as)!, text = document.createElement('span')
  text.append(club ? 'Who is not in the club sees this' : who, many)
  if (club) many.textContent = 'Not here: its news, who comes, and laps for followers'
  say.append(iconEl('eye', 18), text)
  pick.className = 'as-pick'
  for (const [w, name] of WHO) { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.setAttribute('aria-pressed', String(w === as)); b.onclick = () => { if (w === as) return; said.set('as', w); location.replace(`${location.pathname}?${said}${location.hash}`) }; pick.append(b) }
  done.type = 'button'
  done.className = 'as-done'
  done.textContent = 'Done'
  done.onclick = out
  box.append(say, ...(club ? [] : [pick]), done)
  document.body.prepend(box)
  // How many of one's laps are not among them: "5 Shared" on one's own page and "4 Laps" here, and nobody knew which, or whether that was all there was to see.
  if (n > 0) void ask<UserProfile>('social/user', [of]).then(({ stats }) => { const less = n - stats.laps; many.textContent = less > 0 ? `${less} of your ${n} laps ${less > 1 ? 'are' : 'is'} not here` : `All your ${n} laps are here` }, () => {})
  let at = ''
  const no = (): void => void toast(ONLY), back = (): void => { if (at) { location.replace(at); no() } else out() }
  /** A lap is known to be one's own once it is there. */
  const look = async (): Promise<void> => {
    const hash = location.hash, id = lapIn(hash)
    if (!goes(hash)) return back()
    if (id && !club && (await ask<LapPost>('social/post', [decodeURIComponent(id)]).then((p) => p.author.handle !== of, () => false))) { if (location.hash === hash) back(); return }
    if (location.hash === hash) at = hash
  }
  void look()
  addEventListener('hashchange', () => void look())
  addEventListener('click', (e) => {
    const a = (e.target as Element).closest?.('a[href]')
    if (!a || goes(a.getAttribute('href')!)) return
    e.preventDefault()
    e.stopPropagation()
    no()
  }, true)
}
