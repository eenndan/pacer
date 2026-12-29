/** What it takes to have a lap of one's own (Film.tsx), asked for by whoever shows the way to it. */
export const ownLap = (): void => void import('./Film').then((m) => m.openFilm()).catch(console.error)
