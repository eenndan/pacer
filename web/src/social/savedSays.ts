// What is said once a lap was saved, or no longer is: the same wherever that is pressed (SRV-101). The way into a collection was under Send alone, and it was looked for here.
import { toast } from '../kit/toast'

export const savedSays = (postId: string, on: boolean): void => void toast(on ? 'Saved' : 'Removed from Saved', on ? { action: { label: 'Add to collection', run: () => void import('./Collect').then((m) => m.openCollect(postId)) } } : {})
