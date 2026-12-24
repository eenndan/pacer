import { SocialError } from '../social/contracts'
import { plainText } from '../social/outside'
/** What somebody typed, as it is kept: plain, cut to its length. Empty where it may not be: refused in `line`. */
export function words(text: string | undefined, most: number, line?: string): string {
  const t = plainText((text ?? '').trim().slice(0, most))
  if (!t && line) throw new SocialError('invalid', line)
  return t
}
export const no = (line: string): SocialError => new SocialError('invalid', line)
