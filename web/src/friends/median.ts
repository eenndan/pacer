/** The lap in the middle by time, a real one: of an even number the quicker of the two. None of fewer than three. */
export const median = <T extends { timeS: number }>(laps: readonly T[]): T | null => (laps.length < 3 ? null : [...laps].sort((a, b) => a.timeS - b.timeS)[Math.floor((laps.length - 1) / 2)]!)
