// WEB-172: the user's saved tracks (store/tracks.ts), read by the scan worker while the recording's telemetry is. Nothing here may hold a scan up or
// make a database: without a version the one there is is opened, one that would be made anew is not, and an answer that does not come in time (another
// tab's older build holds the store) is no tracks.

import type { TrackSeed } from '../analysis/track'

const WAIT_MS = 1500
export const savedTracks = (): Promise<TrackSeed[]> => Promise.race([
  new Promise<TrackSeed[]>((ok) => {
    const none = () => ok([])
    try {
      const r = indexedDB.open('pacer')
      r.onupgradeneeded = () => r.transaction!.abort()
      r.onerror = none
      r.onsuccess = () => {
        const db = r.result
        db.onversionchange = () => db.close()
        try {
          const all = db.transaction('social').objectStore('social').getAll(IDBKeyRange.bound('circuit:', 'circuit:\uffff'))
          all.onsuccess = () => { ok((all.result as { circuit: TrackSeed }[]).map((c) => c.circuit)); db.close() }
          all.onerror = () => { none(); db.close() }
        } catch { none(); db.close() }   // a store of long ago, without it
      }
    } catch { none() }
  }),
  new Promise<TrackSeed[]>((ok) => setTimeout(ok, WAIT_MS, [])),
])
