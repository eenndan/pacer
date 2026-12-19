// The export slot, connected (WEB-18b): the ExportButton on the store's session and files. A
// lazy chunk of its own (lazySlots.tsx); mediabunny stays further out, in the export worker.

import { ExportButton } from '../export/ExportButton'
import type { ExportMode } from '../export/index'
import { useStore } from './store'

export default function ExportPanel(props: { autoStart?: ExportMode }) {
  const session = useStore((s) => s.session)
  const files = useStore((s) => s.files)
  return session ? <ExportButton session={session} files={files} autoStart={props.autoStart} /> : null
}
