// Pacer itself kept in this browser, so that it opens without a line: the service worker (WEB-21). later.ts begins it where the line carries it, Settings says how it stands and begins it when asked to (SRV-99).

/** Production only (the dev server's modules aren't the precached files), and only where a service worker may run: https, or a loopback host. */
const may = import.meta.env.PROD && 'serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname))
export async function keepApp(): Promise<void> { if (may) await navigator.serviceWorker.register('./sw.js') }
/** Null: it cannot be kept here. */
export async function appKept(): Promise<'yes' | 'coming' | 'no' | null> {
  if (!may) return null
  const r = await navigator.serviceWorker.getRegistration().catch(() => undefined)
  return r?.active ? 'yes' : r?.installing || r?.waiting ? 'coming' : 'no'
}
