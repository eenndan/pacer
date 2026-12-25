// Stands in for src/store/db.ts in the reference server (WEB-146): the `social` store alone, as rows of one SQLite file in the
// server's own temporary directory. node:sqlite answers at once, so a change is one transaction with nothing between its look and
// its writes, and everybody's changes come one after the other.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Write } from '../../src/store/db'

export type { Write }
export const COUNT_KEY = 'pacer.recent'   // named by store/sessions.ts, which nothing here runs
interface Row { id: string }
interface Range { lower?: string; upper: string }

export const DIR = process.env.PACER_REFERENCE_DIR!, FILE = join(DIR, 'social.sqlite')
const db = new DatabaseSync(FILE)
// What is deleted is overwritten: a row that was only unlinked could still be read in the file, against "nowhere in storage" (WEB-117).
db.exec(`PRAGMA secure_delete = ON; PRAGMA journal_mode = MEMORY;
  CREATE TABLE rec (id TEXT PRIMARY KEY, json TEXT NOT NULL) WITHOUT ROWID; CREATE TABLE session (key TEXT PRIMARY KEY, account TEXT NOT NULL)`)
const one = db.prepare('SELECT json FROM rec WHERE id = ?'), some = db.prepare('SELECT json FROM rec WHERE id <= ? ORDER BY id'), within = db.prepare('SELECT json FROM rec WHERE id >= ? AND id < ? ORDER BY id'), count = db.prepare('SELECT count(*) n FROM rec WHERE id <= ?')
const put = db.prepare('INSERT OR REPLACE INTO rec VALUES (?, ?)'), add = db.prepare('INSERT INTO rec VALUES (?, ?)'), del = db.prepare('DELETE FROM rec WHERE id = ?')
const session = db.prepare('SELECT account FROM session WHERE key = ?'), begin = db.prepare('INSERT INTO session VALUES (?, ?)')

export const rowOf = <T>(id: string): T | undefined => { const r = one.get(id); return r && (JSON.parse(r.json as string) as T) }
export const rowsUpTo = <T>(upper: string): T[] => some.all(upper).map((r) => JSON.parse(r.json as string) as T)
export const accountOf = (key: string): string | undefined => session.get(key)?.account as string | undefined
export const beginSession = (key: string, account: string): void => { begin.run(key, account) }

// ---- what the contract suite does to a store (targets.ts), and nobody else ------------------------------------------------
export const test = {
  broken: false,
  /** The room there is, in records. */
  room: Infinity,
  /** The next look waits here, after it has read. */
  gate: null as { reached: () => void; open: Promise<void> } | null,
  holds: (text: string): boolean => readFileSync(FILE).includes(text) || rowsUpTo<Row>('\uffff').some((r) => JSON.stringify(r).includes(text)),
}
async function waited<T>(found: T): Promise<T> {
  const g = test.gate
  test.gate = null
  g?.reached()
  await g?.open
  return found
}

// ---- db.ts's own ----------------------------------------------------------------------------------------------------------
export const get = async <T>(_: string, key: string): Promise<T | undefined> => waited(rowOf<T>(key))
export const gets = async <T>(_: string, keys: readonly string[]): Promise<(T | undefined)[]> => keys.map((k) => rowOf<T>(k))
export const getAll = async <T>(_: string, range?: Range): Promise<T[]> => rowsUpTo<T & Row>(range?.upper ?? '\uffff').filter((r) => r.id >= (range?.lower ?? ''))
/** In one part: nothing here waits for a frame. */
export async function* inParts<T extends Row>(_: string, from: string, below: string): AsyncGenerator<T[]> {
  yield within.all(from, below).map((r) => JSON.parse(r.json as string) as T)
}

export async function change(_: string[], reads: [string, string | Range, 'count'?][], decide: (...found: any[]) => Write[]): Promise<void> {
  db.exec('BEGIN IMMEDIATE')
  try {
    const keep = (how: typeof put, r: unknown) => {
      if (test.broken || --test.room < 0) throw new Error('no room')
      how.run((r as Row).id, JSON.stringify(r))
    }
    for (const o of decide(...reads.map(([, k, n]) => (n ? count.get((k as Range).upper)!.n : typeof k === 'string' ? rowOf(k) : rowsUpTo(k.upper))))) {
      // Without the ids of the last changes (localApi.ts `Rev`): each request's look is its first, and a deleted lap's id is to be nowhere.
      if (o.put !== undefined) keep(put, (o.put as Row).id === 'rev' ? { ...(o.put as Row), log: undefined } : o.put)
      if (o.add !== undefined) keep(add, o.add)
      if (o.del !== undefined) del.run(o.del as string)
      if (o.edit) { const was = rowOf(o.edit[0] as string); if (was) keep(put, o.edit[1](was as never)) }
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
/** There is one build of a server at a time. */
export const OLD = '', isOld = (): boolean => false
export const write = (ops: Write[]): Promise<void> => change([], [], () => ops)
