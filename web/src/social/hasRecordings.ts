// Apart from First.tsx, which Home does not need (WEB-299).
import { COUNT_KEY } from '../store/sessions'

/** Whether this browser keeps a recording: without one there is no lap to share. */
export const hasRecordings = (): boolean => { try { return Number(localStorage.getItem(COUNT_KEY) ?? 0) > 0 } catch { return false } }
