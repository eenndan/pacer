// Whether a person asks (SRV-98): Cloudflare's Turnstile before a code is sent, and its rate limiting binding before anything else is looked at. Neither is there until the owner has set it up (docs/DEPLOY.md, section 8),
// and then nothing of the page changes: it is cut off from every other host, and stays so. The check is a small window at a host of its own, `check.` before the page's, which answers nothing else: a script of somebody
// else's at the page's own address could write into what the page keeps in the browser, and be the page at the next visit, whatever its policy says.
import { SocialError } from '../../web/src/social/contracts'
import { CHECK_CHANNEL } from './checked'
import type { Ctx, Env } from './ctx'
import { addressOf } from './limit'

const CLOUDFLARE = 'https://challenges.cloudflare.com', LOCAL = /^(check\.)?(localhost|127\.0\.0\.1)$/
/** Where it is asked. A stand-in on this machine for trying it, never at an address of the world: ready.ts shuts a server that names one there. */
const hostOf = (env: Env, req: Request): string => (env.TURNSTILE_AT && LOCAL.test(new URL(req.url).hostname) && /^http:\/\/127\.0\.0\.1:\d+$/.test(env.TURNSTILE_AT) ? env.TURNSTILE_AT : CLOUDFLARE)
export const checks = (env: Env): boolean => !!(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET)
/** Its host on a developer's machine, where ready.ts knows no other name than the machine's own. */
export const checkHere = (env: Env, req: Request): boolean => env.STAGE === 'local' && new URL(req.url).hostname === 'check.localhost'

/** `script`: runs in it, with this nonce alone; `at`: the one other host it may take a script and a frame from. */
function small(script: string, words: string, at = '', more = ''): Response {
  const nonce = crypto.randomUUID().replaceAll('-', '')
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Are you a person? · Pacer</title>
<style nonce="${nonce}">body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:20px;padding:20px;box-sizing:border-box;font:16px/1.4 system-ui,sans-serif;background:#0b0b0d;color:#f4f4f5;text-align:center}h1{font-size:22px;margin:0}p{margin:0;max-width:34ch;color:#a1a1aa}#w{min-height:65px}</style>
<h1>Are you a person?</h1><div id="w"></div><p id="s" role="status">${words}</p>
<script nonce="${nonce}">const say = (t) => { document.getElementById('s').textContent = t }, given = location.hash.slice(1); ${script}</script>${more.replace('NONCE', nonce)}</html>`, { headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'origin', 'Cross-Origin-Opener-Policy': 'same-origin', 'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'${at && ` ${at}`}; style-src 'nonce-${nonce}'${at && `; frame-src ${at}`}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` } })
}
/** All that `check.<host>` answers, and `/checked` at the page's own. Null: neither. What is passed goes back by the address, to the page's host and no other, and from there by a channel to the page that opened it. */
export function checkPage(env: Env, req: Request): Response | null {
  const url = new URL(req.url), get = req.method === 'GET'
  if (url.hostname.startsWith('check.')) {
    if (!checks(env) || !get || url.pathname !== '/') return new Response('Nothing here.\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
    const at = hostOf(env, req), key = JSON.stringify(env.TURNSTILE_SITE_KEY).replace(/</g, '\\u003c'), back = JSON.stringify(`${url.protocol}//${url.host.slice(6)}/checked`).replace(/</g, '\\u003c')
    return small(`
const no = () => say("It didn't work. Close this window and try again, or use a passkey."), slow = setTimeout(no, 15000)
window.go = () => turnstile.render('#w', { sitekey: ${key}, action: 'code', theme: 'dark', callback: (token) => location.replace(${back} + '#' + encodeURIComponent(given) + '.' + encodeURIComponent(token)), 'error-callback': no })
addEventListener('error', (e) => { if (e.target instanceof HTMLScriptElement) no() }, true)
new MutationObserver(() => { if (document.querySelector('#w > *')) clearTimeout(slow) }).observe(document.getElementById('w'), { childList: true })
`, 'This takes a moment, and then it goes on.', at, `<script nonce="NONCE" src="${at}/turnstile/v0/api.js?render=explicit&amp;onload=go" async></script>`)
  }
  if (url.pathname !== '/checked' || !get || !checks(env)) return null
  return small(`const [of, token] = given.split('.', 1).concat(given.slice(given.indexOf('.') + 1)).map(decodeURIComponent)
new BroadcastChannel('${CHECK_CHANNEL}').postMessage({ of, token }); history.replaceState(null, '', location.pathname); setTimeout(() => close(), 60)`, 'Done. You can close this window.')
}
/** What Cloudflare says of a proof that is none; anything else it says is about us, or it. */
const NONE = new Set(['missing-input-response', 'invalid-input-response', 'timeout-or-duplicate'])
/** Whether what came from that page is what Cloudflare gave out: at that host, for this, and not used before. Not known is no. */
export async function passed(c: Ctx, token: unknown): Promise<boolean> {
  if (typeof token !== 'string' || !token || token.length > 2048) return false
  let r: { success?: unknown; hostname?: unknown; action?: unknown; 'error-codes'?: unknown }
  const cannot = (e: unknown): never => { c.failed('check', e); throw new SocialError('unavailable', "We can't check that now. Try again in a moment, or use a passkey.") }
  try {
    const a = await fetch(`${hostOf(c.env, c.req)}/turnstile/v0/siteverify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret: c.env.TURNSTILE_SECRET, response: token }), signal: AbortSignal.timeout(8000) })
    r = await a.json()
  } catch (e) { return cannot(e) }
  if (r.success === true) {
    const ours = r.action === 'code' && r.hostname === `check.${new URL(c.req.url).hostname}`
    // Given out for another host: somebody brought it along, or the keys are not this host's (those for trying are none's). The second keeps everybody out, so it is counted.
    if (!ours) c.failed('check', new Error('Turnstile: a proof for another host or another act'))
    return ours
  }
  const why = Array.isArray(r['error-codes']) ? r['error-codes'].filter((x): x is string => typeof x === 'string' && /^[a-z-]{1,60}$/.test(x)) : []
  // A secret that is not right would keep every stranger out, and nobody would know why.
  return why.length && why.every((x) => NONE.has(x)) ? false : cannot(new Error(`Turnstile: ${why.join(', ') || 'no reason'}`))
}

/** Before the database is asked anything: so many requests from one address, by Cloudflare's own count, which costs nothing. Null: go on, as where it is not set up, or does not answer. */
export async function tooFast(c: Ctx, media: boolean): Promise<Response | null> {
  const by = media ? c.env.RATE_MEDIA : c.env.RATE
  if (!by) return null
  try { if ((await by.limit({ key: addressOf(c) })).success) return null } catch (e) { c.failed('rate', e); return null }
  return new Response(JSON.stringify({ error: { code: 'unavailable', message: 'That was a lot at once. Try again in a minute.' } }), { status: 429, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Retry-After': '60' } })
}
