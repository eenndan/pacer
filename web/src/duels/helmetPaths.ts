// The helmet a driver wears in a duel (WEB-221), our own drawing: the same paths on the page (Helmet.tsx) and on a picture (picture.ts). It looks right.
export const HELMET_W = 124, HELMET_H = 108
export const SHELL = 'M12 62C8 30 32 7 63 7c28 0 46 18 49 41l-51 2c-6 0-9 4-8 10l2 10c1 5 5 7 10 7h48l-4 15c-2 6-6 9-12 9H41C24 101 14 86 12 62Z'
export const VISOR = 'M61 50l51-2c2 9 3 19 1 29H65c-5 0-9-2-10-7l-2-10c-1-6 2-10 8-10Z'
export const SHINE = 'M68 55l37-1.500c.8 4 1 8 .9 11L70 64c-3 0-5-9-2-9Z'
export const VENTS = 'M82 86h22M80 92h22'
/** Each a stripe over the shell. */
export const STRIPES = [
  'M20 34C34 16 54 10 78 11L70 20C52 20 38 28 26 44Z',
  'M12 62C11 50 13 42 17 35L50 58L52 68L13 72Z',
  'M40 12C50 8 60 7 70 7L62 50L52 56Z M28 100L56 77H70L52 101H41Z',
  'M12 66L54 70C56 75 60 77 65 77H113L111 84H48C34 84 22 80 13 73Z',
] as const
export const stripeOf = (seed: number): string => STRIPES[Math.abs(Math.trunc(seed / 7)) % STRIPES.length]!
