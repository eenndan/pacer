// The acknowledgement screen (journey step 2): names, total size, a status line and a bar.
// Its DOM is in index.html so it costs no script; later packages call setProgress / setStatus
// while the scan runs, until the session view replaces #app's contents.

const $ = (id: string) => document.getElementById(id) as HTMLElement

export function formatBytes(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`
  if (n >= 1e6) return `${(n / 1e6).toFixed(0)} MB`
  return `${Math.max(1, Math.round(n / 1e3))} KB`
}

export function showAck(names: string[], bytes: number): void {
  $('ack-names').textContent =
    names.length <= 4 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`
  $('ack-size').textContent = `${names.length} file${names.length === 1 ? '' : 's'} · ${formatBytes(bytes)}`
  setStatus('reading GPS…')
  document.body.className = 'acked'   // Home's band and laps (WEB-102) go with the classes this replaces
}

export function hideAck(): void {
  document.body.classList.remove('acked')
}

export function setStatus(line: string): void {
  const el = document.getElementById('ack-status')
  if (el) el.textContent = line
}

/** A determinate bar from the first progress message on; indeterminate before it. */
export function setProgress(done: number, total: number): void {
  const bar = document.getElementById('ack-bar')
  const fill = bar?.firstElementChild as HTMLElement | null
  if (!bar || !fill || total <= 0) return
  bar.classList.add('determinate')
  fill.style.width = `${Math.min(100, (100 * done) / total).toFixed(1)}%`
}
