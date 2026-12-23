// The end of a lap's page (WEB-131): whose lap to learn from at its track, in its class.

import { api } from './api'
import type { LapPost } from './contracts'
import { Teachers } from './Teachers'
import { useAsync } from './ui'

export default function TeachersLater(props: { post: LapPost }) {
  const r = useAsync(async () => ({ found: await api.learnFrom(props.post.id) }), [props.post.id], 'feed')
  return r.data?.found ? <Teachers found={r.data.found} /> : null   // a suggestion: the page is whole without it
}
