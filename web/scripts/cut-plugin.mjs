// A name that is cut keeps its beginning (SRV-105). In a line that runs from the left an Arabic or Hebrew one lost its first word to the "…" and kept the last. Where a stylesheet cuts (`text-overflow: ellipsis`), what
// stands there runs the way its first letter does, and stays at the side it was at. Of words in Latin letters nothing changes. The sources say `text-overflow: ellipsis` as they always did; src/kit/lang_check.ts holds it.
const CUT = /text-overflow:\s*ellipsis\s*(;|(?=\}))/g, KEEPS = 'text-overflow: ellipsis; unicode-bidi: plaintext;', SIDE = ' text-align: -webkit-match-parent; text-align: match-parent;'
/** By rule: one that says itself where its words stand is let be in that. */
export const cutCss = (css) => css.replace(/\{[^{}]*text-overflow:\s*ellipsis[^{}]*\}/g, (rule) => rule.replace(CUT, KEEPS + (/text-align\s*:/.test(rule) ? '' : SIDE)))
export const cutPlugin = () => ({ name: 'pacer-cut', enforce: 'pre', transform: (code, id) => (/\.css($|\?)/.test(id) && !id.includes('/node_modules/') && code.includes('ellipsis') ? { code: cutCss(code), map: null } : undefined) })
