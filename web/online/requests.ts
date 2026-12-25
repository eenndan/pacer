// Somebody who may not write yet has asked to (SRV-27): a quiet dot on Messages, never how many, until their list has been open.
import { useEffect } from 'preact/hooks'
import { onKept } from '../src/community/store'
import type { Thread } from '../src/community/types'
import { askMessages } from '../src/social/unread'
import { who } from './seen'
import { ask } from './wire'

/** `n`: conversations with something unread; their number says more than the dot. */
export async function dot(n: number): Promise<void> {
  const on = !n && !!who() && await ask<boolean>('more/requests/fresh', [])
  for (const a of document.querySelectorAll<HTMLElement>('#nav .messages, #topbar .messages')) {
    a.classList.toggle('asked', on)
    if (on) a.setAttribute('aria-label', 'Messages, somebody asks to write')
  }
}
/** The requests are before the reader's eyes: on a phone an open conversation covers them. */
export function useLooked(asks: readonly Thread[], open: string | null): void {
  useEffect(() => { if (asks.length && document.querySelector('.ms-list')?.checkVisibility()) void ask('more/requests/looked', []).catch(() => {}) }, [asks.map((t) => t.id).join(), open])
}
let soon = 0
onKept((names) => { if (names.includes('threads')) { clearTimeout(soon); soon = window.setTimeout(() => void askMessages(), 400) } })
