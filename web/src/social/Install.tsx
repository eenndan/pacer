// The one entry about installing (WEB-127), on Me: a button where the browser has the question to ask, a line where it is in the
// browser's own menu, nothing where it is installed already or cannot be.

import { useState } from 'preact/hooks'
import { install, installed } from './installed'

const HAS = 'onbeforeinstallprompt' in window
const APPLE = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Android|CriOS|FxiOS|EdgiOS/.test(navigator.userAgent)

export function InstallEntry() {
  const [said, say] = useState('')
  if (installed() || (!HAS && !APPLE)) return null
  const ask = () => install().then((r) => say(r === 'accepted' ? 'Installed.' : r ? '' : "Your browser's own menu has it: Install Pacer. If it isn't there, it is installed already."),
    () => say("The browser didn't ask. Its own menu has it: Install Pacer."))
  return (
    <div class="soc-units soc-install">
      <b>App</b>
      {HAS ? <button type="button" onClick={ask}>Install Pacer</button> : null}
      <span class="note" role="status">{said || (HAS ? 'A window and an icon of its own; it opens MP4 and .pacerlap files, and works offline.'
        : navigator.maxTouchPoints ? 'To have Pacer as an app: Share, then Add to Home Screen.' : 'To have Pacer as an app: File, then Add to Dock.')}</span>
    </div>
  )
}
