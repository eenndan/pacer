// SRV-103: a phone that locks, or shows another app, while a recording is opened. Its browser may stop giving the file for a while, end the worker that reads it without a word, or
// throw the page away: the page said the file was broken, waited for good, or came back empty. So the screen is kept on for as long as it reads, what was cut off is read once more
// when somebody looks again, and a page that comes back says what it was at.
const KEY = 'pacer.opening'
/** With somebody looking and nothing heard of the worker for so long, it is gone. */
const SILENT_MS = 8000
/** The same once all is read, and it is worked out with nothing to tell of, and the second time over: an hour on a slow phone takes its time. */
const WORKS_MS = 60_000

export interface Watch { /** Something was heard; `all`: that the last of it is read. */ heard(all?: boolean): void; /** It went wrong: true where that is read once more, and the page need not be told. */ failed(): boolean; /** Whether it was away at all. */ away(): boolean; end(): void }

/** `again`: reads it once more. `lost`: nothing came of that either. */
export function watch(name: string, more: number, again: () => void, lost: () => void, seen: Watch | null): Watch {
  let away = seen?.away() ?? false, second = !!seen, over = false, timer = 0, works = false, lock: WakeLockSentinel | null = null
  const hold = (): void => void navigator.wakeLock?.request('screen').then((l) => { if (over) void l.release(); else lock = l }).catch(() => {})
  const forget = (): void => { try { sessionStorage.removeItem(KEY) } catch { /* nothing was put there */ } }
  const wait = (): void => {
    clearTimeout(timer)
    // Only after it was away: a long recording on a slow phone may well be silent for as long.
    if (away && !over && !document.hidden) timer = window.setTimeout(() => { if (document.hidden) return; end(); if (second) { forget(); lost() } else again() }, second || works ? WORKS_MS : SILENT_MS)
  }
  const turn = (): void => { if (document.hidden) away = true; else hold(); wait() }
  const end = (): void => { over = true; clearTimeout(timer); document.removeEventListener('visibilitychange', turn); void lock?.release().catch(() => {}) }
  try { sessionStorage.setItem(KEY, more ? `${name} and ${more} more` : name) } catch { /* nothing to say it by */ }
  document.addEventListener('visibilitychange', turn)
  hold()
  wait()
  return {
    heard: (all) => { works ||= !!all; wait() },
    away: () => away,
    failed: () => {
      if (!away || second || over) return false
      end()
      if (!document.hidden) again()
      else document.addEventListener('visibilitychange', again, { once: true })
      return true
    },
    end: () => { end(); forget() },
  }
}
