import type { SocialApi } from '../../../web/src/social/contracts'
import type { Ctx, Impl } from '../ctx'
/** A domain's share of `SocialApi`. */
export type SocialPart = Partial<Impl<SocialApi>>
/** Functions of the community's files, or of what the pages had no question for: arguments and answers as there (web/src/community/api, types.ts). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Table = Record<string, (c: Ctx, ...args: any[]) => Promise<unknown>>
