// Whose notes lie open in this browser (SRV-18). The pages keep small things under `pacer.…` in localStorage and know of no accounts: settings, how two pictures were
// laid on each other, places marked on films. Those of the person who reads lie there under their own names, and everybody else's are put away under
// the person's id. (Drafts lie in the tab, and Compare's recent ones go by the person's id: seen.ts, instead.mjs.) Plain script: it also stands at the very top
// of the page (instead.mjs), before anything reads one of them.
export function swap(to) {
  const s = localStorage, OPEN = 'pacer.online.open', OF = 'pacer.online.of:', was = s.getItem(OPEN) || ''
  if (was === to) return false
  const own = {}
  for (const k of Object.keys(s)) if (/^pacer\.(?!online\.|passkey$|compare\.recent)/.test(k)) own[k] = s.getItem(k)
  // What was done while nobody was signed in goes with whoever signs in.
  if (was) {
    for (const k in own) s.removeItem(k)
    s.setItem(OF + was, JSON.stringify(own))
  }
  let had = {}
  try { had = JSON.parse(s.getItem(OF + to)) || {} } catch { /* not readable: none */ }
  s.removeItem(OF + to)
  for (const k in had) s.setItem(k, had[k])
  s.setItem(OPEN, to)
  return true
}
