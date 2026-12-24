// What friends said to each other in their lap files (WEB-287), one after the other, and then it is your turn.
import FriendTalk from '../friends/FriendTalk'
import type { PageProps } from './index'

export default function TalkPage({ args: [id] }: PageProps) { return <FriendTalk id={id!} /> }
