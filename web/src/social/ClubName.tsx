// A club's name while its page is still coming: on a weak line some seconds before it (SRV-101).
import { useEffect, useState } from 'preact/hooks'
import { topComing } from './clubFirst'
import type { ClubTop } from './contracts'
import { plural } from './ui'

export function ClubName(props: { id: string }) {
  const [club, set] = useState<ClubTop | null>(null)
  useEffect(() => { let on = true; void topComing(props.id)?.then((c) => { if (on) set(c) }, () => {}); return () => void (on = false) }, [props.id])
  return (
    <>
      {club ? <><p class="k-title">{club.name}</p><p class="k-meta">{[club.about, plural(club.members, 'driver'), club.homeTrack?.name].filter(Boolean).join(' · ')}</p></> : null}
      <div aria-busy="true" role="status" aria-label="Loading the club"><div class="soc-skel head" /><div class="soc-skel card" /></div>
    </>
  )
}
