/** Whether a place on the lap, 0..1, is in a corner or in the bit of road before and after it that goes round with it. */
export const within = (c: { enter: number; exit: number } | null | undefined, f: number): boolean => !!c && f >= c.enter - 0.03 && f <= c.exit + 0.03
