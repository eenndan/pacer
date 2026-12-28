// One answer after everything that is sent (SRV-101): to whom, by name, and where it is now. It was said in nine ways: "Asked", "2 drivers", "Sent" and nothing to press, and people went looking whether it had gone.
import { and } from '../friends/names'
import { toast } from '../kit/toast'

/** `Leo Banks and Ana Kovac`; of more than three their number. */
export const whom = (names: readonly string[], what = 'drivers'): string => (names.length > 3 ? `${names.length} ${what}` : and(names))
/** `href`: where it stands. `but`: what whoever sent it has to know besides, as that they cannot open it. */
export function went(names: readonly string[], href?: string, o: { but?: string | null; what?: string; go?: () => void } = {}): void {
  toast(`Sent to ${whom(names, o.what)}${o.but ? `. ${o.but}` : ''}`, href ? { action: { label: 'See it', run: () => { o.go?.(); location.hash = href } } } : o.but ? { ms: 8000 } : {})
}
