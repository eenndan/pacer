// "Save a picture…" (WEB-128): a lap, a session or two laps as a PNG to post somewhere. The preview is the picture itself.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import type { Lap, Session } from '../contracts'
import { keep } from '../export/saveTo'
import type { LapPost } from '../social/contracts'
import { onGone } from '../social/gone'
import { Check, ShareButton, mb, openSheet, why } from './dialog'
import { type Facts, factsOf, openFactsOf } from './facts'
import { PARTS, type Part, SHAPES, type Shape, type Shown, W, optional, paintCard, partsOf } from './paint'

const PNG = 'image/png'
const KIND = { lap: 'The lap', session: 'The session', pair: 'The two laps' } as const

/** The file without Firefox's `deBG` block: a number made from the picture and this run of the browser. Nothing goes in but the picture. */
async function bare(b: Blob): Promise<Blob> {
  const d = new DataView(await b.arrayBuffer())
  for (let p = 8, n; p < b.size; p += n) {
    n = 12 + d.getUint32(p)
    if (d.getUint32(p + 4) === 0x64654247) return new Blob([b.slice(0, p), b.slice(p + n)], { type: PNG })
  }
  return b
}

/** `laps`: the shared ones it is of. When one of them may be seen no more, there is no picture of it (WEB-142). */
function Picture(props: { all: Facts[]; first: Facts['kind']; laps: LapPost[]; close: () => void }) {
  const { all, close } = props, canvas = useRef<HTMLCanvasElement>(null)
  const [i, pick] = useState(Math.max(0, all.findIndex((f) => f.kind === props.first)))
  const [shape, setShape] = useState<Shape>('4:5')
  const [show, setShow] = useState<Shown>({ track: true, tags: true, driver: true, record: true, scale: true, thirds: false })
  const [said, say] = useState<{ ok?: string; err?: string }>({}), [busy, setBusy] = useState(false)
  const f = all[i]!, h = SHAPES[shape]
  useEffect(() => {
    paintCard(canvas.current!.getContext('2d')!, h, f, show)
    say({})
  }, [f, h, show])
  useLayoutEffect(() => onGone((gone) => { if (props.laps.some((p) => gone(p))) close() }), [])
  const png = () => new Promise<Blob>((ok, no) => canvas.current!.toBlob((b) => (b ? ok(bare(b)) : no(new Error("The picture couldn't be made."))), PNG))
  const time = lapTime(f.a.lapTimeS).replace(':', '.')
  const name = `pacer-${f.kind === 'pair' ? `${time}-vs-${lapTime(f.b!.lapTimeS).replace(':', '.')}` : `${f.kind}-${time}`}-${shape.replace(':', 'x')}.png`
  const attempt = async (work: () => Promise<string>) => {
    say({})
    try {
      say({ ok: await work() })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') say({ err: why(e) })
    }
    setBusy(false)
  }
  const save = () => attempt(async () => {
    // First of all, while the click still counts as one.
    const to = (await window.showSaveFilePicker?.({ suggestedName: name, startIn: 'pictures', types: [{ description: 'PNG picture', accept: { [PNG]: ['.png'] } }] })) ?? null
    setBusy(true)
    const b = await png()
    await keep(b, name, to)
    return `Saved: ${to?.name ?? name}, ${mb(b.size)}`
  })
  const copy = () => attempt(async () => {
    await navigator.clipboard.write([new ClipboardItem({ [PNG]: png() })])
    return 'Copied: paste it where you like.'
  })
  const canCopy = typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write
  return (
    <div class="soc-sheet card-sheet">
      <h2>Save a picture</h2>
      <div class="card-both">
        <div class="card-view"><canvas ref={canvas} width={W} height={h} style={{ aspectRatio: `${W} / ${h}` }} role="img" aria-label={`Preview: ${KIND[f.kind].toLowerCase()}, ${lapTime(f.a.lapTimeS)}, ${shape}`} /></div>
        <div class="card-set">
          {all.length > 1 ? <label>What is on it<select value={String(i)} onChange={(e) => pick(Number(e.currentTarget.value))}>{all.map((x, k) => <option key={k} value={String(k)}>{KIND[x.kind]}</option>)}</select></label> : null}
          <fieldset class="card-shapes"><legend>Shape</legend>
            {(Object.keys(SHAPES) as Shape[]).map((s) => <label key={s}><input type="radio" name="shape" checked={s === shape} onChange={() => setShape(s)} /><span>{s}</span></label>)}
          </fieldset>
          <fieldset class="card-parts"><legend>Shown</legend>
            {partsOf(f).filter(optional(f)).map((p: Part) => <Check key={p} on={show[p]} set={(on) => setShow({ ...show, [p]: on })}>{PARTS[p]}</Check>)}
          </fieldset>
        </div>
      </div>
      <p class="note">Made here and saved on this computer; nothing is sent. No GPS position and no file name is in it.</p>
      <div class="soc-acts">
        <button type="button" class="primary" disabled={busy} onClick={save}>Save…</button>
        {canCopy ? <button type="button" onClick={copy}>Copy</button> : null}
        <ShareButton name={name} type={PNG} file={png} />
        <button type="button" onClick={close}>Close</button>
      </div>
      <p class="card-said"><span role="status">{said.ok}</span>{said.err ? <span class="soc-err" role="alert">{said.err}</span> : null}</p>
    </div>
  )
}

const open = (from: HTMLElement, all: Facts[], first: Facts['kind'], laps: LapPost[] = []) => openSheet(from, 'Save a picture', (close) => <Picture all={all} first={first} laps={laps} close={close} />)
/** Of a shared lap; `vs`: another beside it. */
export const pictureOf = (from: HTMLElement, p: LapPost, vs?: LapPost, first: Facts['kind'] = 'lap'): void => open(from, factsOf(p, vs), first, vs ? [p, vs] : [p])
export const pictureOfOpen = async (from: HTMLElement, s: Session, lap: Lap): Promise<void> => open(from, await openFactsOf(s, lap), 'lap')
