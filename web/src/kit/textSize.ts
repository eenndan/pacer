/** How much larger than usual (16 px) the person asked their browser's text to be, for a canvas on the screen: what is written on it, and the room kept
 *  for that. No less than 1, and no more than 1.6: a plot in a phone's width keeps room for its lines. What is saved as a picture or a film is the
 *  same for everybody and never asks (WEB-278). The style sheets follow by themselves (scripts/text-plugin.mjs). */
export const TEXT = typeof getComputedStyle === 'undefined' ? 1 : Math.min(1.6, Math.max(1, parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1))
