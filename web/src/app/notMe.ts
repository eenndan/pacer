/** SRV-100: what was marked "Not me" of the recordings put in together, by the first file of each, and the name typed for them (PutIn.tsx). Until it is kept with them it is here alone: another of them may be opened
 *  meanwhile, which keeps it, or a lap posted. */
export const notMe = { files: new Set<Blob>(), who: '' }
export const driverOf = (first: { file: Blob | File } | undefined): string => (first && notMe.files.has(first.file) ? notMe.who.trim() || 'Somebody else' : '')
