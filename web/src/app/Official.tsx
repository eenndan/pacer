// SRV-66: "Check against official times", from the foot of the Laps page (Steadier.tsx): a results sheet or a kart timer's laps are pasted, and each way of timing is held
// against them (analysis/official.ts). Nothing of the text is kept or sent; what the driver saves is figures alone. Official times are shown here and nowhere else: a typed
// time proves nothing (docs/DECISIONS.md SRV-66.2). A chunk of its own, fetched at the button's press.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { filmOf } from '../analysis/filmLaps'
import { type Checked, common, figures, layOn, lineOf, noteOf, piecesOf, readSheet, type Row, type Way, WAYS, type Why } from '../analysis/official'
import { saveFile } from '../analysis/saveFile'
import { steadyLaps } from '../analysis/steadyLaps'
import { wanderLevel } from '../analysis/wander'
import type { Session } from '../contracts'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { lapTime } from './format'
import { steadied } from './Sectors'
import { settle, unsettled } from './steadyNow'
import './official.css'

const NAME: Record<Way, string> = { gps: 'GPS', drift: 'Drift out', film: 'Film' }
const SAYS: Record<Why, string> = {
  empty: 'No lap times found in this.', few: 'Too few laps to go by: at least 7 that both have are needed.',
  sorted: 'These go from the quickest to the slowest, so the order they were driven in is lost. Paste them with their lap numbers.', far: 'Nothing here is near your lap times.',
  gaps: 'Lines seem to be missing here, and nothing says which. Paste them with their lap numbers.',
  unsure: 'It can’t be told for sure which of these laps is which of yours, so nothing is compared. It may be another session or driver. All laps in their order, with their numbers, help most.',
}
const LEFT: [Row['how'], string][] = [['unsure', 'not sure which of yours'], ['joined', 'one lap in yours'], ['absent', 'not timed here'], ['odd', 'over 2 s off, a slip in the sheet?']]
const off = (v: number | undefined): string => (v === undefined ? '' : `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(3)}`)

function Table({ of }: { of: Checked['off'] }) {
  return (
    <table class="ofc-ways">
      <thead><tr><th scope="col">Off by, s</th><th scope="col">Laps</th><th scope="col">Median</th><th scope="col">Spread</th><th scope="col">Worst</th></tr></thead>
      <tbody>{WAYS.map((w) => { const f = figures(of, w); return f ? <tr key={w}><th scope="row">{NAME[w]}</th><td>{f.n}</td><td>{f.median.toFixed(3)}</td><td>{f.spread.toFixed(3)}</td><td>{Math.abs(f.most).toFixed(3)} <small>lap {f.at}</small></td></tr> : null })}</tbody>
    </table>
  )
}

function Check({ session: s }: { session: Session }) {
  const [text, setText] = useState(''), [read, setRead] = useState(''), [steady, setSteady] = useState<Session['steady']>(undefined)
  useEffect(() => {
    let live = true
    void (async () => { const is = unsettled(s) ? ((await settle(s)) ? s.steady : null) : s.steady !== undefined ? s.steady : await steadied(s); if (live) setSteady(is ?? null) })().catch((e) => { console.warn('[official]', e); if (live) setSteady(null) })
    return () => { live = false }
  }, [s])
  useEffect(() => { const t = setTimeout(() => setRead(text), 250); return () => clearTimeout(t) }, [text])
  const film = s.film?.of === filmOf(s) ? s.film : undefined
  const pieces = useMemo(() => piecesOf(s, steady ? steadyLaps(Object.create(s, { steady: { value: steady } }) as Session) : null, film ? steadyLaps(s, film) : null), [s, steady, film])
  const sheet = useMemo(() => (read.trim() ? readSheet(read) : null), [read]), is = useMemo(() => (sheet ? layOn(sheet, pieces) : null), [sheet, pieces]), c = is && typeof is !== 'string' ? is : null
  const line = useMemo(() => (c ? lineOf(c, pieces, s) : null), [c]), all = c ? common(c.off) : []
  const save = async (): Promise<void> => { const said = await saveFile(new Blob([noteOf(c!, line, { laps: s.laps.filter((l) => l.valid).length, wanderS: wanderLevel(s), film: film?.sure ?? null })], { type: 'text/plain' }), 'pacer-timing-check.txt', null); toast(/^exp.*fail/.test(said) ? 'The figures couldn’t be saved' : 'Figures saved') }
  return (
    <div class="ofc">
      <label for="ofc-text">Paste the lap times of this session from the results sheet or the kart’s timer, all of them in their order. Lap numbers and other columns may stay.</label>
      <textarea id="ofc-text" rows={6} autofocus spellcheck={false} autocomplete="off" autocapitalize="off" placeholder={'1  0:47.384\n2  0:47.112\n3  0:46.950'} value={text} onInput={(e) => setText(e.currentTarget.value)} />
      <p class="k-meta">Read on this device alone, and not kept.{steady === undefined ? ' Working out the drift of GPS…' : ''}{film ? '' : ' The film has not been read for this recording: time the laps from it first, and it is compared too.'}</p>
      <div aria-live="polite">
        {typeof is === 'string' ? <p class="ofc-no">{SAYS[is]}</p> : null}
        {c && line?.elsewhere ? <p class="ofc-no">The official times fit much better {Math.round(100 * Math.abs(line.at))} % of a lap {line.at > 0 ? 'after' : 'before'} your start line, so they seem to be taken there. Move your line to where they are taken, and check again.</p> : null}
        {c && !line?.elsewhere ? (
          <>
            <p><b>{c.off.length} of {c.rows.length} official laps are found among yours.</b>{LEFT.map(([how, why]) => { const of = c.rows.filter((r) => r.how === how); return of.length ? ` ${of.length > 1 ? 'Laps' : 'Lap'} ${of.map((r) => r.n).join(', ')}: ${why}.` : '' })}{sheet!.cut ? ' The text was too long, and its end was not read.' : ''}</p>
            <Table of={c.off} />
            {all.length > 1 && all.length < c.off.length ? <><p>On the {all.length} laps that all of them have:</p><Table of={all} /></> : null}
            <details>
              <summary>Lap by lap</summary>
              <table><thead><tr><th scope="col">Lap</th><th scope="col">Yours</th><th scope="col">Official</th>{WAYS.map((w) => <th scope="col" key={w}>{NAME[w]}</th>)}</tr></thead>
                <tbody>{c.off.map(({ row, by }) => <tr key={row.n}><th scope="row">{row.n}</th><td>{pieces[row.is!]!.name}</td><td>{lapTime(row.time)}</td>{WAYS.map((w) => <td key={w}>{off(by[w])}</td>)}</tr>)}</tbody></table>
            </details>
            <button type="button" class="k-btn wide" onClick={() => void save()}>Save the figures</button>
            <p class="k-meta">A small text of how far each way was off, without lap times, names, place or date.</p>
          </>
        ) : null}
      </div>
    </div>
  )
}

export const openOfficial = (session: Session): void => { void openSheet({ title: 'Check against official times' }, () => <Check session={session} />) }
