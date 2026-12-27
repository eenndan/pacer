// Draws track art away from the page (TrackArt.tsx, SRV-96), in the order it is asked for.
import { type ArtAsk, type ArtDone, drawArt } from './trackDraw'

onmessage = ({ data: { id, heat, p, place, w, h, dpr } }: MessageEvent<ArtAsk>) => {
  let from: ImageBitmap | null = null
  try { from = drawArt((a, b) => new OffscreenCanvas(a, b), heat, p, place, w, h, dpr).transferToImageBitmap() } catch (e) { console.warn('[art]', e) }
  postMessage({ id, from } satisfies ArtDone, from ? { transfer: [from] } : {})
}
