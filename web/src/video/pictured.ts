// Safari says of a <video> that is on no page that it has been sought before it has a picture (WEB-234): drawn then it is black, and the page
// stands still for a second. Its first frame is told of by requestVideoFrameCallback.

export const SAFARI = 'GestureEvent' in globalThis

/** Whether `v` can be drawn, once it has data; `on` is called when it can. Elsewhere than in Safari: always, and never. */
export function pictured(v: HTMLVideoElement, on: () => void): () => boolean {
  if (!SAFARI || !('requestVideoFrameCallback' in v)) return () => true
  let seen = false
  const arm = () => { seen = false; v.requestVideoFrameCallback(() => { seen = true; on() }) }
  v.addEventListener('emptied', arm)
  arm()
  return () => seen
}
