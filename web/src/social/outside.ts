// What is looked at before anything out of a stranger's hands is kept (WEB-152): the characters of a text, and the size a picture
// says it has. Pure, no DOM; hostile.ts holds it.

/** Scripts whose letters a joiner, or its absence, shapes; elsewhere it only makes two equal names two. */
const SHAPED = /^(?![\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}])[\p{L}\p{M}]$/u
const PICTURE = /^[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f]$/u
/** Whether a character nobody sees does something between these two. */
function works(c: string, before: string, after: string): boolean {
  if (c === '\u200c') return SHAPED.test(before) && SHAPED.test(after)
  if (c === '\u200d') return (PICTURE.test(before) && PICTURE.test(after)) || (SHAPED.test(before) && SHAPED.test(after))
  // How a sign is drawn: an emoji in colour, a Chinese character in the form its bearer writes.
  if (/^[\ufe00-\ufe0f\u{e0100}-\u{e01ef}]$/u.test(c)) return /^[\p{Script=Han}\p{Extended_Pictographic}]$/u.test(before) || (/^[0-9#*]$/.test(before) && after === '\u20e3')
  return false
}
const lastOf = (s: string): string => { const c = s.slice(-2); return /^[\ud800-\udbff][\udc00-\udfff]$/.test(c) ? c : s.slice(-1) }

/** A text as it may be shown: without what cannot be seen, what turns the text around it, what breaks a line, half a character, or
 *  more marks on one letter than any script puts there. Nothing at all where nothing would be seen. */
export function plainText(s: string): string {
  const t = s.replace(/[\t\n\r\p{Zl}\p{Zp}]+/gu, ' ').replace(/[\p{Cc}\p{Cs}]/gu, '')
    .replace(/\u{1f3f4}[\u{e0020}-\u{e007e}]{2,6}\u{e007f}|\p{Default_Ignorable_Code_Point}/gu, (c, at: number, all: string) =>
      (c.startsWith('\u{1f3f4}') || works(c, lastOf(all.slice(Math.max(0, at - 2), at)), String.fromCodePoint(all.codePointAt(at + c.length) ?? 0)) ? c : ''))
    .replace(/(\p{M}{4})\p{M}+/gu, '$1').trim()
  return /[^\p{Z}\p{C}\p{M}\p{Default_Ignorable_Code_Point}\u2800]/u.test(t) ? t : ''
}

/** Width and height as a JPEG's frame header says them, before anything makes room for its points; null: it does not say. */
export function jpegSize(b: Uint8Array): [number, number] | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  for (let i = 2; i + 9 <= b.length;) {
    const kind = b[i + 1]!, size = b[i + 2]! * 256 + b[i + 3]!
    if (b[i] !== 0xff || kind === 0xd9 || kind === 0xda) return null
    if (kind === 0xff) { i++; continue }
    if (kind >= 0xc0 && kind <= 0xcf && kind !== 0xc4 && kind !== 0xc8 && kind !== 0xcc) return [b[i + 7]! * 256 + b[i + 8]!, b[i + 5]! * 256 + b[i + 6]!]
    if (size < 2) return null
    i += 2 + size
  }
  return null
}
