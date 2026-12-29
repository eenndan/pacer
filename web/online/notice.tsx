// #/notice: a problem told in one's own words, also without an account (SRV-98). `?<link>`: where it is, already filled in.
import { useState } from 'preact/hooks'
import type { CheckFirst } from '../../server/src/checked'
import { Icon } from '../src/kit/Icon'
import type { PageProps } from '../src/pages/index'
import { Heading, lineOf, useAsync } from '../src/social/ui'
import { KeyLine } from './account'
import { person } from './signin'
import { ask } from './wire'
import './signin.css'

export default function Notice({ q }: PageProps) {
  const about = useAsync(() => ask<{ contact: string | null }>('more/notices/about'), [], 'still')
  const [where, setWhere] = useState(() => { try { return decodeURIComponent(q) } catch { return '' } }), [why, setWhy] = useState(''), [name, setName] = useState(''), [mail, setMail] = useState(''), [yes, tick] = useState(false)
  const [busy, set] = useState(false), [error, say] = useState<string | null>(null), [ref, sent] = useState('')
  const contact = about.data?.contact, write = contact ? <p class="k-meta">Or write to <a class="k-link" href={`mailto:${contact}`}>{contact}</a>. A person reads both.</p> : null
  const go = async (e: Event) => {
    e.preventDefault()
    if (busy) return
    set(true)
    say(null)
    const draft = { where, why, true: yes, ...(name.trim() ? { name } : {}), ...(mail.trim() ? { mail } : {}) }, tell = (token?: string) => ask<{ ref: string } | CheckFirst>('more/notices/tell', [draft, token])
    try {
      let a = await tell()
      if ('check' in a) { const token = await person('A small window asks once, then your report is sent.'); a = token ? await tell(token) : a }
      if ('check' in a) throw new KeyLine('Nothing was sent.')
      sent(a.ref)
      scrollTo(0, 0)
    } catch (x) { say(x instanceof KeyLine ? x.message : lineOf(x)) }
    set(false)
  }
  if (ref) return (
    <div class="si nt"><div class="k-top"><Heading title="We have your report" /></div>
      <p>Its number is <b class="tnum">{ref}</b>. A person looks at it and decides{mail.trim() ? <>. Then we write to <b>{mail.trim()}</b></> : ''}.</p>
      <a class="k-btn primary" href="#/">Back to Home</a>{write}</div>
  )
  return (
    <form class="si nt" onSubmit={(e) => void go(e)}>
      <div class="k-top"><Heading title="Report a problem" /></div>
      <p class="k-meta">Something here that is against the law, that shows you or your child without your consent, or a decision of ours you think is wrong. You need no account.</p>
      <label>Where is it?<input required maxLength={500} placeholder="A link, or say where" value={where} onInput={(e) => { setWhere(e.currentTarget.value); say(null) }} /></label>
      <label>What is wrong with it?<textarea required rows={5} maxLength={3000} value={why} onInput={(e) => { setWhy(e.currentTarget.value); say(null) }} /></label>
      <label>Your name<input autocomplete="name" maxLength={100} value={name} onInput={(e) => setName(e.currentTarget.value)} /></label>
      <label>Your e-mail<input type="email" autocomplete="email" autocapitalize="none" spellcheck={false} maxLength={254} value={mail} onInput={(e) => { setMail(e.currentTarget.value); say(null) }} /></label>
      <p class="k-meta">We answer there, and use both for nothing else. You can leave them out, always so where a child is abused; then we can't tell you what became of it.</p>
      <label class="si-tick"><input type="checkbox" checked={yes} onChange={(e) => { tick(e.currentTarget.checked); say(null) }} /><span>What I wrote is right and complete, as far as I know.</span></label>
      {error ? <p class="si-err" role="alert">{error}</p> : null}
      <button type="submit" class="k-btn primary big wide" disabled={busy || !where.trim() || !why.trim() || !yes}><Icon name="paper-plane-tilt" size={20} />Send the report</button>
      {write}
    </form>
  )
}
