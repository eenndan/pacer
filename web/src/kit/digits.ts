// Apart from lang.ts, which the first page brings: this comes with the fields it is for (SRV-105).
/** What was typed as a number: a phone in Arabic, Persian or Hindi writes ٤٥٫٣ and a Japanese one ４５．３, and "is no time" was all they got. */
export const digits = (typed: string): string => typed.normalize('NFKC').replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) & 15)).replace(/[\u0966-\u096f]/g, (c) => String(c.charCodeAt(0) - 0x966)).replace(/\u066b/g, '.')
