// The linked charts (WEB-212): one x axis, one window, one cursor with the map and the videos (chartDraw.ts paints).
import { useEffect, useMemo, useRef } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { Chip, Segmented } from '../kit/controls'
import { type ChartLayout, type ChartModel, chartHands, chartHeight, drawCharts, drawCursor, layoutChart, snapped, spoken, zoomed } from './chartDraw'
import { nameIn } from './CompareStage'
import { AXES, LABEL, SHORT, openRows, rowsFor } from './Rows'
import { type Studio, useCursor, useStudio } from './store'
import { useCanvas } from './useCanvas'
import './Charts.css'

export function Charts(props: { st: Studio; phone?: boolean; /** Little room beside the rows' names: the axis is chosen among the rows. */ tight?: boolean }) {
  const { st, phone, tight } = props, slots = useStudio(st, (s) => s.slots), answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), window = useStudio(st, (s) => s.window), part = useStudio(st, (s) => s.part), channels = useStudio(st, (s) => s.channels), playing = useStudio(st, (s) => s.playing), axis = useStudio(st, (s) => s.axis)
  const can = rowsFor(slots.length), shown = channels.filter((c) => can.includes(c)), laps = st.laps
  const model = useMemo((): ChartModel => ({ laps: laps.map((lap, slot) => ({ lap, slot, name: nameIn(slots, slots[slot]!, slots[focus]), spans: answer?.spans[slot] })), focus, window, channels: shown.length ? shown : ['speed'], corners: answer?.corners ?? [], lit: part === null ? null : answer?.parts[part] ?? null, along: axis }),
    [laps[0], slots, answer, focus, window, channels, part, axis])
  const layout = useRef<ChartLayout | null>(null), box = useRef<HTMLDivElement>(null), now = useRef(model)
  now.current = model
  const c = useCanvas((ctx, size, ink) => { layout.current = drawCharts(ctx, size, ink, model) }, (ctx, size, ink) => drawCursor(ctx, ink, now.current, layout.current ?? layoutChart(size, now.current), st.at, st.hover), [model])
  useCursor(st, () => c.over(), [])
  // Said when it rests, not at every frame.
  useEffect(() => { if (!playing) box.current!.setAttribute('aria-valuetext', spoken(model, st.at)) }, [playing, model])
  useEffect(() => chartHands(box.current!, {
    layout: () => layout.current, window: () => st.s.window, zoom: (w) => st.zoom(w), leave: () => st.hoverAt(null),
    cursor: (at, how) => { st.point(at, how); if (how === 'press') box.current!.setAttribute('aria-valuetext', spoken(now.current, at)) },
    snap: (at) => (layout.current ? snapped(now.current, layout.current, at) : at),
  }), [])
  const zoomBy = (k: number): void => st.zoom(zoomed(window, k, st.at >= window[0] && st.at <= window[1] ? st.at : (window[0] + window[1]) / 2))
  const from = new Set(laps.flatMap((l) => (l.g ? [l.g.source] : []))), apart = from.size > 1 && (shown.includes('across') || shown.includes('along'))
  const whole = window[1] - window[0] >= 0.999
  return (
    <section class="cs-charts" aria-label="Charts">
      <div class="cs-charts-top">
        <div class="k-chips" role="group" aria-label="Channels">
          {can.map((ch) => <Chip key={ch} label={LABEL[ch]} on={shown.includes(ch)} onClick={() => st.row(ch)}>{SHORT[ch] ?? LABEL[ch]}</Chip>)}
        </div>
        {phone || tight ? null : <Segmented label="Along the bottom" options={AXES} value={axis} onChange={(a) => st.along(a)} />}
        <span class="cs-zoom">
          <button type="button" class="k-icon-btn rows" aria-label="Chart rows" title="Chart rows" onClick={() => openRows(st)}><Icon name="sliders-horizontal" size={20} /></button>
          <button type="button" class="k-icon-btn" aria-label="Zoom out" disabled={whole} onClick={() => zoomBy(1.6)}><Icon name="arrows-in" size={20} /></button>
          <button type="button" class="k-icon-btn" aria-label="Zoom in" onClick={() => zoomBy(1 / 1.6)}><Icon name="arrows-out" size={20} /></button>
          {whole ? null : <button type="button" class="k-btn small" onClick={() => st.whole()}>Whole lap</button>}
        </span>
      </div>
      <div ref={box} class="cs-chart" style={{ height: `${chartHeight(model.channels, slots.length, phone)}px` }} role="slider" tabIndex={0} aria-label="Place on the lap" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(st.at * 100)}>
        <canvas ref={c.still} aria-hidden="true" /><canvas ref={c.moving} aria-hidden="true" />
      </div>
      {apart ? <p class="cs-foot">These laps' g was measured differently: compare the shapes, not the figures.</p> : null}
    </section>
  )
}
