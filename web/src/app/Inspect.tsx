// WEB-223: "Inspect this number" (studio/provenance_panel.py): draws one Provenance (analysis/provenance.ts) and knows nothing of laps.
import type { Provenance, Table } from '../analysis/provenance'
import { PROVISIONAL, show, toCsv, verdict, windowText } from '../analysis/provenance'
import { pyFixed } from '../analysis/ideal'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import './inspect.css'

const MAX = 400
function Rows({ t }: { t: Table }) {
  return <section>
    <h3>{t.caption}</h3>
    <div class="insp-scroll" tabIndex={0} role="region" aria-label={t.caption}>
      <table>
        <thead><tr>{t.columns.map((c) => <th scope="col" key={c}>{c}</th>)}</tr></thead>
        <tbody>{t.rows.slice(0, MAX).map((r, i) => <tr key={i} class={typeof r[11] === 'string' && r[11] !== 'fix' ? 'edge' : undefined}>{r.map((c, k) => <td key={k} class={t.digits[k] === null ? 'word' : undefined}>{show(c, t.digits[k] ?? null)}</td>)}</tr>)}</tbody>
      </table>
    </div>
    <p class="k-meta">{t.rows.length > MAX ? `The first ${MAX} of ${t.rows.length} rows: the copy has them all. ` : ''}{t.note}</p>
  </section>
}

function Body({ p }: { p: Provenance }) {
  const v = verdict(p), [big, small] = p.formatted.split('.')
  const copy = async (): Promise<void> => {
    try { await navigator.clipboard.writeText(toCsv(p)); toast('Copied as CSV') } catch { toast('Could not copy: the browser refused', { bad: true }) }
  }
  const facts: [string, string, string?][] = [
    ['Fixes', String(p.n), p.locks.every(([k]) => k === 'unknown') ? 'lock not reported' : p.locks.map(([k, n]) => `${n} ${k}`).join(', ')],
    ['Window', pyFixed(p.window.hi - p.window.lo, p.window.kind === 'time' ? 3 : 1) + (p.window.kind === 'time' ? ' s' : ' m'), windowText(p)],
    ['DOP', p.dop ? pyFixed(p.dop[1], 2) : '—', p.dop ? `${pyFixed(p.dop[0], 2)} to ${pyFixed(p.dop[2], 2)}` : 'not reported by this camera'],
    ['Between fixes', p.spacingS ? `${pyFixed(p.spacingS * 1000, 0)} ms` : '—', `${p.gaps || 'no'} gap${p.gaps === 1 ? '' : 's'}`],
  ]
  return <div class="insp">
    <div class="insp-top">
      <div class="insp-n">{big}<small>.{small}</small></div>
      <button type="button" class="k-btn" onClick={() => void copy()}><Icon name="download-simple" size={20} />Copy as CSV</button>
    </div>
    <p class={`insp-again ${v.ok === null ? '' : v.ok ? 'ok' : 'off'}`}><Icon name={v.ok ? 'check' : 'info'} size={18} />{v.text}</p>
    {p.provisional ? <p class="insp-again off"><Icon name="warning-circle" size={18} />{PROVISIONAL}</p> : null}
    <dl class="insp-facts">{facts.map(([k, a, b]) => <div key={k}><dt>{k}</dt><dd>{a}{b ? <small>{b}</small> : null}</dd></div>)}</dl>
    <section><h3>How it is measured</h3><p>{p.method}</p></section>
    <section><h3>The sum</h3><ol class="insp-steps">{p.steps.map(([k, t]) => <li key={k}><span>{k}</span><code>{t}</code></li>)}</ol></section>
    {p.tables.map((t) => <Rows key={t.caption} t={t} />)}
    <section><h3>Worth knowing</h3><ul>{p.notes.map((t) => <li key={t}>{t}</li>)}<li>Times are on {p.clock}.</li></ul></section>
  </div>
}
export const openInspect = (p: Provenance): void => void openSheet({ title: p.title, kind: 'wide' }, () => <Body p={p} />)
