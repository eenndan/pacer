// The words of the card for the next session (WEB-334): what the driver changed at a corner, and how far the other one is still. "+0.358" and "Level" under
// it read as level with the other driver.
/** `s`: the later lap less the earlier one. */
export const change = (s: number, even: boolean): string => (even ? 'no change' : `${Math.abs(s).toFixed(2)} s ${s < 0 ? 'quicker' : 'slower'}`)
/** `s`: the later lap less the other driver's, level under `level`. `was`: theirs was the quicker one before as well. */
export const toGo = (s: number, level: number, name: string, was: boolean): string =>
  Math.abs(s) < level ? `Level with ${name}` : s < 0 ? `${(-s).toFixed(2)} s ahead of ${name}` : `${was ? 'Still ' : ''}${s.toFixed(2)} s to ${name}`
