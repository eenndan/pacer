// A worker is a file of its own, and that may not come (SRV-94): the corners of a lap were left out for good on a phone where the line went just then, though it was back ten seconds later.
export class NotStarted extends Error {}
/** `go` begins it and asks; NotStarted where the file did not come. Asked for again a little later, like a chunk (chunk-plugin.mjs), and in the online app until the line is back (online/offline.ts). What it answers, an
 *  error of its own too, is the answer. */
export async function started<T>(go: () => Promise<T>): Promise<T> {
  const tried = (): Promise<() => T> => go().then((v) => () => v, (e: unknown) => { if (e instanceof NotStarted) throw e; return () => { throw e } })
  const online = (globalThis as { pacerFile?: (go: () => Promise<() => T>) => Promise<() => T> }).pacerFile
  return (await tried().catch(() => new Promise((ok) => setTimeout(ok, 500)).then(tried)).catch((e: unknown) => (online ? online(tried) : Promise.reject(e))))()
}
