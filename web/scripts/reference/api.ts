// Stands in for src/social/api.ts in the app `npm run reference` builds (run.mjs): the one line a backend changes, changed.
import type { SocialApi } from '../../src/social/contracts'
import { liveApi } from './httpApi'

export const api: SocialApi = liveApi()
