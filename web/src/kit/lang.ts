// How a day and an hour are written (SRV-105). The app speaks English and is read in it by whoever has a machine in another language: "0.329 s quicker than the one shared ٣ ديسمبر" is no sentence in either, and "19.12." is
// a figure like those beside it. So: an English machine as it is (Dec 19 in the States, 19 Dec elsewhere), any other as in British English, with its own clock of 12 or 24 hours.
const own = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions()
/** For every Intl.DateTimeFormat and toLocale…String of a date, in place of `undefined` (lang_check.ts). */
export const LANG = /^en\b/.test(own.locale) ? undefined : `en-GB-u-hc-${own.hourCycle ?? 'h23'}`
