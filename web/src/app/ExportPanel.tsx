// The export slot, connected (WEB-18b): the ExportButton on the store's session and files. A
// lazy chunk of its own (lazySlots.tsx); mediabunny stays further out, in the export worker.

import { ExportButton } from '../export/ExportButton'
import { useStore } from './store'

export default function ExportPanel(props: { autoStart?: boolean }) {
  const session = useStore((s) => s.session)
  const files = useStore((s) => s.files)
  const others = useStore((s) => s.otherRecordings)
  // The drop's other recordings (WEB-7 opened the newest): a quiet line under the button.
  const more = others?.length ? (
    <div class="export-line" title={others.join('\n')}>
      {others.length} other recording{others.length === 1 ? '' : 's'} not opened
    </div>
  ) : null
  return session ? <ExportButton session={session} files={files} autoStart={props.autoStart} more={more} /> : null
}
