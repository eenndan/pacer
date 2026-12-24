// The comparison video's frame (WEB-97): its two panes, where everything is drawn, its rate, bits and H.264 level. Apart from
// comparePlan.ts, which only the worker needs: the choices say the file's size before it is made (WEB-192).

// ---- the frame ----------------------------------------------------------------------------------
/** WEB-113.10: what the export box's choices decide (CompareConfig's layout, out_height and quality). */
export interface CompareConfig { layout: 'stack' | 'side'; short: number; quality: 'high' | 'standard' }
/** _ask_compare_options' preselected answers: stacked, 1080p panes, High. */
export const COMPARE_DEFAULTS: CompareConfig = { layout: 'stack', short: 1080, quality: 'high' }
const MAX_FRAME_PIXELS = 3840 * 2160, MAX_FRAME_SIDE = 4096
/** Python's round(): half to even. */
export const pyRound = (x: number): number => {
  const r = Math.round(x)
  return Math.abs(x % 1) === 0.5 && r % 2 ? r - 1 : r
}
const even = (n: number): number => { const r = Math.max(2, pyRound(n)); return r + (r & 1) }
const evenDown = (n: number): number => { const r = Math.max(2, Math.trunc(n)); return r - (r & 1) }

export interface CompareGeometry { outW: number; outH: number; paneW: number; paneH: number; side: boolean; capped: boolean }

/** compare_geometry: pane A over pane B, or left of it, both in pane A's shape, never upscaled, the
 *  frame held inside one 4K frame. */
export function compareGeometry(srcW: number, srcH: number, { layout, short: want } = COMPARE_DEFAULTS): CompareGeometry {
  const side = layout === 'side'
  const frame = (w: number, h: number): [number, number] => (side ? [2 * w, h] : [w, 2 * h])
  const pane = (short: number): [number, number] => {
    if (srcW >= srcH) { const h = even(short); return [even((h * srcW) / srcH), h] }
    const w = even(short)
    return [w, even((w * srcH) / srcW)]
  }
  const fits = (w: number, h: number) => w * 2 * h <= MAX_FRAME_PIXELS && Math.max(...frame(w, h)) <= MAX_FRAME_SIDE
  let short = Math.min(want, srcW, srcH)
  let [w, h] = pane(short)
  const capped = !fits(w, h)
  if (capped) {
    short = evenDown(short * Math.min(Math.sqrt(MAX_FRAME_PIXELS / (w * 2 * h)), MAX_FRAME_SIDE / Math.max(...frame(w, h))))
    ;[w, h] = pane(short)
    while (short > 2 && !fits(w, h)) { short -= 2; [w, h] = pane(short) }
  }
  const [outW, outH] = frame(w, h)
  return { outW, outH, paneW: w, paneH: h, side, capped }
}

export type Box = [number, number, number, number]
export interface CompareBoxes { captions: [Box, Box]; speeds: [Box, Box]; delta: Box; seam: Box; bar: Box }
/** Where ComparePainter puts each thing, [x, y, w, h], given its measured pill widths: pane B's pills
 *  mirror to its outer edge side by side (_corner), and the gap sits on the seam when stacked, above
 *  the progress bar when not (delta_box). `seam` is the bright hairline; its dark halo is 3× as wide. */
export function compareBoxes(g: CompareGeometry, capW: number, readW: number, deltaW: number): CompareBoxes {
  const unit = Math.min(g.paneW, g.paneH), margin = unit * 0.024
  const capH = unit * 0.042, readH = unit * 0.04, deltaH = unit * 0.062, barH = Math.max(1, unit * 0.009), line = Math.max(1, unit * 0.0022)
  const corner = (b: boolean, w: number, h: number, top: boolean): Box => {
    const y0 = b && !g.side ? g.paneH : 0
    return [b && g.side ? g.outW - margin - w : margin, top ? y0 + margin : y0 + g.paneH - margin - h, w, h]
  }
  return {
    captions: [corner(false, capW, capH, true), corner(true, capW, capH, true)],
    speeds: [corner(false, readW, readH, false), corner(true, readW, readH, false)],
    delta: [(g.outW - deltaW) / 2, g.side ? g.outH - barH - margin - deltaH : g.paneH - deltaH / 2, deltaW, deltaH],
    seam: g.side ? [g.paneW - line / 2, 0, line, g.outH] : [0, g.paneH - line / 2, g.outW, line],
    bar: [0, g.outH - barH, g.outW, barH],
  }
}

/** WEB-8 keeps the source's rate; above 60 it is divided by a whole number, so a 120 or 240 fps
 *  recording still fits H.264's level 5.1 at two 1080p panes (the desktop caps at 30). */
export const compareFps = (src: number): number => src / Math.max(1, Math.ceil(src / 60 - 1e-9))

/** vt_target_bitrate: "High" is 0.10 bit per pixel per frame, "Standard" 0.06 (quality_params). */
export const compareBitrate = (w: number, h: number, fps: number, quality = COMPARE_DEFAULTS.quality): number =>
  Math.max(2e6, Math.trunc(w * h * Math.max(fps, 1) * (quality === 'high' ? 0.1 : 0.06)))

/** H.264 High at the lowest level that covers the frame AND its rate, in macroblocks (4.0: 1080p30,
 *  4.2: 1080p60, 5.1, 5.2; two 1080p panes are over 4.2's frame size at any rate). */
export function avcCodec(w: number, h: number, fps: number): string {
  const mb = Math.ceil(w / 16) * Math.ceil(h / 16)
  const level = [[0x28, 8192, 245760], [0x2a, 8704, 522240], [0x33, 36864, 983040]].find(([, fs, rate]) => mb <= fs! && mb * fps <= rate!)?.[0] ?? 0x34
  return `avc1.6400${level.toString(16)}`
}
