// "Save as file…" (WEB-115): what will be in the file, with the video or without, and then the browser's own save dialog, as
// for the session report. Nothing is sent: the file is the user's to send.

import { render } from 'preact'
import { useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { api } from './api'
import type { LapPost } from './contracts'
import { fileName, writeLapFile } from './lapFile'
import { lineOf, preparing, useMedia } from './ui'

const mb = (n: number) => `${n < 1e6 ? (n / 1e6).toFixed(1) : Math.round(n / 1e6)} MB`

/** Into the file that was picked, or as a download where the browser has no such dialog. */
async function keep(b: Blob, name: string, to: FileSystemFileHandle | null): Promise<void> {
  if (!to) {
    const a = document.createElement('a'), url = URL.createObjectURL(b)
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return
  }
  try {
    await b.stream().pipeTo(await to.createWritable())   // whole, or not at all: the old file stands until it is closed
  } catch (e) {
    // The dialog has made an empty file; one that was there before is left as it was.
    if (!(await to.getFile().catch(() => null))?.size) await (to as { remove?: () => Promise<void> }).remove?.().catch(() => {})
    throw e
  }
}

function Save(props: { post: LapPost; close: () => void }) {
  const { post, close } = props, what = post.session ? 'session' : 'lap'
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
      <div class="soc-sheet">
        <h2>Saved</h2>
        <p style={{ overflowWrap: 'anywhere' }}><b>{saved}</b></p>
        <p role="status">Send it however you like. Your friend drops it on Pacer in their own browser, or opens it from Home.</p>
        <div class="soc-acts"><button type="button" class="primary" ref={(b) => b?.focus()} onClick={close}>Done</button></div>
      </div>
    )
  }
  return (
    <form class="soc-sheet" onSubmit={save}>
      <h2>Save the {what} as a file</h2>
      <p>One file with all of it: the times, the line, the speeds, the caption, and your name (<b>{post.author.name}</b>, @{post.author.handle}). A friend opens it in their own Pacer and compares it with theirs.</p>
      {media ? (
        <label class="soc-check"><input type="checkbox" checked={film && want} disabled={!film || busy} onChange={(e) => setWant(e.currentTarget.checked)} />
          <span>Include the video <span class="note">{film ? `${mb(media.video?.bytes ?? 0)}: what the camera saw and heard` : media.state === 'preparing' ? preparing(fraction) : 'there is none: it could not be made'}</span></span></label>
      ) : null}
      {post.author.handle === 'you' ? <p class="note">You have no name yet. <a class="soc-link" href="#/me" onClick={close}>Choose one</a> first, and your friend sees who it is from.</p> : null}
      <p class="note">Not in it: GPS positions, the recording's name, when it was recorded. Nothing is sent from here.</p>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <div class="soc-acts">
        <button type="submit" class="primary" disabled={busy}>Save…</button>
        <button type="button" onClick={close}>Cancel</button>
        <span class="note" role="status">{busy ? 'Saving…' : ''}</span>
      </div>
    </form>
  )
}

export function openSave(from: HTMLElement, post: LapPost): void {
  if (document.querySelector('.soc-dialog')) return
  const box = document.createElement('dialog')
  box.className = 'soc-dialog'
  box.setAttribute('aria-label', 'Save as file')
  box.addEventListener('keydown', (e) => e.stopPropagation())
  box.addEventListener('click', (e) => { if (e.target === box) box.close() })
  box.addEventListener('close', () => {
    render(null, box)
    box.remove()
    if (from.isConnected) from.focus()
  })
  document.body.append(box)
  render(<Save post={post} close={() => box.close()} />, box)
  box.showModal()
}
