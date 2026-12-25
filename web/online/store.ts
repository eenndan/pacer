// Stands in for src/community/store.ts in the online build: the same records in the same IndexedDB, on a shelf of their own for each person who signs in here,
// and those that are the page's own (keeps.ts `isKept`: the card for the next session, club days, letters ...) also on the server, so that they are on every
// device. A page reads and writes here and waits for nobody: what was written goes up a moment later, or when there is a line again. The later of two wins.
import type { Collection, Dump, Kept } from '../src/community/store'
import * as own from '../src/community/store'
import { SocialError } from '../src/social/contracts'
import { BATCH, BATCH_BYTES, RECORD_MOST, isKept, type KeptRecord } from '../../server/src/keeps'
import { fits } from '../../server/src/follows'
import { onWho, who } from './seen'
import { ask } from './wire'

export { newId } from '../src/community/store'
export type { Collection, Dump, Kept }

// ---- each person's own shelf -----------------------------------------------------------------------------------------

/** A review that is not sent yet follows its writer, though the page takes it for this browser's own (SRV-18). */
const REVIEWS = 'my-reviews', AS: Record<string, string> = { '~review-drafts': REVIEWS }
/** `~name` stays with the browser, whoever it is; so the sign stands first here too. */
const shelfOf = (name: string, id: string): string => (name.startsWith('~') ? `~${id}|${name.slice(1)}` : `${id}|${name}`)
/** The name as the pages know it; null: another person's, or this file's own. */
function nameOf(shelf: string): string | null {
  const m = /^(~?)([^|]*)\|(.+)$/.exec(shelf)
  return !m || m[2] !== who() || m[3]!.startsWith('%') ? null : m[1]! + m[3]!
}
const names = new Set<string>()
export const onKept: typeof own.onKept = (f) => own.onKept((all) => {
  // Without a shelf: said by `touch`, here or by the server.
  const some = all.flatMap((n) => (n.includes('|') ? nameOf(n) ?? [] : n))
  if (some.length) f(some)
})
export const touch = own.touch

/** What is still to go up, and how far down was read: under names no page can have. */
interface Due { id: string; c: string; rid: string; at: number }
const dueOf = (id: string): Collection<Due> => own.collection<Due>(`~${id}|%due`), readOf = (id: string): Collection<{ id: string; from: string }> => own.collection(`~${id}|%read`)
async function changed(id: string, c: string, ids: readonly string[]): Promise<void> {
  if (!id || !ids.length || !isKept(c)) return
  const at = Date.now()
  await dueOf(id).put(...ids.map((rid) => ({ id: `${c}|${rid}`, c, rid, at })))
  soon()
}

export function collection<T extends Kept>(called: string): Collection<T> {
  const name = AS[called] ?? called
  names.add(name)
  const on = (id = who()): Collection<T> => own.collection<T>(shelfOf(name, id))
  return {
    name: called,
    get: (id) => on().get(id), list: () => on().list(),
    async put(...them) { const id = who(); await on(id).put(...them); await changed(id, name, them.map((v) => v.id)) },
    async change(rid, f) { const id = who(), is = await on(id).change(rid, f); await changed(id, name, [rid]); return is },
    async remove(...ids) { const id = who(); await on(id).remove(...ids); await changed(id, name, ids) },
  }
}

export const dump = async (): Promise<Dump> => (await own.dump()).flatMap(({ c, v }) => { const name = nameOf(c); return name === null ? [] : [{ c: name, v }] })
export async function restore(all: Dump): Promise<Dump> {
  const id = who(), fresh = (await own.restore(all.map(({ c, v }) => ({ c: shelfOf(c, id), v })))).map(({ c, v }) => ({ c: nameOf(c)!, v }))
  for (const { c, v } of fresh) await changed(id, c, [v.id])
  return fresh
}
export async function takeBack(all: Dump): Promise<void> { for (const { c, v } of all) await collection(c).remove(v.id) }
export async function wipe(by: string, but: readonly string[] = []): Promise<void> { for (const { c, v } of await dump()) if ((v as { by?: string }).by === by && !but.includes(c)) await collection(c).remove(v.id) }

// ---- up and down -------------------------------------------------------------------------------------------------------

