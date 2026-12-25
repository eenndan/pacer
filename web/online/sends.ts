// The videos on their way up, as the pages see them; send.ts does the work. Small: the cards ask it at every drawing.
export interface Sending { fraction: number | null; words: string }
export const on = new Map<string, Sending>()
export const sending = (id: string): Sending | undefined => on.get(id)
/** For a card: "Sending video 43%". */
export const sayOf = (id: string): string | undefined => { const s = on.get(id); return s && (s.fraction === null ? s.words : `${s.words.replace(/…$/, '')} ${Math.round(s.fraction * 100)}%`) }
