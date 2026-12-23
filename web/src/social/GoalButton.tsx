// "Beat this lap" (WEB-119), on a lap's page and in a leaderboard's row (`small`): a goal set, or taken back. Kept in this browser.

import { useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { api } from './api'
import type { LapPost } from './contracts'
import { failed } from './ui'

export function GoalButton(props: { post: LapPost; small?: boolean; onError?: (line: string | null) => void }) {
  const { post, small } = props
  const [id, set] = useState(post.goal), [error, say] = useState<string | null>(null), [busy, wait] = useState(false)
  const tell = props.onError ?? say
  const click = async () => {
    if (busy) return
    wait(true)
    tell(null)
    try {
      const goal = id ? await api.dropGoal(id).then(() => undefined) : (await api.setGoal({ postId: post.id })).id
      Object.assign(post, { goal })     // the page this lap came from keeps the answer
      set(goal)
    } catch (e) {
      tell(failed(e))
    } finally {
      wait(false)
    }
  }
  const what = `Goal: beat ${post.author.name}'s ${lapTime(post.lapTimeS)}`
  return (
    <>
      <button type="button" class="soc-act soc-goal" aria-pressed={!!id} aria-label={small ? what : undefined} title={small ? what : undefined} onClick={() => void click()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4h11.5l-3 4 3 4H6" /></svg>{small ? null : id ? 'Goal set' : 'Beat this lap'}
      </button>
      {id && !small ? <a class="soc-act" href="#/me?goals">My goals</a> : null}
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
  )
}
