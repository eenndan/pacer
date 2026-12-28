/** The address of a page as others have it (web/online/look.ts): the server answers as it would them. `of`: whose, a driver's handle or a club's id. Online alone. */
export const asAnybody = (of: string, hash: string): string => `${location.pathname}?as=anybody&of=${encodeURIComponent(of)}${hash}`
