/** What it takes to have a lap of one's own (Film.tsx), asked for by whoever shows the way to it. `still`: whether it is wanted yet, once it has come. */
export const ownLap = (still?: unknown): void => void import('./Film').then((m) => { if (typeof still !== 'function' || still()) m.openFilm() }).catch(console.error)
