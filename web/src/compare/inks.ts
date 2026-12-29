/** What the colours of lost and won are called: with colour-blind-safe cues they are others, and "red" was said of orange (SRV-105). */
export const inks = (): [lost: string, won: string] => (document.documentElement.dataset.cues === 'cb' ? ['Orange', 'Blue'] : ['Red', 'Green'])
