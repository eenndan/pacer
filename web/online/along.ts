// What somebody takes along (SRV-102): one zip with a page to read in any browser, the films as they are, and beside it all that the server has of them as data, from which another account takes the laps in again (fromFile.ts).
import { lapTime } from '../src/app/format'
import { takeOut } from './account'
import { zip } from './zip'

type Row = Record<string, unknown>
/** As the server says it (server/src/domains/account/leave.ts); the names of its tables. */
export interface All { from: string; at: number; account: Row[]; laps: Row[]; comments: Row[]; saidUnderMine?: Row[]; messages: Row[]; ties: Row[]; files: Row[]; [part: string]: unknown; /** By lap: its film and picture beside this file. */ along?: Record<string, { film?: string; picture?: string }>; /** The sound of what was said in messages, comparisons and reviews. */ spoken?: string[] }
export const READ = 'Open me.html', DATA = 'pacer.json'
/** No zip of these is as large as a zip may be (zip.ts); what is over goes into another. */
const MOST = 1.5e9

const text = (v: unknown): string => (typeof v === 'string' ? v : ''), num = (v: unknown): number => (typeof v === 'number' ? v : 0)
const safe = (v: unknown): string => text(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), day = (at: unknown): string => new Date(num(at)).toISOString().slice(0, 10)
/** A name any system takes for a file. */
const plain = (s: string): string => s.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)

/** The page: no script in it and nothing fetched. */
export function page(all: All): string {
  const me = all.account[0] ?? {}, laps = [...all.laps].filter((l) => !l.kept_by).sort((a, b) => num(b.created_at) - num(a.created_at)), said = new Map<string, Row[]>()
  for (const k of [...(all.saidUnderMine ?? []), ...all.comments.filter((x) => laps.some((l) => l.id === x.lap_id) && x.gone_at === null).map((x) => ({ ...x, handle: me.handle, name: me.name }))] as Row[]) said.set(text(k.lap_id), [...(said.get(text(k.lap_id)) ?? []), k])
  const best = new Map<string, Row>()
  for (const l of laps) { const k = text(l.track_name); if (!best.has(k) || num(l.lap_time_s) < num(best.get(k)!.lap_time_s)) best.set(k, l) }
  const talk = (l: Row): string => { const w = (said.get(text(l.id)) ?? []).sort((a, b) => num(a.created_at) - num(b.created_at)); return w.length ? `<ul>${w.map((k) => `<li><b>${safe(k.name)}</b> <small>@${safe(k.handle)}, ${day(k.created_at)}</small><br>${safe(k.text)}</li>`).join('')}</ul>` : '' }
  const one = (l: Row): string => { const a = all.along?.[text(l.id)]; return `<article id="${safe(l.id)}"><h3>${lapTime(num(l.lap_time_s))} <small>${safe(l.track_name)}</small></h3><p><small>${day(l.created_at)} · ${safe(l.vehicle_class)} · ${safe(l.conditions)}${l.visibility === 'private' ? ' · only you saw it' : l.visibility === 'followers' ? ' · for followers' : ''}</small></p>${l.caption ? `<p>${safe(l.caption)}</p>` : ''}${a?.film ? `<video controls preload="none" ${a.picture ? `poster="${encodeURI(a.picture)}"` : ''} src="${encodeURI(a.film)}"></video>` : ''}${talk(l)}</article>` }
  // Of a closed account they wait elsewhere for whoever comes back.
  const follows = [...all.ties, ...((all.setAside ?? []) as Row[]).filter((x) => x.what === 'tie').map((x) => ({ ...(x.v as Row), handle: x.handle }))].filter((t: Row) => t.kind === 'follow' && t.handle), talks = all.spoken ?? [], wrote = all.messages
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(me.name)} on Pacer</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:42rem;margin:0 auto;padding:1rem;color:#111;background:#fff}article{border-top:1px solid #ddd;padding:.5rem 0}h1,h2,h3{line-height:1.2}small{color:#555;font-weight:400}video{width:100%;background:#000}ul{padding-left:1.2rem}li{margin:.4rem 0;overflow-wrap:anywhere}@media(prefers-color-scheme:dark){body{color:#eee;background:#111}small{color:#aaa}article{border-color:#333}a{color:#8cf}}</style>
<h1>${safe(me.name)} <small>@${safe(me.handle)}</small></h1><p>${safe(me.bio)}</p><p>Taken out of Pacer on ${day(all.at)}. ${laps.length} ${laps.length === 1 ? 'lap' : 'laps'}.</p>
<h2>Best times</h2><ul>${[...best].sort(([a], [b]) => a.localeCompare(b)).map(([t, l]) => `<li><b>${lapTime(num(l.lap_time_s))}</b> ${safe(t)} <small>${day(l.created_at)}</small></li>`).join('') || '<li>None yet</li>'}</ul>
<h2>Laps, and what was said under them</h2>${laps.map(one).join('') || '<p>None.</p>'}
<h2>You follow</h2><p>${follows.map((t: Row) => `@${safe(t.handle)}`).join(', ') || 'Nobody.'}</p>
<h2>Messages you wrote</h2>${wrote.length ? `<ul>${[...wrote].sort((a, b) => num(a.at) - num(b.at)).map((m) => `<li><small>${day(m.at)}</small> ${safe(m.text) || '<small>no words</small>'}</li>`).join('')}</ul><p><small>What others wrote to you in messages is theirs and is not in here.</small></p>` : '<p>None.</p>'}
${talks.length ? `<h2>What you said aloud</h2>${talks.map((t) => `<p><audio controls preload="none" src="${encodeURI(t)}"></audio></p>`).join('')}` : ''}
<h2>All the rest</h2><p>Everything Pacer had of you is in <b>${DATA}</b> beside this page, each lap's telemetry too. In another Pacer account, Settings, "Bring laps from a file" takes your laps in from this very zip.</p></html>`
}

