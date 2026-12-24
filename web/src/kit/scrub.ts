// A place on a chart or a map under the finger, on a page that scrolls (WEB-258). A mouse is there at once. A finger that goes sideways
// takes the place along, one that goes up or down is the page's (CSS: touch-action: pan-y), and a tap goes there when it is let go of.

const SIDEWAYS = 8
/** A swipe from here is the browser's own way back: not a page's. */
export const EDGE = 24

/** Handlers for the box. `go`: the pointer is at this place, held. */
export function scrubs(go: (e: PointerEvent) => void): { onPointerDown: (e: PointerEvent) => void; onPointerMove: (e: PointerEvent) => void; onPointerUp: (e: PointerEvent) => void; onPointerCancel: () => void } {
  return {
    onPointerDown: (e) => {
      if (e.button || !e.isPrimary) return
      if (e.pointerType === 'touch') return void (from = { id: e.pointerId, x: e.clientX })
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      go(e)
    },
    onPointerMove: (e) => {
      const box = e.currentTarget as Element
      if (from?.id === e.pointerId) {
        if (Math.abs(e.clientX - from.x) < SIDEWAYS) return
        from = null
        held = e.pointerId
        box.setPointerCapture(e.pointerId)
      }
      // A finger's pointer is captured from its start by the browser: held is what says it scrubs.
      if (e.pointerType === 'touch' ? held === e.pointerId : box.hasPointerCapture(e.pointerId)) go(e)
    },
    onPointerUp: (e) => { if (from?.id === e.pointerId) go(e); from = null; held = -1 },
    onPointerCancel: () => { from = null; held = -1 },
  }
}
/** There is one hand: kept here, so a box drawn again under the finger goes on. */
let from: { id: number; x: number } | null = null, held = -1
