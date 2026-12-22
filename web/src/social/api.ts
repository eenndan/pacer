// The one line a backend changes (WEB-98): the views import `api`, never an implementation.
import type { SocialApi } from './contracts'
import { LocalApi } from './localApi'

const q = new URLSearchParams(location.search)
export const api: SocialApi = new LocalApi(Math.max(0, Number(q.get('social-latency')) || 0), q.get('social-as'))
