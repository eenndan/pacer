// "Back up…" and "Restore…" (WEB-157), the library's two sheets: what is in the file and how large it is before one is written, and what
// a file holds and what will happen before anything of it is kept. The work is backup.ts's.

import type { ComponentChildren } from 'preact'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import './backupSheets.css'
import { download } from '../export/saveTo'
import { Refused, backUp, counted, look, nameNow, open, preview, restore, tidy, type Held, type Here, type Plan } from './backup'
import { Unreadable } from './backupFile'
import { ONLINE, another, notInIt } from './whose'
import { SocialError } from './contracts'
import { size } from './Library'
import { day, plural } from './ui'

const closed = (e: unknown) => (e as Error).name === 'AbortError'
/** The desktop's words for why a file was not written (`_jsonstore.why_not_written`), for each thing that can go wrong here. */
function why(e: unknown, full: string): string {
  if (e instanceof Unreadable || e instanceof Refused) return e.message
  if (e instanceof SocialError) return e.message.replace(/\.$/, '')
  const { name, message } = e as Error
  if (/quota/i.test(name + message)) return full
  if (name === 'NotAllowedError' || name === 'NoModificationAllowedError') return 'permission denied'
  if (name === 'NotReadableError' || name === 'NotFoundError') return "a file can't be read"
  console.error(e)
  return message.replace(/\.$/, '')
}
/** Kept until the user clears it, so a full disk elsewhere takes nothing; asked where much was just put. */
const lasting = () => void navigator.storage?.persist?.().catch(() => false)

function Working(props: { what: string; done: number }) {
  return <p class="bak-work"><progress aria-label={props.what} max={1} value={props.done} /> <span class="note tnum" role="status">{props.what} {Math.floor(100 * props.done)} %</span></p>
}
const Done = (props: { children: ComponentChildren; close: () => void }) => (
  <div class="bak"><span class="bak-ok"><Icon name="check" size={32} /></span>{props.children}<div class="bak-acts"><button type="button" class="k-btn primary big" ref={(b) => { if (b && !b.dataset.on) { b.dataset.on = '1'; b.focus() } }} onClick={props.close}>Done</button></div></div>
)

