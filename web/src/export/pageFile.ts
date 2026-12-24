// WEB-264: a picked file is held by the page, not by the worker that makes what goes into it. A file being written is locked, and the
// browser lets go of a worker's only once the worker has really stopped: one inside a long codec or canvas call held on for seconds
// after it was told to, the empty file of a cancelled export could not be taken away, and stayed. The page can let go at any moment.
// The worker sends its bytes through a port and waits for each answer, so no more than it has in hand is ever under way.

type Ask = { id: number } & ({ data: Uint8Array<ArrayBuffer>; position: number } | { name: string; png: Blob } | { end: boolean })
type Answer = { id: number; bad?: { name: string; message: string } }

/** The page's half: `port` goes to the worker; after `letGo` nothing is written or locked any more. */
export function hold(to: FileSystemFileHandle | FileSystemDirectoryHandle): { port: MessagePort; letGo(): Promise<void> } {
  const { port1, port2 } = new MessageChannel(), open = new Set<Promise<FileSystemWritableFileStream>>(), under = new Set<Promise<void>>()
  let over = false
  const opened = (h: FileSystemFileHandle) => {
    const w = h.createWritable()
    open.add(w)
    w.catch(() => {})   // said when the worker asks
    return w
  }
  const file = to.kind === 'file' ? opened(to) : null
  const act = async (m: Ask): Promise<void> => {
    if ('png' in m) {
      const h = await (to as FileSystemDirectoryHandle).getFileHandle(m.name, { create: true })
      if (over) return
      const p = opened(h), w = await p
      await w.write(m.png)
      await w.close()
      open.delete(p)
    } else if ('data' in m) await (await file!).write({ type: 'write', position: m.position, data: m.data })
    else if (m.end) await (await file!).close()
    else await file!
  }
  port1.onmessage = ({ data: m }: MessageEvent<Ask>) => {
    if (over) return
    const say = (bad?: Answer['bad']) => port1.postMessage({ id: m.id, bad } satisfies Answer)
    const job: Promise<void> = act(m).then(() => say(), (e: Error) => say({ name: e.name, message: e.message })).finally(() => under.delete(job))
    under.add(job)
  }
  return {
    port: port2,
    async letGo() {
      over = true
      port1.close()
      // One still being opened is waited for: it would be locked a moment later. One that is closed, or failed, has nothing to abort.
      await Promise.all([...open].map((p) => p.then((w) => w.abort()).catch(() => {})))
      await Promise.all(under)
    },
  }
}

/** The worker's half: each promise is answered once the page has done it. */
export function through(port: MessagePort) {
  const waits = new Map<number, [() => void, (e: Error) => void]>()
  let n = 0
  port.onmessage = ({ data: { id, bad } }: MessageEvent<Answer>) => {
    const [ok, no] = waits.get(id)!
    waits.delete(id)
    if (bad) no(new DOMException(bad.message, bad.name))
    else ok()
  }
  const ask = (m: Omit<Extract<Ask, { png: Blob }>, 'id'> | { data: Uint8Array<ArrayBuffer>; position: number } | { end: boolean }, move: Transferable[] = []) =>
    new Promise<void>((ok, no) => { waits.set(++n, [ok, no]); port.postMessage({ id: n, ...m }, move) })
  return {
    write(b: Uint8Array<ArrayBuffer>, position: number): Promise<void> {
      const data = b.slice()   // the muxer may go on using its own
      return ask({ data, position }, [data.buffer])
    },
    png: (name: string, png: Blob): Promise<void> => ask({ name, png }),
    /** Whether it could be opened at all: the reason, where not. */
    open: (): Promise<void> => ask({ end: false }),
    close: (): Promise<void> => ask({ end: true }),
  }
}
