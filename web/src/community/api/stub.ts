import { SocialError } from '../../social/contracts'
/** What is not built yet says so. */
export const soon = (): Promise<never> => Promise.reject(new SocialError('unavailable', "That isn't built yet."))
