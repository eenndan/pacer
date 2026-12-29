// Draws track art away from the page (TrackArt.tsx, SRV-96), in the order it is asked for.
import { LANG } from './lang'
import { type ArtAsk, type ArtDone, drawArt } from './trackDraw'

// The first date that is written in a browser takes a slow phone a sixth of a second, in which nothing else moves, and what it is made of is there once for the page and its workers: so a worker writes one (SRV-100).
void new Intl.DateTimeFormat(LANG, { day: 'numeric', month: 'short' })

onmessage = ({ data: { id, heat, p, place, w, h, dpr } }: MessageEvent<ArtAsk>) => {
  let from: ImageBitmap | null = null
  try { from = drawArt((a, b) => new OffscreenCanvas(a, b), heat, p, place, w, h, dpr).transferToImageBitmap() } catch (e) { console.warn('[art]', e) }
  postMessage({ id, from } satisfies ArtDone, from ? { transfer: [from] } : {})
}
