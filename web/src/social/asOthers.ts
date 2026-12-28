/** The address of a club's page, or of a day of it, as others have it (web/online/look.ts): the server answers as it would them. Online alone. */
export const asAnybody = (club: string, hash: string): string => `${location.pathname}?as=anybody&club=1&of=${encodeURIComponent(club)}${hash}`
