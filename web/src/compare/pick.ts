// The way to the sheets that pick a lap (Picker.tsx): behind a press, so they come after the page's first picture (WEB-348).
import { soon } from '../kit/soon'
import { toast } from '../kit/toast'
import type { Slot, Studio } from './store'

const picker = soon(() => import('./Picker')), run = (f: (m: typeof import('./Picker')) => void): void => void picker().then(f).catch((e) => { console.error(e); toast("This didn't load. Check the connection and try again.", { bad: true }) })
/** For the button that opens one. */
export const near = picker.near
/** `at`: the place in the tray whose lap is replaced; else one is added. */
export const openPicker = (st: Studio, at?: number): void => run((m) => m.openPicker(st, at))
export const openTwo = (onPair: (a: Slot, b: Slot) => void): void => run((m) => m.openTwo(onPair))
export const openOne = (onOne: (x: Slot) => void): void => run((m) => m.openOne(onOne))
export const openVideo = (slot: Slot, files: readonly File[], inOrder = false): void => run((m) => m.openVideo(slot, files, inOrder))
/** `onFile`: once one is chosen. */
export const askFilm = (slot: Slot, onFile?: () => void): void => run((m) => m.askFilm(slot, onFile))
