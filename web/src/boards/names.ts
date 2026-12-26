// The tracks by name, for a choice of one (SRV-75): their outlines are most of what a track is, and nobody sees them there. Online the server leaves them out (web/online/boardNames.ts).
import { api } from '../social/api'
import type { Track } from '../social/contracts'

export type Named = Omit<Track, 'outline'>
export const trackNames = (): Promise<Named[]> => api.tracks()
