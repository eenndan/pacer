// "Save a picture…" (WEB-128): a lap, a session or two laps as a PNG to post somewhere. The preview is the picture itself.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Segmented } from '../kit/controls'
import { toast } from '../kit/toast'
import { lapTime } from '../app/format'
import type { Lap, Session } from '../contracts'
import { keep } from '../export/saveTo'
import type { LapPost } from '../social/contracts'
import { onGone } from '../social/gone'
import { Act, ShareButton, Shows, mb, openSheet, why } from './dialog'
import { type Facts, factsOf, openFactsOf } from './facts'
import { PARTS, type Part, SHAPES, type Shape, type Shown, W, optional, paintCard, partsOf } from './paint'

const PNG = 'image/png'
const KIND = { lap: 'The lap', session: 'The session', pair: 'The two laps', strip: 'Every lap' } as const

/** The file without Firefox's `deBG` block: a number made from the picture and this run of the browser. Nothing goes in but the picture. */
async function bare(b: Blob): Promise<Blob> {
  const d = new DataView(await b.arrayBuffer())
  for (let p = 8, n; p < b.size; p += n) {
    n = 12 + d.getUint32(p)
    if (d.getUint32(p + 4) === 0x64654247) return new Blob([b.slice(0, p), b.slice(p + n)], { type: PNG })
  }
  return b
}

export const pngOf = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(bare(b)) : no(new Error("The picture couldn't be made."))), PNG))
const SHAPE_SAID: Record<Shape, string> = { '4:5': 'Post', '1:1': 'Square', '9:16': 'Story' }
export const ALL: Shown = { track: true, tags: true, driver: true, record: true, scale: true, thirds: false }

/** `laps`: the shared ones it is of. When one of them may be seen no more, there is no picture of it (WEB-142). */
function Picture(props: { all: Facts[]; first: Facts['kind']; laps: LapPost[]; shape?: Shape; close: () => void }) {
  const { all, close } = props, canvas = useRef<HTMLCanvasElement>(null)
  const [i, pick] = useState(Math.max(0, all.findIndex((f) => f.kind === props.first)))
  const [shape, setShape] = useState<Shape>(props.shape ?? '4:5')
  const [show, setShow] = useState<Shown>(ALL)
  const [busy, setBusy] = useState(false)
  const f = all[i]!, only = f.kind === 'strip', h = SHAPES[only ? '4:5' : shape]
  useEffect(() => {
    paintCard(canvas.current!.getContext('2d')!, h, f, show)
  }, [f, h, show])
  useLayoutEffect(() => onGone((gone) => { if (props.laps.some((p) => gone(p))) close() }), [])
  const png = () => pngOf(canvas.current!)
  const time = lapTime(f.a.lapTimeS).replace(':', '.')
  const name = `pacer-${f.kind === 'pair' ? `${time}-vs-${lapTime(f.b!.lapTimeS).replace(':', '.')}` : `${f.kind}-${time}`}-${(only ? '4:5' : shape).replace(':', 'x')}.png`
  const attempt = async (work: () => Promise<string>) => {
    try {
      toast(await work())
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast(why(e), { bad: true })
    }
    setBusy(false)
  }
  const save = () => attempt(async () => {
    // First of all, while the click still counts as one.
    const to = (await window.showSaveFilePicker?.({ suggestedName: name, startIn: 'pictures', types: [{ description: 'PNG picture', accept: { [PNG]: ['.png'] } }] })) ?? null
    setBusy(true)
    const b = png()
    await keep(b, name, to)
    return `Saved ${to?.name ?? name}, ${mb((await b).size)}`
  })
  const copy = () => attempt(async () => {
    await navigator.clipboard.write([new ClipboardItem({ [PNG]: png() })])
    return 'Copied'
  })
  const canCopy = typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write
  return (
    <div class="card-both">
      <div class="card-view"><canvas ref={canvas} width={W} height={h} style={{ aspectRatio: `${W} / ${h}` }} role="img" aria-label={`Preview: ${KIND[f.kind].toLowerCase()}, ${lapTime(f.a.lapTimeS)}, ${shape}`} /></div>
      <div class="card-set">
        {all.length > 1 ? <Segmented label="What is on it" value={String(i)} onChange={(v) => pick(Number(v))} options={all.map((x, k) => ({ value: String(k), label: KIND[x.kind].replace('The ', '').replace(/^./, (c) => c.toUpperCase()) }))} /> : null}
        {only ? null : <>
          <Segmented label="Shape" value={shape} onChange={setShape} options={(['4:5', '1:1', '9:16'] as const).map((s) => ({ value: s, label: SHAPE_SAID[s] }))} />
          <Shows label="Shown" of={partsOf(f).filter((p) => optional(f)(p) && (p !== 'driver' || (f.kind === 'pair' ? props.laps : props.laps.slice(0, 1)).every((x) => x.mine))).map((p: Part) => ({ key: p, label: PARTS[p], on: show[p], set: (on) => setShow({ ...show, [p]: on }) }))} />
        </>}
        <div class="card-acts">
          <Act main icon="download-simple" label="Save" off={busy} onClick={() => void save()} />
          {canCopy ? <Act icon="images" label="Copy" onClick={() => void copy()} /> : null}
          <ShareButton name={name} type={PNG} file={png} />
        </div>
      </div>
    </div>
  )
}

const open = (from: HTMLElement, all: Facts[], first: Facts['kind'], laps: LapPost[] = [], shape?: Shape) => openSheet(from, 'Picture', (close) => <Picture all={all} first={first} laps={laps} shape={shape} close={close} />)
/** Of a shared lap; `vs`: another beside it. */
export const pictureOf = (from: HTMLElement, p: LapPost, vs?: LapPost, first: Facts['kind'] = 'lap', shape?: Shape): void => open(from, factsOf(p, vs), first, vs ? [p, vs] : [p], shape)
export const pictureOfOpen = async (from: HTMLElement, s: Session, lap: Lap): Promise<void> => open(from, await openFactsOf(s, lap), 'lap')
/** Painted without a sheet, for the system's own. */
export async function storyOf(p: LapPost, vs?: LapPost): Promise<Blob> {
  const c = document.createElement('canvas'), h = SHAPES['9:16']
  c.width = W
  c.height = h
  paintCard(c.getContext('2d')!, h, factsOf(p, vs).at(vs ? -1 : 0)!, ALL)
  return pngOf(c)
}
