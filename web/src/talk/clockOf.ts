/** `1:07` of milliseconds. Apart from clock.ts: Home's cards say how long a talk is and read none (WEB-299). */
export const clockOf = (ms: number): string => { const s = Math.floor(Math.max(0, ms) / 1000 + 1e-6); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
