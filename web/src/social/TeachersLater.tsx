// The end of a lap's page (WEB-131): whose lap to learn from at its track, in its class.

import { api } from './api'
import type { LapPost } from './contracts'
import './standing.css'
import { Teachers } from './Teachers'
import { useAsync } from './ui'

export default function TeachersLater(props: { post: LapPost }) {
  const { post } = props, r = useAsync(async () => ({ found: await api.learnFrom(post.id) }), [post.id], 'feed')
  if (r.error || !r.data) return null   // a suggestion: the page is whole without it
  return r.data.found ? <Teachers found={r.data.found} /> : (
    <section class="soc-panel soc-teachers" aria-labelledby="soc-teach">
      <h2 id="soc-teach">Whose lap to learn from</h2>
      <p class="note">Share a {post.vehicleClass} lap of yours at {post.track.name}, and the laps a little quicker than it are named here.</p>
    </section>
  )
}
