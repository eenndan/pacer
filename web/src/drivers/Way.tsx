// The way to one's own drivers, in plain sight (SRV-97.13): on one's own page, on Compare, over a track's ranking. For whom: looks.ts; for everybody else it is nothing.
import { useEffect, useState } from 'preact/hooks'
import { useLive } from '../community/use'
import type { User } from '../community/types'
import { Icon } from '../kit/Icon'
import { LOOKS, lookedAfter, looksAfter } from './looks'
import './way.css'

/** `at`: the track and class to open it at, as the page names them. */
export default function Way({ at }: { at?: string }) {
  const [was, held] = useState<User[] | null>(null), now = useLive(async () => ({ all: await looksAfter() }), [], LOOKS).data, all = now ? now.all : was
  useEffect(() => void lookedAfter().then(held, () => {}), [])
  if (!all) return null
  return <a class="dw" href={`#/drivers${at ? `?at=${encodeURIComponent(at)}` : ''}`}><Icon name="users" size={24} /><span><b>My drivers</b><small>{all.length ? all.map((u) => u.name.split(' ')[0]).join(', ') : 'Those you look after, on one page'}</small></span><Icon name="caret-right" size={16} /></a>
}
