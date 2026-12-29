// What Pacer is, what this browser keeps of yours and how to take it out, and how to report a problem (WEB-218). Nothing is sent from here: a
// report is text the reader copies.

import { useEffect, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { SheetRow, openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { getAll } from '../store/db'
import { VISIBILITIES } from '../social/contracts'
import { Heading, WHO, plural } from '../social/ui'
import { SEES, SIGN } from '../social/WhoSees'
import { ownLap } from '../social/ownLap'
import './about.css'

const size = (n: number): string => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`)
async function details(): Promise<string> {
  const e = await navigator.storage?.estimate?.().catch(() => null), gpu = 'gpu' in navigator, codecs = 'VideoDecoder' in window && 'VideoEncoder' in window
  return [`Browser: ${navigator.userAgent}`, `Window: ${innerWidth} × ${innerHeight} at ${devicePixelRatio}`, `Video codecs: ${codecs ? 'yes' : 'no'}, WebGPU: ${gpu ? 'yes' : 'no'}`, `Storage: ${e?.usage === undefined ? 'unknown' : size(e.usage)} used${e?.quota ? ` of ${size(e.quota)}` : ''}`, `Page: ${location.hash.split('/')[1] || 'home'}`].join('\n')
}

/** Read before one signs in: the settings have it for whoever is, and signed out it led to Dark and Light (SRV-101). */
const Sees = () => (
  <>
    {VISIBILITIES.map((v) => <SheetRow key={v} icon={<Icon name={SIGN[v]} />} title={`A lap: ${WHO[v]}`} line={SEES[v]} />)}
    <SheetRow icon={<Icon name="users" />} title="Your page" line="Name, picture, bio, class, kart, home track, clubs and how many follow you: anybody" />
    <SheetRow icon={<Icon name="users" />} title="A club" line="Its drivers’ names, their public laps, its results, planned days and notes at corners: anybody. Its news, and who comes: its drivers. Anybody can join" />
    <SheetRow icon={<Icon name="plus-circle" />} title="Stories" line="Whoever may see the lap in it, for a day, or for as long as it is in a highlight" />
    <SheetRow icon={<Icon name="paper-plane-tilt" />} title="Messages" line="Those in the conversation, and we, where one is reported. Who may write to you is set in Settings" />
  </>
)

export default function AboutPage() {
  const [n, setN] = useState<number | null>(null), [used, setUsed] = useState(0), [lasting, setLasting] = useState<boolean | null>(null)
  useEffect(() => {
    void getAll('sessions').then((l) => setN(l.length), () => {})
    void navigator.storage?.estimate?.().then((e) => setUsed(e.usage ?? 0), () => {})
    void navigator.storage?.persisted?.().then(setLasting, () => {})
  }, [])
  const copy = () => details().then((t) => navigator.clipboard.writeText(t)).then(() => toast('Copied. Paste it with what happened'), () => toast("The browser didn't let it be copied", { bad: true }))
  const persist = () => void navigator.storage.persist().then((ok) => { setLasting(ok); toast(ok ? 'Kept until you clear it' : 'The browser decides for itself. Keep a backup', { bad: !ok }) })
  return (
    <div class="about">
      <header class="k-top"><Heading title="About Pacer" class="k-title" /></header>
      <section class="about-mine" data-theme="dark" aria-label="Your data">
        <p class="about-big"><b class="tnum">{used ? size(used) : '—'}</b><span>in this browser{n === null ? '' : `, ${plural(n, 'recording')}`}</span></p>
        <p class="about-say">Your videos never leave this device.</p>
      </section>
      <ul>
        <li><Icon name="lock-simple" size={28} /><b>Private</b><span>No upload, no tracking</span></li>
        <li><Icon name="folder-open" size={28} /><b>Kept</b><span>Laps, telemetry, tracks, posts and clips</span></li>
        <li><Icon name="film-slate" size={28} /><b>Untouched</b><span>Your video files stay where they are</span></li>
      </ul>
      <SheetRow icon={<Icon name="film-slate" />} title="A lap of your own" line="What you need, and what to do at the track. Pacer is free" onClick={ownLap} />
      <SheetRow icon={<Icon name="folder-open" />} title="Library" line="Back up, restore, remove" href="#/library" />
      {import.meta.env.VITE_ONLINE ? <SheetRow icon={<Icon name="eye" />} title="Who sees what" onClick={() => void openSheet({ title: 'Who sees what' }, () => <Sees />)} /> : <SheetRow icon={<Icon name="eye" />} title="Who sees what" href="#/me?privacy" />}
      {lasting === false ? <SheetRow icon={<Icon name="lock-simple" />} title="Ask the browser to keep it" line="It may clear data when the disk is full" onClick={persist} /> : null}
      <SheetRow icon={<Icon name="info" />} title="Report a problem" line="Copies browser, window and storage. No names, no places" onClick={() => void copy()} />
      <p class="k-meta">To remove everything, clear this site's data in the browser's settings.</p>
    </div>
  )
}
