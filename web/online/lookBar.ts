// What stands over the page while one looks at it as others do (look.ts): as whom, the other of the two, and the way back. A page of somebody else's is not gone to: it would be shown as to a stranger.
import './look.css'
import { iconEl } from '../src/kit/Icon'
import { toast } from '../src/kit/toast'
import { ONLY, lookHref, type As } from './look'

const WHO: readonly (readonly [As, string, string])[] = [['anybody', 'Anybody', 'Who doesn’t follow you sees this'], ['follower', 'A follower', 'Whoever follows you sees this']]
/** The driver's page this began at, or the one of the lap's driver, is as far as it goes; and laps. */
const goes = (hash: string): boolean => /^#\/(lap|u|session)\//.test(hash)
const out = (): void => location.replace(`${location.pathname}${/^#\/(lap|session)\//.test(location.hash) ? location.hash : '#/me'}`)
export function bar(as: As): void {
  const box = document.createElement('div'), say = document.createElement('p'), pick = document.createElement('div'), done = document.createElement('button')
  box.id = 'as'
  box.setAttribute('role', 'region')
  box.setAttribute('aria-label', 'As others see it')
  const [, , who] = WHO.find(([w]) => w === as)!
  say.append(iconEl('eye', 18), who)
  pick.className = 'as-pick'
  for (const [w, name] of WHO) { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.setAttribute('aria-pressed', String(w === as)); b.onclick = () => { if (w !== as) location.replace(lookHref(w, location.hash)) }; pick.append(b) }
  done.type = 'button'
  done.className = 'as-done'
  done.textContent = 'Done'
  done.onclick = out
  box.append(say, pick, done)
  document.body.prepend(box)
  let at = goes(location.hash) ? location.hash : ''
  const no = (): void => void toast(ONLY)
  addEventListener('click', (e) => {
    const a = (e.target as Element).closest?.('a[href]')
    if (!a || goes(a.getAttribute('href')!)) return
    e.preventDefault()
    e.stopPropagation()
    no()
  }, true)
  addEventListener('hashchange', () => { if (goes(location.hash)) at = location.hash; else if (at) { location.replace(at); no() } else out() })
}
