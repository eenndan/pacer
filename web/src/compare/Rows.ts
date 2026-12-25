// What the charts' rows are called (WEB-253); the sheet that puts them in order is RowsSheet.tsx.
import { soon } from '../kit/soon'
import { ALL, type Studio } from './store'
import type { Axis, Channel } from './types'

export const LABEL: Record<Channel, string> = { delta: 'Gap', speed: 'Speed', diff: 'Speed difference', across: 'Across g', along: 'Along g', pedals: 'Brake and coast' }
/** On a chip: the beginning of its name. */
export const SHORT: Partial<Record<Channel, string>> = { diff: 'Speed diff', pedals: 'Brake' }
export const AXES: readonly { value: Axis; label: string }[] = [{ value: 'm', label: 'Distance' }, { value: 's', label: 'Time' }]
export const rowsFor = (slots: number): readonly Channel[] => ALL.filter((ch) => slots > 1 || (ch !== 'delta' && ch !== 'diff'))

const sheet = soon(() => import('./RowsSheet'))
export const nearRows = sheet.near
export const openRows = (st: Studio): void => void sheet().then((m) => m.openRows(st), console.error)