const WAIT_MS = 800, AGAIN_MS = 60_000
let timer = 0, busy = false, once = false
function soon(ms = WAIT_MS): void { clearTimeout(timer); timer = window.setTimeout(() => void sync(), ms) }
/** One at a time in this page; two tabs at once say the same thing twice, which changes nothing. */
async function sync(): Promise<void> {
  const id = who()
  if (!id || !navigator.onLine) return
  if (busy) { once = true; return }
  busy = true
  try { await up(id); await down(id); for (const f of allHere) f(id) } catch (e) {
    // Signed out, or another person signed in, or no line: what is due stays due.
    if (!(e instanceof SocialError)) console.error(e)
    if (!(e instanceof SocialError && e.code === 'signed-out')) soon(AGAIN_MS)
  } finally { busy = false; if (once) { once = false; soon() } }
}
/** An answer by voice waits on the device it was recorded on. */
const bare = (c: string, v: Kept | null): Kept | null => { if (c !== REVIEWS || !v) return v; const { talk: _, ...more } = v as Kept & { talk?: true }; return more }
const allHere = new Set<(id: string) => void>()
/** `f` hears that all the server has of this person is here. */
export const onDown = (f: (id: string) => void): void => void allHere.add(f)
async function up(id: string): Promise<void> {
  const due = dueOf(id), all = (await due.list()).sort((a, b) => a.at - b.at)
  for (let i = 0; i < all.length && who() === id;) {
    const some: { d: Due; r: KeptRecord }[] = []
    let bytes = 0
    for (; i < all.length && some.length < BATCH; i++) {
      const d = all[i]!, v = bare(d.c, (await own.collection(shelfOf(d.c, id)).get(d.rid)) ?? null), n = v ? new TextEncoder().encode(JSON.stringify(v)).length : 0
      if (n > RECORD_MOST || (v && fits(d.c, v) === false)) { console.warn(`[store] ${d.c}: a record (${n} bytes) stays in this browser`); await done(due, [d]); continue }
      if (some.length && bytes + n > BATCH_BYTES) break
      bytes += n
      some.push({ d, r: { c: d.c, id: d.rid, v, at: d.at } })
    }
    if (!some.length || who() !== id) continue
    try { await ask('more/kept/put', [some.map((x) => x.r), id]) } catch (e) {
      if (!(e instanceof SocialError) || e.code !== 'invalid') throw e
      // No room, or one it does not take: they stay here, and the others go.
      console.warn(`[store] not kept on the server: ${e.message}`)
    }
    await done(due, some.map((x) => x.d))
  }
}
/** What was written again meanwhile is still due. */
const done = async (due: Collection<Due>, all: readonly Due[]): Promise<void> => { for (const d of all) await due.change(d.id, (now) => (now && now.at !== d.at ? now : undefined)) }
async function down(id: string): Promise<void> {
  const read = readOf(id)
  let at: string | null = (await read.get('from'))?.from ?? null
  for (;;) {
    const got: { records: KeptRecord[]; next: string | null; from: string | null } = await ask('more/kept/since', [at, id])
    if (who() !== id) return
    const due = new Map((await dueOf(id).list()).map((d) => [d.id, d.at]))
    for (const r of got.records) {
      if (!isKept(r.c) || (due.get(`${r.c}|${r.id}`) ?? -1) >= r.at) continue
      const on = own.collection(shelfOf(r.c, id)), was = await on.get(r.id)
      if (r.v === null) { if (was) await on.remove(r.id) } else if (JSON.stringify(bare(r.c, was ?? null)) !== JSON.stringify(r.v)) await on.put({ ...r.v as Kept, ...(r.c === REVIEWS && (was as { talk?: true } | undefined)?.talk ? { talk: true } : {}) })
    }
    at = got.next ?? got.from
    if (at) await read.put({ id: 'from', from: at })
    if (!got.next) return
  }
}
own.onKept((all) => { if (all.includes('kept')) soon(200) })
onWho(() => { own.touch(...names, 'activity', 'people'); soon(0) })
addEventListener('online', () => soon(0))
document.addEventListener('visibilitychange', () => { if (!document.hidden) soon() })
soon(1500)
