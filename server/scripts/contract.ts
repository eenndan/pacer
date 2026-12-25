// What `npm run contract -- --target server` (web/scripts/social-contract.mjs) starts in place of src/index.ts: the same server, and beside it what a
// test asks of it that no page can. It is no part of the worker: nothing in src/ or wrangler.jsonc names it, and no deploy takes it.
//   ?jar=<name>   the cookie of another person: a page has room for one alone, and cannot see it
//   /api/test/... time passes, the database takes no writes, what it holds
import worker, { Live } from '../src/index'
import { clean } from '../src/cron'
import type { Env } from '../src/ctx'

export { Live }

const real = Date.now, jars = new Map<string, string>()
let ahead = 0, off = false, asked = 0
Date.now = () => real() + ahead
/** The database as it is when nothing can be written; the count of questions is not what is tested. */
const readOnly = (env: Env): Env => ({ ...env, DB: new Proxy(env.DB, { get: (db, k) => (k === 'prepare' ? (q: string) => { if (/^\s*(INSERT|UPDATE|DELETE)/i.test(q) && !/INTO limits/.test(q)) throw new Error('no writes'); return db.prepare(q) } : (db[k as keyof D1Database] as (...a: unknown[]) => unknown).bind(db)) }) })

async function test(env: Env, exec: ExecutionContext, hook: string, a: { ms: number; id: string; text: string }): Promise<unknown> {
  // Time that passes takes the clean-up with it, which tells what fell due meanwhile.
  if (hook === 'later') { ahead += a.ms; await clean(env, exec) }
  if (hook === 'break') off = true
  // Its telemetry is a file here, of which the suite says nothing while the lap is there.
  if (hook === 'files') return (await env.DB.prepare("SELECT key FROM blobs WHERE used_by = ?1 AND (type <> 'application/json' OR NOT EXISTS (SELECT 1 FROM laps WHERE id = ?2))").bind(`lap:${a.id}`, a.id).all<{ key: string }>()).results.map((r) => r.key)
  if (hook === 'holds') {
    await clean(env, exec)
    const all = (await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'").all<{ name: string }>()).results
    for (const { name } of all) if (JSON.stringify((await env.DB.prepare(`SELECT * FROM "${name}"`).all()).results).includes(a.text)) return true
    return false
  }
  return null
}

export default {
  async fetch(req, env, exec) {
    const url = new URL(req.url), jar = url.searchParams.get('jar')
    if (url.pathname.startsWith('/api/test/')) return Response.json({ value: await test(env, exec, url.pathname.slice(10), await req.json()) })
    // A case asks in seconds what a person does in an hour: the questions are not counted here. What makes something others see still is.
    if (++asked % 200 === 0) await env.DB.prepare("DELETE FROM limits WHERE key LIKE 'ask|%'").run()
    const its = off ? readOnly(env) : env
    if (!jar) return worker.fetch(req, its, exec)
    const headers = new Headers(req.headers)
    headers.delete('cookie')
    if (jars.has(jar)) headers.set('cookie', jars.get(jar)!)
    const r = await worker.fetch(new Request(req, { headers }) as typeof req, its, exec), set = r.headers.get('set-cookie')
    if (!set) return r
    jars.set(jar, set.split(';')[0]!)
    const out = new Headers(r.headers)
    out.delete('set-cookie')
    return new Response(r.body, { status: r.status, headers: out })
  },
} satisfies ExportedHandler<Env>
