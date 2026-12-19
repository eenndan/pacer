// The export slot, connected (WEB-18b): the ExportButton on the store's session and files. A
// lazy chunk of its own (lazySlots.tsx); mediabunny stays further out, in the export worker.

import { ExportButton } from '../export/ExportButton'
import type { ExportMode } from '../export/index'
import { useStore } from './store'

export default function ExportPanel(props: { autoStart?: ExportMode }) {
  const session = useStore((s) => s.session)
  const files = useStore((s) => s.files)
  const others = useStore((s) => s.otherRecordings)
  // The drop's other recordings (WEB-7 opened the newest): secondary, so behind "More".
  const more = others?.length ? (
    <p class="note" title={others.join('\n')}>
      {others.length} other recording{others.length === 1 ? '' : 's'} in this drop, not opened — drop{' '}
      {others.length === 1 ? 'it' : 'one'} alone to see it.
    </p>
  ) : null
  return session ? <ExportButton session={session} files={files} autoStart={props.autoStart} more={more} /> : null
}
