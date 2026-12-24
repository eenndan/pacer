// What Pacer is, what this browser keeps of yours and how to take it out, and how to report a problem (WEB-218). Nothing is sent from here: a
// report is text the reader copies.

import { useEffect, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { SheetRow } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { getAll } from '../store/db'
import { Heading, plural } from '../social/ui'
import './about.css'

const size = (n: number): string => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`)
async function details(): Promise<string> {
  const e = await navigator.storage?.estimate?.().catch(() => null), gpu = 'gpu' in navigator, codecs = 'VideoDecoder' in window && 'VideoEncoder' in window
  return [`Browser: ${navigator.userAgent}`, `Window: ${innerWidth} × ${innerHeight} at ${devicePixelRatio}`, `Video codecs: ${codecs ? 'yes' : 'no'}, WebGPU: ${gpu ? 'yes' : 'no'}`, `Storage: ${e?.usage === undefined ? 'unknown' : size(e.usage)} used${e?.quota ? ` of ${size(e.quota)}` : ''}`, `Page: ${location.hash.split('/')[1] || 'home'}`].join('\n')
}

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
      <Heading title="About Pacer" class="k-title" />
      <p>Lap times, speeds and lines out of your GoPro video, side by side with other drivers' laps.</p>
      <h2 class="k-head">Your data</h2>
      <p class="about-big"><b class="tnum">{used ? size(used) : '—'}</b><span class="k-meta">in this browser{n === null ? '' : `, ${plural(n, 'recording')}`}</span></p>
      <ul>
        <li><Icon name="lock-simple" /><span><b>Stays here</b>Recordings are read on this device. Nothing is uploaded, and there is no tracking.</span></li>
        <li><Icon name="folder-open" /><span><b>What is kept</b>Laps and telemetry, names, session records, tracks you saved, posts and the clips made for them.</span></li>
        <li><Icon name="film-slate" /><span><b>What is not</b>Your video files: they stay where they are, never copied or changed.</span></li>
        <li><Icon name="trash" /><span><b>Taking it out</b>Remove a recording in the library. To remove everything, clear this site's data in the browser's settings.</span></li>
      </ul>
      <SheetRow icon={<Icon name="folder-open" />} title="Library" line="Back up, restore, remove" href="#/library" />
      <SheetRow icon={<Icon name="eye" />} title="Who sees what" href="#/me?privacy" />
      {lasting === false ? <SheetRow icon={<Icon name="lock-simple" />} title="Ask the browser to keep it" line="It may clear what it keeps when the disk is full" onClick={persist} /> : null}
      <h2 class="k-head">Report a problem</h2>
      <SheetRow icon={<Icon name="info" />} title="Copy the details" line="Browser, window and storage. No names, no places" onClick={() => void copy()} />
    </div>
  )
}
