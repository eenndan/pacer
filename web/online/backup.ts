// Stands in for src/social/backup.ts and BackupSheets.tsx in the online build: what is shared is on the server, and Settings hands all of it out. The file
// of the app that keeps everything in one browser is opened there.
import { toast } from '../src/kit/toast'

export const lastBackup = (): number => 0
const not = (): void => { toast('This is a backup of the app that keeps everything in one browser: open it there', { bad: true }) }
export const openBackup = not, openRestore = not, restoreFrom = not
