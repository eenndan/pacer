// A film beside another logger's laps (SRV-41): any MP4 or MOV, from a camera that knows nothing of where it was. Placed by the two clocks where they are good
// for it, and by hand: the picture where the kart moves off, or crosses the line, is found in the film, and that moment is known in the log. The place is kept
// with the recording (raw.logger.film, SessionRecord.film). A chunk of its own: fetched for a film that comes with a log, or at the button's press.
import { useEffect, useRef, useState } from 'preact/hooks'
import type { ChapterFile, Session } from '../contracts'
import type { ChapterVideo } from '../demux/index'
import { bare, byClocks, covers, lay, movesOff } from '../analysis/beside'
import { framesOf, whyNoPicture } from '../compare/plainFile'
import { groupRecordings } from '../demux/chapters'
import { parseMoov, readMoov, videoInfo } from '../demux/mp4'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { dropFilm, heldFilm, holdFilm, homeOf, listSessions, refsOf, wholeOf } from '../store/sessions'
import { lapTime } from './format'
import { keepNow } from './boot'
import { store } from './store'
import './filmBeside.css'

interface Part { file: ChapterFile; len: number; made: number | null; video: ChapterVideo; gopro: boolean }

async function read(file: ChapterFile): Promise<Part> {
  const f = await framesOf(file.file), moov = parseMoov(await readMoov(file.file)), v = videoInfo(moov, 0)
  // A phone's film has pictures of uneven lengths: its length is where the last one ends, not so many times the first.
  const len = f?.end || v.durationS
  if (!(len > 0) || !v.codec) throw new Error('no picture')
  const gopro = moov.traks.some((t) => t.handler === 'meta' && t.format === 'gpmd')
  return { file, len, made: f?.made ?? null, gopro, video: { codec: v.codec, width: v.width, height: v.height, fps: f?.uneven ? f.starts.length / len : v.fps, hasAudio: v.hasAudio, hasGpmf: false, ...(v.keyS ? { keyS: v.keyS } : {}) } }
}
const readAll = async (files: ChapterFile[]): Promise<Part[]> => {
  const all: Part[] = []
  for (const f of files) all.push(await read(f))
  return all
}

/** AiM's file has its day to the minute, by the clock on a wall somewhere: no film is placed by that. */
const logMs = (s: Session): number | undefined => s.raw.logger?.at
const logEnd = (s: Session): number => s.raw.t[s.raw.t.length - 1] ?? 0
const zone = (ms: number): number => -new Date(ms).getTimezoneOffset()
const clockPlace = (s: Session, parts: Part[]): number | null =>
  byClocks(parts[0]!.made, parts.reduce((a, p) => a + p.len, 0), logMs(s), logEnd(s), zone)

/** The log that is open, whether or not a film is beside it already. */
const logOf = (): ChapterFile | undefined => wholeOf(store.get().files)[0]
function put(s: Session, parts: Part[], at: number, by: 'hand' | 'clocks', rest = 0, mark?: number, on = by === 'hand' ? Date.now() : undefined): void {
  const log = logOf()
  if (!log || store.get().session !== s) return
  lay(s, at, by, parts.map((p) => p.len), mark, on)
  store.set({ files: parts.map((p) => ({ ...p.file, of: log })), video: parts.map((p) => p.video), otherRecordings: [], aside: rest ? `One video goes with the laps: ${parts[0]!.file.name}. The ${rest > 1 ? `other ${rest} were` : 'other was'} left out.` : undefined })
  if (on) holdFilm(s, store.get().files)
  keepNow(s)
}
/** SRV-56: the film's own crossings tell how far the place set by hand is off: it is laid there. The page's files are as they were. */
export function shift(s: Session, by: number): void {
  lay(s, s.raw.logger!.film!.at + by, 'hand', s.raw.chapterDurationS, undefined, Date.now())
}
/** The players take the new place with the files. */
export function shifted(s: Session): void {
  store.set({ files: store.get().files.map((f) => ({ ...f })) })
  holdFilm(s, store.get().files)
  keepNow(s)
}
function takeOff(s: Session): void {
  const log = logOf()
  if (!log || store.get().session !== s) return
  s.raw = bare(s.raw)
  store.set({ files: [log], video: [], refLapN: null, cross: false })
  void dropFilm(s.key, log).catch((e) => console.warn('[film] still in the record:', e)).then(() => keepNow(s))
}

/** The one of several films that belongs: that whose clock lies most within the log, else the longest. */
async function pickFilm(s: Session, files: ChapterFile[]): Promise<Part[]> {
  let best: Part[] | null = null, most = -1, err: unknown
  for (const r of groupRecordings(files).slice(0, 12)) {
    try {
      const parts = await readAll(r.chapters), len = parts.reduce((a, p) => a + p.len, 0), at = clockPlace(s, parts)
      const good = at === null ? len / 1e6 : 1 + Math.min(at + len, logEnd(s)) - Math.max(at, 0)
      if (good > most) { most = good; best = parts }
    } catch (e) { err = e }
  }
  if (!best) throw err ?? new Error('no film')
  return best
}

