/** "43.512", "1:03.250": as it was read aloud, with all three places. */
export const timeText = (ms: number): string => { const m = Math.floor(ms / 6e4), s = ((ms % 6e4) / 1000).toFixed(3); return m ? `${m}:${s.padStart(6, '0')}` : s }
