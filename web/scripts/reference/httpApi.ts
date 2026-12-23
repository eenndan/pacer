// `SocialApi` over HTTP, answered by server.ts (WEB-146): for developers alone. api.ts puts it into the app that
// `npm run reference` builds, the contract suite into its page; nothing under src/ names it, so no other build has it.
//
// It speaks to its page's own origin and to no other: there is no address in it to set.

import { SocialError, type LapPost, type SocialApi, type SocialErrorCode } from '../../src/social/contracts'
import { tellGone, type Where } from '../../src/social/gone'
import { PATH, pack, placed, unpack, type Gone } from './wire'

interface Answer { value?: unknown; error?: { code: SocialErrorCode | 'no-session'; message: string }; gone?: Gone }

/** The address `path` of the server; null: it did not answer, or not as itself. */
async function ask(path: string, body: string | FormData, headers: Record<string, string> = {}): Promise<Answer | null> {
  try {
    const r = await fetch(PATH + path, { method: 'POST', body, headers: typeof body === 'string' ? { ...headers, 'Content-Type': 'application/json' } : headers })
    return (await unpack(r)) as Answer
  } catch {
    return null
  }
}

/** Who this browser is to the server is a cookie the page cannot read. It has to be there before two calls at once are made, or each
 *  would be somebody new: one request, before all others, once a page. */
let known: Promise<unknown> | null = null
const hello = (): Promise<unknown> => (known ??= ask('hello', '{}').then((a) => { if (!a) known = null }))

const tell = ({ all, feed, following }: Gone, here: boolean): void => {
  const a = new Set(all), f = new Set(feed), w = new Set(following)
  tellGone((p: LapPost, from?: Where) => a.has(p.id) || (!!from && f.has(p.id)) || (from === 'following' && w.has(p.id)), here)
}

export interface Options {
  /** Reads as another of its people (the suite's `Target.as`): only a server started with --test hears it. */
  as?: string
  /** Waited for before each call: what the suite asked of the server meanwhile. */
  before?: () => Promise<unknown>
  /** The id of the page, once it listens for what goes (`listen`). */
  page?: string
}

export function httpApi({ as, before, page }: Options = {}): SocialApi {
  const call = async (name: string, args: unknown[]): Promise<unknown> => {
    const body = pack(placed(args))   // as it is now: what the caller changes afterwards is not sent
    await before?.()
    for (let again = false; ; again = true) {
      await hello()
      const a = await ask(name, body, { ...(as ? { 'X-Pacer-As': as } : {}), ...(page ? { 'X-Pacer-Page': page } : {}) })
      if (a?.error?.code === 'no-session' && !again) { known = null; continue }   // another server, or it was started anew
      if (!a || a.error?.code === 'no-session') throw new SocialError('unavailable', "The server doesn't answer. Try again in a moment.")
      if (a.gone) tell(a.gone, true)
      if (a.error) throw new SocialError(a.error.code as SocialErrorCode, a.error.message)
      // Another name, or nobody signed in: what is kept of any page may read otherwise now.
      if (/^(signIn|signOut|updateMe)$/.test(name)) tellGone(() => true, true)
      return a.value
    }
  }
  return new Proxy({} as SocialApi, { get: (_, name) => (typeof name === 'string' && name !== 'then' ? (...args: unknown[]) => call(name, args) : undefined) })
}

/** The app's: it also hears what other people's changes take from this reader, while the page is open. */
export function liveApi(): SocialApi {
  const page = crypto.randomUUID()
  void hello().then(() => {
    const s = new EventSource(`${PATH}events?page=${page}`)
    let was = false
    s.onopen = () => { if (was) tellGone(() => true, false); was = true }   // what went while it was cut off, nobody said
    s.onmessage = (e: MessageEvent<string>) => tell(JSON.parse(e.data) as Gone, false)
  })
  return httpApi({ page })
}

