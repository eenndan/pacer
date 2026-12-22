// The one line a backend changes (WEB-98): the views import `api`, never an implementation.
import type { SocialApi } from './contracts'
import { LocalApi } from './localApi'

export const api: SocialApi = new LocalApi(Math.max(0, Number(new URLSearchParams(location.search).get('social-latency')) || 0))
