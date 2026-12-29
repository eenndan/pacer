// Stands in for src/community/asMe.tsx in the online build: an act that needs somebody signs them in first, and is then finished.
import { focusBack } from '../src/kit/back'

async function asReader(from: HTMLElement | null, act: () => unknown): Promise<void> {
  const { signInFirst } = await import('./signin')
  if (await signInFirst()) await act()
  else focusBack(from)
}
export const asMe = asReader
/** An account has a name: there is nobody called "You". */
export const asNamed = asReader
