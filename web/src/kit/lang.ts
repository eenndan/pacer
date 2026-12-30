// How a day and an hour are written (SRV-105). The app speaks English and is read in it by whoever has a machine in another language: "0.329 s quicker than the one shared ٣ ديسمبر" is no sentence in either, and "19.12." is
// a figure like those beside it. So: an English machine as it is (Dec 19 in the States, 19 Dec elsewhere), any other as in British English, with its own clock of 12 or 24 hours.
// Neither is asked for as the page opens (SRV-100): the first date a browser writes, or how it writes one, takes a slow phone a sixth of a second. Which language it is, plurals know as well, for a fiftieth of that; and which clock, only
// a machine in another language is asked for, with its first date.
const clock = (): string => new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle ?? 'h23'
let other: string | undefined
/** For every Intl.DateTimeFormat and toLocale…String of a date, in place of `undefined` (lang_check.ts). */
export const LANG: readonly string[] | undefined = /^en\b/.test(new Intl.PluralRules().resolvedOptions().locale) ? undefined : Object.defineProperty([''], 0, { get: () => (other ??= `en-GB-u-hc-${clock()}`) })
/** A way to write dates that is made with the first of them, for a file that knows beforehand how it will. `lang`: other than the reader's own. */
export function dates(o: Intl.DateTimeFormatOptions, lang: Intl.LocalesArgument = LANG): Pick<Intl.DateTimeFormat, 'format'> {
  let made: Intl.DateTimeFormat | undefined
  return { format: (at) => (made ??= new Intl.DateTimeFormat(lang, o)).format(at) }
}