export interface Taken { name: string; body: Blob }
/** `films`: with them. `say`: how far it is. More than one where one would be too large. */
export async function along(films: boolean, say: (words: string) => void): Promise<Taken[]> {
  say('Getting your laps…')
  const all = await takeOut() as All, me = all.account[0] ?? {}, files = new Map(all.files.map((f) => [f.address, f])), own = all.laps.filter((l) => !l.kept_by), got: { name: string; body: Blob }[] = [], used = new Set<string>()
  all.along = {}
  const talks = all.files.filter((f) => films && /^audio\//.test(text(f.type)) && f.used_by)
  const want = own.flatMap((l) => ([['film', l.clip_key, 'mp4'], ['picture', l.poster_key, 'jpg']] as const).filter(([, key]) => films && key && files.has(`/media/${text(key)}`)).map(([what, key, end]) => ({ l, what, key: text(key), end }))), missed: string[] = []
  for (const [i, { l, what, key, end }] of want.entries()) {
    say(`Getting film ${i + 1} of ${want.length}…`)
    const base = `films/${day(l.created_at)} ${plain(text(l.track_name))} ${lapTime(num(l.lap_time_s)).replace(':', '.')}`
    let name = `${base}.${end}`
    for (let n = 2; used.has(name); n++) name = `${base} (${n}).${end}`
    const r = await fetch(`/media/${key}`)
    if (!r.ok) { missed.push(name); continue }
    used.add(name)
    got.push({ name, body: await r.blob() });
    (all.along[text(l.id)] ??= {})[what] = name
  }
  for (const [i, f] of talks.entries()) {
    const name = `talks/${day(f.at)} ${i + 1}.${/webm/.test(text(f.type)) ? 'webm' : /ogg/.test(text(f.type)) ? 'ogg' : 'm4a'}`, r = await fetch(text(f.address))
    if (r.ok) { got.push({ name, body: await r.blob() }); (all.spoken ??= []).push(name) } else missed.push(name)
  }
  // What is not there is said, and nothing is given out as whole that is not.
  if (missed.length) throw new Error(`${missed.length} of ${want.length + talks.length} films and talks did not come. Try again, or leave the films out.`)
  say('Packing…')
  const packs: { name: string; body: Blob }[][] = [[{ name: READ, body: new Blob([page(all)]) }, { name: DATA, body: new Blob([JSON.stringify(all)]) }]]
  let size = 0
  for (const f of got) { if (size + f.body.size > MOST && size) { packs.push([]); size = 0 } packs.at(-1)!.push(f); size += f.body.size }
  const stem = `pacer-${text(me.handle)}-${new Date().toISOString().slice(0, 10)}`
  return Promise.all(packs.map(async (p, i) => ({ name: `${stem}${packs.length > 1 ? `-${i + 1}-of-${packs.length}` : ''}.zip`, body: await zip(p) })))
}
/** Into the downloads. */
export function give(t: Taken): void {
  const a = document.createElement('a'), url = URL.createObjectURL(t.body)
  a.href = url
  a.download = t.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