/** Films that came with the log: at the place kept for them, else by the clocks, else the driver is asked. */
export async function bring(s: Session, files: ChapterFile[]): Promise<void> {
  let parts: Part[]
  try { parts = await pickFilm(s, files) } catch {
    const why = await whyNoPicture(files[0]!.file).catch(() => 'This file can’t be played.')
    return void toast(`${files[0]!.name}: ${why}`, { bad: true, ms: 8000 })
  }
  const log = logOf(), rest = files.length - parts.length
  if (!log || store.get().session !== s) return
  const refs = refsOf([log, ...parts.map((p) => p.file)]), was = homeOf(await listSessions(), s.key, refs)
  const held = heldFilm(s.key, refs)   // the page was left before it was in the record (SRV-103)
  if (held && !((was?.film?.on ?? 0) >= held.on!)) return put(s, parts, held.at, held.by, rest, held.mark, held.on)
  if (was?.film && refs.length === was.chapters.length && refs.every((r, i) => r.name === was.chapters[i]!.name && r.size === was.chapters[i]!.size)) return put(s, parts, was.film.at, was.film.by, rest, was.film.mark, was.film.on ?? 0)
  const at = clockPlace(s, parts)
  if (at === null) return void sheet(s, parts, null)
  put(s, parts, at, 'clocks', rest)
  toast('Lined up by the clocks, which may be seconds apart', { ms: 8000, action: { label: 'Check', run: () => void sheet(s, parts, at) } })
}
/** A drop on laps without a film: theirs, unless it can open by itself. */
export async function takes(s: Session, files: ChapterFile[]): Promise<boolean> {
  const parts = await pickFilm(s, files).catch(() => null)
  if (!parts || parts.some((p) => p.gopro)) return false
  await bring(s, parts.map((p) => p.file))
  return true
}

/** From the button: any video, a GoPro's too. Called inside the press. */
export async function choose(s: Session): Promise<void> {
  const got = await pick()
  if (got.length && store.get().session === s) await bring(s, got)
}
async function pick(): Promise<ChapterFile[]> {
  // A handle, where there are any, opens it again with the log the next time.
  if (window.showOpenFilePicker) try {
    const hs = await window.showOpenFilePicker({ multiple: true, types: [{ description: 'Video', accept: { 'video/mp4': ['.mp4', '.MP4'], 'video/quicktime': ['.mov', '.MOV'], 'video/x-m4v': ['.m4v'] } }] })
    return await Promise.all(hs.map(async (handle) => ({ file: await handle.getFile(), name: handle.name, handle })))
  } catch (e) { if ((e as DOMException)?.name === 'AbortError') return [] }
  return new Promise((ok) => {
    const i = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: 'video/*,.mp4,.mov,.m4v', hidden: true })
    i.setAttribute('aria-label', 'The video of these laps')
    const end = (l: ChapterFile[]) => { i.remove(); ok(l) }
    i.onchange = () => end([...i.files ?? []].map((file) => ({ file, name: file.name })).sort((a, b) => a.name.localeCompare(b.name)))
    i.oncancel = () => end([])
    document.body.append(i)
    i.click()
  })
}

/** The place of the film that is beside the laps now, to be set by hand. */
export async function lineUp(s: Session, files: ChapterFile[]): Promise<void> {
  await sheet(s, await readAll(files), s.raw.logger?.film?.at ?? null)
}

const sheet = (s: Session, parts: Part[], at: number | null): Promise<void> => {
  for (const v of document.querySelectorAll('video')) v.pause()
  return openSheet({ title: 'Line up the video', kind: 'wide', class: 'lu' }, (close) => <LineUp s={s} parts={parts} at={at} close={close} />)
}

const clock = (t: number): string => lapTime(Math.max(0, t))
/** "laps 2 to 7", of those that are timed. */
function shows(s: Session, at: number, len: number): string {
  const film = { ...s, raw: { ...s.raw, chapterMediaStartS: [at], chapterDurationS: [len], logger: { ...s.raw.logger, film: { at, by: 'hand' } } } } as unknown as Session
  const all = s.laps.filter((l) => l.valid), has = all.filter((l) => covers(film, l))
  return !has.length ? 'No whole lap is in the video there.' : has.length === all.length ? 'All laps are in the video.' : has.length === 1 ? `Lap ${has[0]!.n} is in the video.` : `Laps ${has[0]!.n} to ${has[has.length - 1]!.n} are in the video.`
}

