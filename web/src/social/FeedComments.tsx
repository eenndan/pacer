// The comments of a post without leaving the feed (WEB-213): the lap page's own thread, in a sheet.
import { useRef, useState } from 'preact/hooks'
import { openSheet } from '../kit/Sheet'
import { api } from './api'
import Comments from './Comments'
import type { LapPost } from './contracts'
import { refreshFeed } from './kept'
import { useAsync } from './ui'

function Thread(props: { post: LapPost; close: () => void }) {
  const { post } = props, list = useAsync(() => api.comments(post.id), [post.id]), me = useAsync(() => api.me(), [], 'still')
  const say = useRef<HTMLInputElement>(null), [pin, setPin] = useState<number | null>(null)
  return <div class="soc fd-thread"><Comments post={post} me={me.data} onHidden={() => { refreshFeed(); props.close() }} list={list} corners={[]} pin={pin} setPin={setPin} say={say} /></div>
}
export const openComments = (post: LapPost) => openSheet({ title: 'Comments', tall: 0.75 }, (close) => <Thread post={post} close={close} />)
