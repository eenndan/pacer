// The picture of a duel or a recap, on its way out (WEB-221): seen as it will be, then a story, a file, the clipboard or the system's own sheet. Made here.
import { useEffect, useRef, useState } from 'preact/hooks'
import { takes, why } from '../cards/dialog'
import { addStory } from '../community/api/stories'
import type { Attach } from '../community/types'
import { keep } from '../export/saveTo'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { Segmented } from '../kit/controls'
import { toast } from '../kit/toast'
import { requestKey } from '../social/kept'
import { lineOf } from '../social/ui'
import './duels.css'

const PNG = 'image/png', H = { '9:16': 1920, '4:5': 1350 } as const
type Shape = keyof typeof H
export interface PictureOf { name: string; label: string; paint: (c: CanvasRenderingContext2D, h: number) => void; /** What a story of it shows. */ story?: Attach; words?: string }

function Body(props: PictureOf & { close: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), [shape, set] = useState<Shape>('9:16'), [busy, setBusy] = useState(false), key = useRef(requestKey()).current, h = H[shape], file = `pacer-${props.name}-${shape.replace(':', 'x')}.png`
  useEffect(() => props.paint(canvas.current!.getContext('2d')!, h), [h])
  const png = () => new Promise<Blob>((ok, no) => canvas.current!.toBlob((b) => (b ? ok(b) : no(new Error("The picture couldn't be made."))), PNG))
  const go = async (work: () => Promise<string | void>) => {
    setBusy(true)
    try { const said = await work(); if (said) toast(said) } catch (e) { if ((e as Error).name !== 'AbortError') toast(why(e), { bad: true }) }
    setBusy(false)
  }
  const save = () => go(async () => {
    const to = (await window.showSaveFilePicker?.({ suggestedName: file, startIn: 'pictures', types: [{ description: 'PNG picture', accept: { [PNG]: ['.png'] } }] })) ?? null
    await keep(png(), file, to)
    return 'Picture saved'
  })
  const story = () => go(async () => {
    try { await addStory({ key: key.of([props.story, props.words]), attach: props.story!, ...(props.words ? { words: props.words } : {}) }) } catch (e) { return void toast(lineOf(e), { bad: true }) }
    key.forget()
    props.close()
    return 'Added to your story'
  })
  return (
    <div class="du-pic">
      <canvas ref={canvas} width={1080} height={h} class={shape === '4:5' ? 'wide' : undefined} role="img" aria-label={props.label} />
      <Segmented label="Shape" options={[{ value: '9:16', label: 'Story' }, { value: '4:5', label: 'Post' }]} value={shape} onChange={set} />
      <div class="du-pic-acts">
        {props.story ? <button type="button" class="k-btn primary" disabled={busy} onClick={story}><Icon name="plus-circle" size={20} />Add to story</button> : null}
        <button type="button" class={`k-btn ${props.story ? '' : 'primary'}`} disabled={busy} onClick={save}><Icon name="download-simple" size={20} />Save</button>
        {takes(file, PNG) ? <button type="button" class="k-btn" disabled={busy} onClick={() => go(async () => navigator.share({ files: [new File([await png()], file, { type: PNG })] }))}><Icon name="share-network" size={20} />Share</button>
          : typeof ClipboardItem !== 'undefined' ? <button type="button" class="k-btn" disabled={busy} onClick={() => go(async () => { await navigator.clipboard.write([new ClipboardItem({ [PNG]: png() })]); return 'Copied' })}><Icon name="link-simple" size={20} />Copy</button> : null}
      </div>
    </div>
  )
}
export const openPicture = (o: PictureOf): Promise<void> => openSheet({ title: 'Share' }, (close) => <Body {...o} close={close} />)
