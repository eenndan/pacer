// What is told to who does not see it, once it has stood still for a moment (SRV-105). A live region of its own that is there from the start: one that comes with its words is passed over by most readers, and one whose words change with
// each letter that is typed is heard as "No kart 1 yet" by whoever types 12.
import { useEffect, useState } from 'preact/hooks'

/** `wait`: how long it has to stand, ms. `n`: another one, and the same words are said once more. */
export function Said({ text, wait = 0, n }: { text: string; wait?: number; n?: number | string }) {
  const [said, say] = useState('')
  useEffect(() => {
    if (!text) return say('')
    say('')
    const t = setTimeout(() => say(text), Math.max(wait, 50))
    return () => clearTimeout(t)
  }, [text, wait, n])
  return <span class="soc-sr" role="status">{said}</span>
}
