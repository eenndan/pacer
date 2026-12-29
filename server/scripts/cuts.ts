// The real server, cut off at a step of its own (scripts/cuts.mjs), for trying what is left then: `x-cut: <n>` counts what a question writes, and `x-how` says what happens there.
//   dead    after the n-th write nothing more of it runs, no `catch` and no `finally` either: the tab was closed, and the question was dropped with it (Workers do that)
//   fails   the n-th write was made, and the database or the store says that it was not
//   same    just before the n-th write the very same question comes once more and is answered whole
//   cron    just before it the clean-up runs
// Never part of what is let out: wrangler.jsonc begins with src/index.ts.
import app, { Live } from '../src/index'
import { clean } from '../src/cron'
import type { Env } from '../src/ctx'

export { Live }
const WRITES = /^\s*(INSERT|UPDATE|DELETE|WITH)\b/i
/** That it was asked at all, which every twentieth question writes (src/limit.ts `admit`): no step of what it does, and not the same twice. */
const ASKED = /^\s*INSERT INTO limits \(key, n, ends_at\) SELECT \?, \?, \? WHERE NOT/
type Hook = (n: number, when: 'before' | 'after', text: string) => Promise<void>
function counted(env: Env, hook: Hook): Env {
  let n = 0
  const step = async <T>(f: () => Promise<T>, text = ''): Promise<T> => { const at = ++n; await hook(at, 'before', text); const v = await f(); await hook(at, 'after', text); return v }
  const real = new WeakMap<object, { s: D1PreparedStatement; text: string }>()
  const wrap = (s: D1PreparedStatement, text: string): D1PreparedStatement => {
    const go = <T>(f: () => Promise<T>): Promise<T> => (WRITES.test(text) && !ASKED.test(text) ? step(f, text) : f()), w = { bind: (...a: unknown[]) => wrap(s.bind(...a), text), all: () => go(() => s.all()), run: () => go(() => s.run()) } as unknown as D1PreparedStatement
    real.set(w, { s, text })
    return w
  }
  const DB = { prepare: (text: string) => wrap(env.DB.prepare(text), text), batch: (all: D1PreparedStatement[]) => step(() => env.DB.batch(all.map((x) => real.get(x)!.s)), all.map((x) => real.get(x)!.text).join('\n')) } as unknown as D1Database
  const MEDIA = { get: (...a: Parameters<R2Bucket['get']>) => env.MEDIA.get(...a), put: (...a: Parameters<R2Bucket['put']>) => step(() => env.MEDIA.put(...a)), delete: (k: string | string[]) => step(() => env.MEDIA.delete(k)) } as unknown as R2Bucket
  return { ...env, DB, MEDIA }
}
const never = (): Response => new Response('{"error":{"code":"cut","message":"Nobody hears this."}}', { status: 599 })

/** The end of the five minutes: bringing a message back was asked in time, and the clean-up, which began just after, has it on its list already. */
async function atTheEnd(req: Request, env: Env, exec: ExecutionContext): Promise<Response> {
  let listed!: () => void, back!: () => void
  const onList = new Promise<void>((r) => (listed = r)), isBack = new Promise<void>((r) => (back = r)), wait = Number(req.headers.get('x-wait'))
  // The message's own row, held until the clean-up has made its list of what is over.
  const slow = counted(env, async (_, when, text) => {
    if (when !== 'before' || !/UPDATE messages/.test(text)) return
    await new Promise((r) => setTimeout(r, wait))
    void clean(sweeper, exec).then(listed, listed)
    await onList
  })
  const sweeper = counted(env, async (_, when, text) => { if (when === 'before' && /UPDATE messages/.test(text)) { listed(); await isBack } })
  const answer = await app.fetch(req as never, slow, exec)
  back()
  await new Promise((r) => setTimeout(r, 1500))
  return answer
}

export default {
  async fetch(req, env, exec): Promise<Response> {
    const at = req.headers.get('x-cut'), how = req.headers.get('x-how')
    if (at === null) return app.fetch(req, env, exec)
    if (how === 'end') return atTheEnd(req as unknown as Request, env, exec)
    const n = Number(at), body = how === 'same' ? await req.clone().arrayBuffer() : null
    let steps = 0, die!: () => void, over = false
    const dead = new Promise<Response>((r) => { die = () => { over = true; r(never()) } }), stop = new Promise<never>(() => {})
    const it = counted(env, async (k, when) => {
      if (over) return stop
      steps = Math.max(steps, k)
      if (k !== n) return
      if (when === 'after' && how === 'dead') { die(); return stop }
      if (when === 'after' && how === 'fails') throw new Error('D1_ERROR: the line to it broke')
      if (when === 'before' && how === 'same') await app.fetch(new Request(req.url, { method: req.method, headers: req.headers, body }) as never, env, exec)
      if (when === 'before' && how === 'cron') await clean(env, exec)
    })
    const later = { waitUntil: (p: Promise<unknown>) => exec.waitUntil(Promise.race([p, dead])), passThroughOnException: () => {} } as unknown as ExecutionContext
    const r = await Promise.race([app.fetch(req, it, later), dead]), out = new Response(r.body, r)
    out.headers.set('x-steps', String(steps))
    return out
  },
  scheduled: (e, env, exec) => app.scheduled!(e, env, exec),
} satisfies ExportedHandler<Env>
