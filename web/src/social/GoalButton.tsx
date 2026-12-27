// "Beat this lap" (WEB-119), on a lap's page and in a leaderboard's row (`small`): a goal set, or taken back. Kept in this browser.

import { useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { Icon } from '../kit/Icon'
import { SheetRow } from '../kit/Sheet'
import { api } from './api'
import type { LapPost } from './contracts'
import { failed } from './ui'

/** Whether it is one, and the press that sets it or takes it back. */
function useGoal(post: Omit<LapPost, 'trace'>, tell: (line: string | null) => void): [string | undefined, () => void] {
  const [id, set] = useState(post.goal), [busy, wait] = useState(false)
  return [id, async () => {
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
  }]
}
/** As rows of a menu (WEB-332). */
export function GoalRows({ post }: { post: LapPost }) {
  const [error, say] = useState<string | null>(null), [id, press] = useGoal(post, say)
  return (
    <>
      <SheetRow icon={<Icon name="flag-checkered" size={22} />} title={id ? 'Goal set' : 'Beat this lap'} line={id ? undefined : `A goal of yours: under ${lapTime(post.lapTimeS)}`} on={!!id} onClick={press} />
      {id ? <SheetRow icon={<Icon name="list" size={22} />} title="My goals" href="#/me?goals" /> : null}
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </>
  )
}

export function GoalButton(props: { post: Omit<LapPost, 'trace'>; small?: boolean; /** The reader is level with it: there is a time to reach, and nobody to beat. */ level?: boolean; onError?: (line: string | null) => void }) {
  const { post, small } = props
  const [error, say] = useState<string | null>(null), [id, click] = useGoal(post, props.onError ?? say)
  const what = `Goal: beat ${lapTime(post.lapTimeS)}, ${post.author.name}`
  return (
    <>
      <button type="button" class="soc-act soc-goal" aria-pressed={!!id} aria-label={small ? what : undefined} title={small ? what : undefined} onClick={click}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4h11.5l-3 4 3 4H6" /></svg>{small ? null : id ? 'Goal set' : props.level ? 'Make it a goal' : 'Beat this lap'}
      </button>
      {id && !small ? <a class="soc-act" href="#/me?goals">My goals</a> : null}
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
  )
}
