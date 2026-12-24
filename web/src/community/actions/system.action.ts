import type { Action } from '../actions'
import { lapsOf, mayPicture } from './saves'

const takes = (): boolean => { try { return !!navigator.canShare?.({ files: [new File([], 'lap.png', { type: 'image/png' })] }) } catch { return false } }
/** The operating system's own sheet, with the lap as a picture: a link says nothing where nothing is hosted. */
export default { id: 'system', label: 'Share to another app', icon: 'share-network', order: 80, when: (w, laps) => (w.kind === 'lap' || w.kind === 'compare') && mayPicture(laps) && takes(),
  run: async (w) => { const [laps, m, d] = await Promise.all([lapsOf(w), import('../../cards/Picture'), import('../../cards/dialog')]); await d.send('pacer-lap.png', 'image/png', () => m.storyOf(...laps)) } } satisfies Action
