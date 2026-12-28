// How a day and an hour are written (SRV-105). The app speaks English and is read in it by whoever has a machine in another language: "0.329 s quicker than the one shared ٣ ديسمبر" is no sentence in either, and "19.12." is
// a figure like those beside it. So: an English machine as it is (Dec 19 in the States, 19 Dec elsewhere), any other as in British English, with its own clock of 12 or 24 hours.
const own = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions()
/** For every Intl.DateTimeFormat and toLocale…String of a date, in place of `undefined` (lang_check.ts). */
export const LANG = /^en\b/.test(own.locale) ? undefined : `en-GB-u-hc-${own.hourCycle ?? 'h23'}`

/** What was typed as a number: a phone in Arabic, Persian or Hindi writes ٤٥٫٣ and a Japanese one ４５．３, and "is no time" was all they got. */
export const digits = (typed: string): string => typed.normalize('NFKC').replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) & 15)).replace(/[\u0966-\u096f]/g, (c) => String(c.charCodeAt(0) - 0x966)).replace(/\u066b/g, '.')
