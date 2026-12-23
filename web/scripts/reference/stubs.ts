// What localApi.ts reaches of the pages, in the reference server (WEB-146), which has none: lapFile.ts opens a file for a page with
// these, and no video of a sample lap is drawn here.
export const api = null
export const refreshFeed = (): void => {}
export const lineOf = (e: unknown): string => String(e)
export const makeSample = (): never => { throw new Error('no video encoder') }
