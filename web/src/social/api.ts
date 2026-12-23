// The one line a backend changes (WEB-98): the views import `api`, never an implementation. The switches in the address are for
// looking at the pages; a link somebody sends can hold them too, so none may make the page wait for good or never end (WEB-152).
import type { SocialApi } from './contracts'
import { LocalApi } from './localApi'

const asked = new URLSearchParams(location.search), scale = asked.get('social-scale')
export const api: SocialApi = new LocalApi(Math.min(1e4, Math.max(0, Number(asked.get('social-latency')) || 0)), scale === null ? undefined : Math.min(5000, Math.max(0, Number(scale) || 0)), asked.get('social-as'))