function Save(props: { close: () => void; signal: AbortSignal; onDone: () => void }) {
  const [here, set] = useState<Here | null>(null), [old, count] = useState(0), [films, want] = useState(true), [weights, weigh] = useState(false), [done, step] = useState<number | null>(null), [error, say] = useState<string | null>(null), [saved, setSaved] = useState<string | null>(null)
  useEffect(() => { look().then(set, (e) => say(`What is kept here can't be read: ${why(e, 'no space left')}.`)) }, [])
  if (ONLINE) useEffect(() => { void notInIt().then(count, () => {}) }, [])
  const save = async (e: Event) => {
    e.preventDefault()
    if (!here || done !== null) return
    say(null)
    const name = nameNow()
    try {
      // First of all, while the click still counts as one; 'documents', never where the footage is.
      const to = await window.showSaveFilePicker?.({ suggestedName: name, startIn: 'documents', types: [{ description: 'Pacer backup', accept: { 'application/x-pacerbackup': ['.pacerbackup'] } }] }) ?? null
      step(0)
      const { bytes, blob } = await backUp(here, films, weights, to, step, props.signal)
      if (blob) download(blob, name)
      setSaved(`${to?.name ?? name}, ${size(bytes)}`)
      props.onDone()
    } catch (err) {
      if (!closed(err)) say(`The backup couldn't be saved: ${why(err, 'no space left on the disk')}.`)
    }
    step(null)
  }
  if (saved) return <Done close={props.close}><h2>Backed up</h2><p class="bak-name"><b>{saved}</b></p><p role="status">Keep a copy on another disk. “Restore” in the library reads it, in this browser or another.</p></Done>
  const nothing = here && !here.posts.length && !here.recs.length && !here.recordings.length && !here.community.length && !here.marked.length
  return (
    <form class="bak" onSubmit={save}>
      <p class="bak-what">{!here ? (error ? '' : 'Looking at what there is…') : nothing ? 'No library to back up yet: open a recording first.' : <>One file with {counted({ ...here.counts, videos: 0 })}.</>}</p>
      {here?.films.length ? (
        <label class="soc-check"><input type="checkbox" checked={films} disabled={done !== null} onChange={(e) => want(e.currentTarget.checked)} />
          <span>Include the videos of the laps <span class="k-meta">{plural(here.films.length, 'video')}, {size(here.filmBytes)}. Without them the laps say so, and a later backup can bring them</span></span></label>
      ) : null}
      {here?.weights ? (
        <label class="soc-check" data-weights><input type="checkbox" checked={weights} disabled={done !== null} onChange={(e) => weigh(e.currentTarget.checked)} />
          <span>Include the weights typed for the laps <span class="k-meta">On {plural(here.weights, 'lap')}. Without them a restore in another browser brings the laps back without a weight</span></span></label>
      ) : null}
      {here && !nothing ? <p>Size: <b class="tnum" data-size>about {size(here.bytes + (films ? here.filmBytes : 0))}</b></p> : null}
      {here && !nothing ? <p class="k-meta" data-private>In it: GPS coordinates of where you drove (those of your saved tracks and of the timing lines you set), your recordings' file names{here.marked.length ? ' and those of the videos you marked' : ''}, {here.sounds.length ? '' : 'and '}what you wrote in their session records{here.sounds.length ? `, and ${plural(here.sounds.length, 'talk')} with ${here.sounds.length === 1 ? 'its' : 'their'} sound` : ''}.</p> : null}
      {here?.mute ? <p class="soc-warn" data-mute>{plural(here.mute, 'talk')} {here.mute === 1 ? 'goes' : 'go'} in without {here.mute === 1 ? 'its' : 'their'} sound: it isn’t in this browser any more.</p> : null}
      {ONLINE ? <>
        {old ? <p class="soc-warn" data-old>{plural(old, 'lap')} from before you had an account {old === 1 ? 'is' : 'are'} not in it. Bring {old === 1 ? 'it' : 'them'} to your account first, in Settings.</p> : null}
        <p class="k-meta">Not in it: your camera recordings, the telemetry read from them (opening one reads it again), and all you shared, which is on the server. The file is not locked: whoever has it can read it. It is not sent anywhere.</p>
      </> : <p class="k-meta">Not in it: your camera recordings, the telemetry read from them (opening one reads it again) and the sample laps. The file is not locked: whoever has it can read it. Nothing is sent from here.</p>}
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      {done !== null ? <Working what="Saving" done={done} /> : null}
      <div class="bak-acts">
        <button type="submit" class="k-btn primary big" disabled={!here || !!nothing || done !== null}>Back up</button>
        <button type="button" class="k-btn" onClick={props.close}>Cancel</button>
      </div>
    </form>
  )
}

function Load(props: { file: File; close: () => void; signal: AbortSignal; onDone: () => void }) {
  const { file, signal } = props
  const [held, set] = useState<Held | null>(null), [take, setTake] = useState(false), [p, setPlan] = useState<Plan | null>(null)
  const [done, step] = useState<number | null>(0), [error, say] = useState<string | null>(null), [after, setAfter] = useState<Awaited<ReturnType<typeof restore>> | null>(null)
  const go = useRef<HTMLButtonElement>(null), [other, know] = useState<string | null>(null), [mine, own] = useState(false)
  useEffect(() => {
    void (async () => {
      try {
        await tidy()
        const h = await open(file, step, signal)
        setPlan(await preview(h, false))
        if (ONLINE) know(another(h.whose))
        set(h)
      } catch (e) {
        if (!closed(e)) say(`This backup can't be read: ${why(e, 'no space left')}. Nothing was changed.`)
      }
      step(null)
    })()
  }, [])
  useLayoutEffect(() => { if (held) go.current?.focus() }, [held])
  const choose = (on: boolean) => { setTake(on); void preview(held!, on).then(setPlan, () => {}) }
  const put = async (e: Event) => {
    e.preventDefault()
    if (!held || done !== null || (ONLINE && other && !mine)) return
    say(null)
    step(0)
    lasting()
    try {
      setAfter(await restore(held, take, step, signal))
      props.onDone()
    } catch (err) {
      if (!closed(err)) { say(`The backup couldn't be restored: ${why(err, `this browser has no room for it (${size(held.bytes)})`)}. Nothing was changed.`); void preview(held, take).then(setPlan, () => {}) }
    }
    step(null)
  }
  if (after) {
    return <Done close={props.close}><h2>Restored</h2>
      <p role="status">{counted(after.counts) ? <>Added: {counted(after.counts)}.</> : 'Everything in it was here already.'}{after.unplayed ? ` ${plural(after.unplayed, 'video')} can't be played in this browser and ${after.unplayed === 1 ? 'was' : 'were'} left out.` : ''}{after.none ? ` The videos were left out: ${after.none}.` : ''}{after.mute ? ` ${plural(after.mute, 'talk')} came without ${after.mute === 1 ? 'its' : 'their'} sound: it is missing in the file, or can't be read.` : ''}</p>
      {after.counts.recordings ? <p class="k-meta">The video files of your recordings are not in a backup: choose them again to open one.</p> : null}</Done>
  }
  const news = p && counted(p.counts), left = held && p ? held.bad + p.out : 0, idle = !!p && !p.writes.length && !p.settings.length && !p.marked.length && !p.community.length
  return (
    <form class="bak" onSubmit={put}>
      <p class="bak-name"><b>{file.name}</b>, {size(file.size)}{held?.made ? `, made ${day(held.made)}` : ''}</p>
      {held && p ? (
        <>
          <p data-holds><b>It holds:</b> {counted(held.counts) || 'nothing'}.</p>
          <p data-adds><b>{idle ? 'Nothing to do:' : 'Will be added:'}</b> {news || (idle ? 'all of it is here already' : 'small things only')}.{idle ? '' : ` ${take ? '' : 'What is here stays. '}What you deleted since comes back.`}</p>
          {left ? <p class="k-meta" data-left>{left === 1 ? '1 thing' : `${left} things`} in it can't be read or belong to nothing here, and {left === 1 ? 'is' : 'are'} left out.</p> : null}
          {held.strange ? <p class="soc-warn" data-strange>{held.strange === 1 ? '1 thing' : `${held.strange} things`} in it {held.strange === 1 ? 'is' : 'are'} new to this version of Pacer, and {held.strange === 1 ? 'is' : 'are'} left out, or a part of {held.strange === 1 ? 'it' : 'them'}. If a newer version made the file, reload this page before you restore.</p> : null}
          {ONLINE && other && !idle ? (
            <div data-other>
              <p class="soc-warn">This backup was made in the account of @{other}, not in yours.</p>
              <label class="soc-check"><input type="checkbox" checked={mine} disabled={done !== null} onChange={(e) => own(e.currentTarget.checked)} /><span>Put it with my recordings all the same</span></label>
            </div>
          ) : null}
          {ONLINE && !idle ? <p class="k-meta">Nothing is posted. Recordings stay on this device, settings follow your account{p.counts.laps ? `. ${plural(p.counts.laps, 'lap')} can then be brought to your account, in Settings` : ''}.</p> : null}
          {p.differ.length ? (
            <fieldset class="bak-differ" disabled={done !== null}>
              <legend>Not the same here as in the backup: {p.differ.join(', ')}</legend>
              <label class="soc-check"><input type="radio" name="take" checked={!take} onChange={() => choose(false)} /><span>Keep what is here</span></label>
              <label class="soc-check"><input type="radio" name="take" checked={take} onChange={() => choose(true)} /><span>Take the backup's: what is here is replaced</span></label>
            </fieldset>
          ) : null}
        </>
      ) : null}
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      {done !== null ? <Working what={held ? 'Restoring' : 'Checking the file'} done={done} /> : null}
      <div class="bak-acts">
        {held && !idle ? <button type="submit" class="k-btn primary big" ref={go} disabled={done !== null || !!(ONLINE && other && !mine)}>Restore</button> : null}
        <button type="button" class="k-btn" onClick={props.close}>{held && !idle ? 'Cancel' : 'Close'}</button>
      </div>
    </form>
  )
}

/** `onDone`: a backup was made, or the store is another. */
function show(from: HTMLElement, label: string, sheet: (close: () => void, signal: AbortSignal) => ComponentChildren): void {
  if (document.querySelector('.bak-dialog') || !from.getClientRects().length) return   // the page it was pressed on was left meanwhile (WEB-185)
  const stop = new AbortController()
  void openSheet({ title: label, class: 'bak-dialog' }, (close) => sheet(close, stop.signal)).then(() => stop.abort())   // what is half done is undone
  const box = document.querySelector('.bak-dialog')
  box?.addEventListener('click', (e) => { if (e.target === box && box.querySelector('progress')) e.stopImmediatePropagation() }, true)   // not half-way, by a press beside it
}
export const openBackup = (from: HTMLElement, onDone: () => void): void => show(from, 'Back up', (close, signal) => <Save close={close} signal={signal} onDone={onDone} />)
/** The first sheet for this file: it says what the file holds, and nothing is changed yet. */
export const restoreFrom = (f: File, from: HTMLElement, onDone: () => void): void => show(from, 'Restore', (close, signal) => <Load file={f} close={close} signal={signal} onDone={onDone} />)
export function openRestore(from: HTMLElement, onDone: () => void): void {
  const i = document.createElement('input')
  i.type = 'file'
  i.accept = '.pacerbackup,application/octet-stream'
  i.onchange = () => { const f = i.files?.[0]; if (f) restoreFrom(f, from, onDone) }
  i.click()
}
