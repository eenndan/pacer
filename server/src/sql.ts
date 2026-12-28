// SQL put together from pieces, every value bound. `sql` is the ONLY way a query is written here: a value in `${}` becomes a `?`, another piece is laid in.
export class Sql { constructor(readonly text: string, readonly args: readonly unknown[]) {} }
export function sql(parts: TemplateStringsArray, ...values: unknown[]): Sql {
  let text = parts[0]!
  const args: unknown[] = []
  values.forEach((v, i) => {
    if (v instanceof Sql) { text += v.text; args.push(...v.args) } else { text += '?'; args.push(v === undefined ? null : typeof v === 'boolean' ? +v : v) }
    text += parts[i + 1]
  })
  return new Sql(text, args)
}
export const NONE = new Sql('', []), TRUE = new Sql('1', [])
export const join = (all: readonly Sql[], by = ', '): Sql => new Sql(all.map((s) => s.text).join(by), all.flatMap((s) => s.args))
export const and = (...all: (Sql | null | false | undefined)[]): Sql => { const on = all.filter((x): x is Sql => !!x); return on.length ? join(on.map((s) => new Sql(`(${s.text})`, s.args)), ' AND ') : TRUE }
/** `x IN ${list(ids)}`: one bound value however many there are (D1 takes 100 to a query). */
export const list = (all: Iterable<string | number>): Sql => sql`(SELECT value FROM json_each(${JSON.stringify([...all])}))`

/** For the head of a batch: goes through only where `so` holds at that moment, and else nothing of the batch is done (SRV-102). What was read before a batch may be otherwise by then. */
export const only = (so: Sql): Sql => sql`SELECT json(CASE WHEN ${so} THEN '1' ELSE 'moved' END)`
/** Whether that is why a batch was not done. */
export const isMoved = (e: unknown): boolean => /malformed JSON/i.test(String((e as Error)?.message ?? e))
/** The database holds no more (docs/DEPLOY.md, "What goes wrong"): Cloudflare's words for it, and SQLite's. */
export const isFull = (e: unknown): boolean => /Exceeded maximum DB size|SQLITE_FULL|disk is full/i.test(String((e as Error)?.message ?? e))