function LineUp({ s, parts, at, close }: { s: Session; parts: Part[]; at: number | null; close: () => void }) {
  const off = movesOff(s), laps = s.laps.filter((l) => l.valid)
  const [by, setBy] = useState<'off' | 'line'>(off !== null ? 'off' : 'line'), [n, setN] = useState(((at !== null && laps.find((l) => l.n === store.get().selectedLapN)) || laps[0])?.n ?? 0)   // nothing known yet: the first one, soonest found
  const starts = parts.map((_, k) => parts.slice(0, k).reduce((a, p) => a + p.len, 0)), len = parts.reduce((a, p) => a + p.len, 0)
  const moment = by === 'off' && off !== null ? off : s.laps.find((l) => l.n === n)?.startMediaT ?? 0
  const [t, setT] = useState(0), [playing, setPlaying] = useState(false), [bad, setBad] = useState(''), video = useRef<HTMLVideoElement>(null), k = useRef(-1), urls = useRef<string[]>([])
  const step = 1 / (parts[0]!.video.fps || 30)
  const seek = (to: number): void => {
    const v = video.current!, x = Math.min(Math.max(to, 0), len - step / 2), c = Math.max(0, starts.filter((a) => x >= a).length - 1)
    setT(x)
    if (c !== k.current) { k.current = c; v.src = urls.current[c] ??= URL.createObjectURL(parts[c]!.file.file); v.load() }
    // The middle of the picture: its edge may show the one before.
    v.currentTime = Math.floor((x - starts[c]!) / step + 1e-3) * step + step / 2
  }
  // Where the moment should be by what is known so far: a second or two off, it is found at once.
  useEffect(() => { seek(at === null ? 0 : moment - at) }, [by, n])
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])
  const now = (): number => starts[Math.max(k.current, 0)]! + Math.max(0, Math.floor(((video.current?.currentTime ?? 0)) / step + 1e-3) * step)
  const nudge = (d: number) => () => { video.current!.pause(); seek((playing ? now() : t) + d) }
  const place = moment - t, word = shows(s, place, len)
  return (
    <>
      <div class="lu-film">
        {/* A last word of the film may come when the sheet is gone, and `video` with it (SRV-91). */}
        <video ref={video} playsInline muted preload="auto" onPlay={() => setPlaying(true)} onPause={() => { setPlaying(false); setT(now()) }} onTimeUpdate={() => { if (video.current?.paused === false) setT(now()) }}
          onEnded={() => { if (video.current && k.current + 1 < parts.length) { seek(starts[k.current + 1]!); void video.current!.play() } }} onError={() => void whyNoPicture(parts[Math.max(0, k.current)]!.file.file).then(setBad)} />
        {bad ? <p class="lu-bad" role="alert">{bad}</p> : null}
      </div>
      <input type="range" class="lu-bar" aria-label="Moment in the video" aria-valuetext={`${clock(t)} of ${clock(len)}`} min={0} max={len} step={step} value={t} onInput={(e) => { video.current!.pause(); seek(Number(e.currentTarget.value)) }} />
      <div class="lu-row">
        <button type="button" class="k-btn" aria-label="One second back" onClick={nudge(-1)}>−1 s</button>
        <button type="button" class="k-btn" aria-label="One picture back" onClick={nudge(-step)}>‹</button>
        <button type="button" class="k-btn" onClick={() => { const v = video.current!; if (v.paused) void v.play().catch(() => {}); else v.pause() }}>{playing ? 'Pause' : 'Play'}</button>
        <button type="button" class="k-btn" aria-label="One picture on" onClick={nudge(step)}>›</button>
        <button type="button" class="k-btn" aria-label="One second on" onClick={nudge(1)}>+1 s</button>
        <span class="num lu-at">{clock(t)}</span>
      </div>
      <p class="lu-ask" id="lu-ask">Stop the video at the moment when</p>
      <div class="k-chips" role="group" aria-labelledby="lu-ask">
        {off !== null ? <button type="button" class="k-chip" aria-pressed={by === 'off'} onClick={() => setBy('off')}>the kart moves off</button> : null}
        <button type="button" class="k-chip" aria-pressed={by === 'line'} onClick={() => setBy('line')}>it crosses the line</button>
        {by === 'line' ? <label class="lu-lap">to start lap <select value={n} onChange={(e) => setN(Number(e.currentTarget.value))}>{laps.map((l) => <option key={l.n} value={l.n}>{l.n}</option>)}</select></label> : null}
      </div>
      <p class={word.startsWith('No') ? 'lu-word warn' : 'lu-word'} aria-live="polite">{word}</p>
      <div class="lu-end">
        {s.raw.logger?.film ? <button type="button" class="k-btn" onClick={() => { takeOff(s); close() }}>Remove video</button> : null}
        <button type="button" class="k-btn primary" disabled={!!bad || !(video.current || t >= 0)} onClick={() => { put(s, parts, moment - t, 'hand', 0, by === 'line' ? moment : undefined); close() }}>This is the moment</button>
      </div>
    </>
  )
}
