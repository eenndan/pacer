// "Bring your 12 laps" (SRV-11): who will see them, with their videos or not, and how far it is. It goes on when the sheet is closed.
import { useEffect, useState } from 'preact/hooks'
import { Segmented } from '../src/kit/controls'
import { openSheet } from '../src/kit/Sheet'
import type { Visibility } from '../src/social/contracts'
import { WHO, plural } from '../src/social/ui'
import { type Item, bring, bringing, halt, kept, left, onBringing, over, waiting } from './bringing'
import './online.css'

const mb = (n: number): string => `${Math.max(1, Math.round(n / 1e6))} MB`
export function useBringing() { const [, draw] = useState(0); useEffect(() => onBringing(() => draw((n) => n + 1)), []); return bringing() }

function Panel(props: { close: () => void; /** Out of a file, and not this browser's. */ given?: readonly Item[] }) {
  const [all, set] = useState<readonly Item[] | null>(null), [seen, see] = useState<Visibility>('private'), [films, want] = useState(true), [not, leave] = useState<ReadonlySet<string>>(new Set()), now = useBringing()
  useEffect(() => { if (!now?.on) void (props.given ? Promise.resolve(left(props.given)) : waiting().then((l) => l.map(kept))).then(set) }, [now?.on])
  if (now?.on || (now && !all)) return (
    <div class="on-bring">
      <p role="status"><b class="tnum">{now.done + now.out.length} of {now.of}</b> {now.words ?? 'laps are on the server'}</p>
      <progress aria-label="Laps brought" max={now.of} value={now.done + now.out.length} />
      <p class="k-meta">You can close this and go on. Pacer has to stay open.</p>
      <div class="on-acts"><button type="button" class="k-btn" onClick={halt}>Stop</button><button type="button" class="k-btn primary" onClick={props.close}>Close</button></div>
    </div>
  )
  if (!all) return <div class="on-bring" aria-busy="true"><p>…</p></div>
  const some = all.filter((p) => !not.has(p.id)), bytes = some.reduce((n, p) => n + p.filmBytes, 0), filmed = some.filter((p) => p.filmBytes > 0).length
  return (
    <div class="on-bring">
      {now ? <p role="status">{now.done ? `${plural(now.done, 'lap')} brought. ` : ''}{now.words}</p> : null}
      {now?.out.length ? <div class="on-out"><p>{plural(now.out.length, 'lap')} could not be brought:</p><ul>{now.out.map((x) => <li key={x}>{x}</li>)}</ul></div> : null}
      {all.length ? <>
        <p>{props.given ? (all.length > 1 ? `${all.length} laps are in the file.` : 'One lap is in the file.') : all.length > 1 ? `${all.length} laps you shared here before there was a server.` : 'A lap you shared here before there was a server.'} A copy goes up: speed, line and times, your words{filmed ? ', the videos if you like' : ''}. They stay in {props.given ? 'the file' : 'this browser'} too, and carry today's date on the server.</p>
        {props.given && all.length > 1 ? <fieldset class="on-laps"><legend>Which ones</legend>{all.map((p) => <label key={p.id} class="soc-check on-check"><input type="checkbox" checked={!not.has(p.id)} onChange={(e) => { const s = new Set(not); if (e.currentTarget.checked) s.delete(p.id); else s.add(p.id); leave(s) }} /><span><b class="tnum">{p.label}</b>{p.caption ? <><br />{p.caption}</> : null}</span></label>)}</fieldset> : null}
        <Segmented label="Who sees them" options={(['private', 'followers', 'public'] as const).map((v) => ({ value: v, label: WHO[v] }))} value={seen} onChange={see} />
        {filmed ? <label class="soc-check on-check"><input type="checkbox" checked={films} onChange={(e) => want(e.currentTarget.checked)} /><span>With {plural(filmed, 'video')}, {mb(bytes)}</span></label> : null}
        <button type="button" class="k-btn primary big wide" disabled={!some.length} onClick={() => void bring(seen, films, props.given && some)}>{some.length === 1 ? 'Bring the lap' : `Bring ${some.length} laps`}</button>
      </> : <><p>{now ? 'Nothing is left to bring.' : props.given ? 'You have had all of these from this file.' : 'All your laps are on the server.'}</p><button type="button" class="k-btn primary wide" onClick={props.close}>Done</button></>}
    </div>
  )
}
export const open = (given?: readonly Item[]): void => { if (given) over(); void openSheet({ title: 'Bring your laps' }, (close) => <Panel close={close} given={given} />) }
