// 3 Corner kings (community.md §4.3). Nothing is kept: all of it is worked out from the laps.
import type { CornerBoard, CornerEntry, CornerFilters } from '../types'

export const cornerBoards = (_trackId: string, _f: CornerFilters): Promise<CornerBoard[]> => Promise.resolve([])
/** The corners a driver holds, at every track in the class they drive there. */
export const cornersHeld = (_handle: string): Promise<{ trackId: string; trackName: string; corner: number; entry: CornerEntry }[]> => Promise.resolve([])
