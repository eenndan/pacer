// Whether a person asks (SRV-98): Cloudflare's Turnstile before a code is sent to who was never in the account, and its rate limiting binding before anything else is looked at. Neither is there until the owner
// has set it up (docs/DEPLOY.md, section 8), and then nothing of the page changes: the check is a small page of its own, for the page itself is cut off from every other host, and stays so.
import { SocialError } from '../../web/src/social/contracts'
import { CHECK_CHANNEL } from './checked'
import type { Ctx, Env } from './ctx'
import { addressOf } from './limit'

const CLOUDFLARE = 'https://challenges.cloudflare.com'
/** Where it is asked. A stand-in on this machine for trying it, never at an address of the world: ready.ts shuts a server that names one there. */
const hostOf = (env: Env, req: Request): string => (env.TURNSTILE_AT && /^(localhost|127\.0\.0\.1)$/.test(new URL(req.url).hostname) && /^http:\/\/127\.0\.0\.1:\d+$/.test(env.TURNSTILE_AT) ? env.TURNSTILE_AT : CLOUDFLARE)
export const checks = (env: Env): boolean => !!(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET)

/** GET /check: opened in a window of its own by who asks for a code. What is passed goes to the page it was opened from, by a channel of this very address, and is good once, for five minutes. The foreign script in it
 *  may show its own frame and nothing else: it can ask nothing of this server, nor send anything anywhere from here. */
export function checkPage(env: Env, req: Request): Response | null {
  if (!checks(env) || new URL(req.url).pathname !== '/check' || req.method !== 'GET') return null
  const at = hostOf(env, req), nonce = crypto.randomUUID().replaceAll('-', '')
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Are you a person? · Pacer</title>
<style nonce="${nonce}">body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:20px;padding:20px;box-sizing:border-box;font:16px/1.4 system-ui,sans-serif;background:#0b0b0d;color:#f4f4f5;text-align:center}h1{font-size:22px;margin:0}p{margin:0;max-width:34ch;color:#a1a1aa}#w{min-height:65px}</style>
<h1>Are you a person?</h1><div id="w"></div><p id="s" role="status">This takes a moment, and then the code is sent.</p>
<script nonce="${nonce}">
const say = (t) => { document.getElementById('s').textContent = t }, of = location.hash.slice(1)
window.go = () => turnstile.render('#w', { sitekey: ${JSON.stringify(env.TURNSTILE_SITE_KEY).replace(/</g, '\\u003c')}, action: 'code', theme: 'dark',
  callback: (token) => { new BroadcastChannel('${CHECK_CHANNEL}').postMessage({ of, token }); say('Done. You can close this window.'); setTimeout(() => close(), 60) },
  'error-callback': () => { say("It didn't work. Close this window and try again, or use a passkey.") } })
</script><script nonce="${nonce}" src="${at}/turnstile/v0/api.js?render=explicit&amp;onload=go" async></script></html>`
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'origin', 'Cross-Origin-Opener-Policy': 'same-origin', 'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}' ${at}; style-src 'nonce-${nonce}'; frame-src ${at}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` } })
}
/** Whether what came from that page is what Cloudflare gave out: here, for this, and not used before. Not known is no. */
export async function passed(c: Ctx, token: unknown): Promise<boolean> {
  if (typeof token !== 'string' || !token || token.length > 2048) return false
  let r: { success?: unknown; hostname?: unknown; action?: unknown }
  try {
    const a = await fetch(`${hostOf(c.env, c.req)}/turnstile/v0/siteverify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret: c.env.TURNSTILE_SECRET, response: token }), signal: AbortSignal.timeout(8000) })
    r = await a.json()
  } catch (e) {
    c.failed('check', e)
    throw new SocialError('unavailable', "We can't check that now. Try again in a moment, or use a passkey.")
  }
  return r.success === true && r.action === 'code' && r.hostname === new URL(c.req.url).hostname
}

/** Before the database is asked anything: so many requests from one address, by Cloudflare's own count, which costs nothing. Null: go on, as where it is not set up, or does not answer. */
export async function tooFast(c: Ctx, media: boolean): Promise<Response | null> {
  const by = media ? c.env.RATE_MEDIA : c.env.RATE
  if (!by) return null
  const ok = await by.limit({ key: addressOf(c) }).then((r) => r.success, () => true)
  return ok ? null : new Response(JSON.stringify({ error: { code: 'unavailable', message: 'That was a lot at once. Try again in a minute.' } }), { status: 429, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Retry-After': '60' } })
}
