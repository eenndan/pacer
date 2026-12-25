// Stands in for src/social/localApi.ts in the online build: the store of one browser and its sample are not in it. A few modules use small things of that file.
export const ME = 'me', TRACK_NAME_MAX = 60
export const invented = (): boolean => false
export const has = (a: ReadonlyMap<string, ReadonlySet<string>>, who: string, what: string): boolean => !!a.get(who)?.has(what)
/** Lets the page have its turn. */
export const breath = (): Promise<void> => new Promise<void>((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok() }; c.port2.postMessage(0) })
