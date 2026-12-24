// "Save as file…" (WEB-115): what will be in the file, with the video or without, and then the browser's own save dialog, as
// for the session report. Nothing is sent: the file is the user's to send.

import { useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { keep } from '../export/saveTo'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { openSheet } from '../kit/Sheet'
import { TrackArt } from '../kit/TrackArt'
import { api } from './api'
import type { LapPost } from './contracts'
import { fileName, writeLapFile } from './lapFile'
import './saveFile.css'
import { lineOf, preparing, useMedia } from './ui'

const mb = (n: number) => `${n < 1e6 ? (n / 1e6).toFixed(1) : Math.round(n / 1e6)} MB`

function Save(props: { post: LapPost; close: () => void }) {
  const { post, close } = props
  const { media, fraction } = useMedia(post), film = media?.state === 'ready'
  const [want, setWant] = useState(true), [busy, setBusy] = useState(false)
  const [error, say] = useState<string | null>(null), [saved, setSaved] = useState<string | null>(null)
  const save = async (e: Event) => {
    e.preventDefault()
    if (busy) return
    say(null)
    const name = fileName(post, lapTime(post.lapTimeS))
    try {
      // First of all, while the click still counts as one; 'documents', never where the footage is.
      const to = await window.showSaveFilePicker?.({ suggestedName: name, startIn: 'documents', types: [{ description: 'Pacer lap', accept: { 'application/x-pacerlap': ['.pacerlap'] } }] })
      setBusy(true)
      const { lap, clip, poster } = await api.exportPost(post.id), { clip: _, ...bare } = lap
      const file = await writeLapFile(want && clip ? { lap, clip, poster } : { lap: bare })
      await keep(file, name, to ?? null)
      setSaved(`${to?.name ?? name}, ${mb(file.size)}`)
    } catch (err) {
      if ((err as Error).name !== 'AbortError') say(err instanceof DOMException ? `The file couldn't be saved: ${err.message}` : lineOf(err))
    }
    setBusy(false)
  }
  if (saved) {
    return (
      <div class="save">
        <span class="save-ok"><Icon name="check" size={32} /></span>
        <p class="save-name"><b>{saved}</b></p>
        <p role="status">Send it however you like. Your friend drops it on Pacer, or opens it from Create.</p>
        <button type="button" class="k-btn primary big wide" ref={(b) => b?.focus()} onClick={close}>Done</button>
      </div>
    )
  }
  return (
    <form class="save" onSubmit={save}>
      <div class="save-lap"><span class="save-art"><TrackArt line={{ x: post.trace.x, y: post.trace.y, speed: post.trace.speed }} foot={0} /></span><div><LapTime s={post.lapTimeS} size="l" /><p class="k-meta">{post.track.name} · {post.author.name}</p></div></div>
      {media ? (
        <button type="button" class="save-row" role="switch" aria-checked={film && want} disabled={!film || busy} onClick={() => setWant(!want)}>
          <Icon name="film-slate" size={22} /><span><b>With the video</b><span class="k-meta">{film ? mb(media.video?.bytes ?? 0) : media.state === 'preparing' ? preparing(fraction) : 'There is none on this lap'}</span></span><i />
        </button>
      ) : null}
      {post.author.handle === 'you' ? <a class="save-row" href="#/me" onClick={close}><Icon name="user-circle" size={22} /><span><b>Add your name</b><span class="k-meta">Your friend sees who it is from</span></span><Icon name="caret-right" size={18} /></a> : null}
      <p class="k-meta save-in"><Icon name="lock-simple" size={18} />In it: times, line, speeds, caption, your name. Not in it: GPS positions, the recording's name, its date.</p>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <button type="submit" class="k-btn primary big wide" disabled={busy}>{busy ? 'Saving…' : 'Save file'}</button>
    </form>
  )
}

export function openSave(from: HTMLElement, post: LapPost): void {
  if (!from.isConnected) return
  void openSheet({ title: post.session ? 'Session file' : 'Lap file' }, (close) => <Save post={post} close={close} />)
}
