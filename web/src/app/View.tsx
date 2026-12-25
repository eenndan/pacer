// What shows a session: the App with its four slots, in a chunk that boot.ts asks for (SRV-38). Home needs none of it.
import { render } from 'preact'
import { App } from './App'
import { LazyExport, LazyVideo } from './lazySlots'
import { ChartView, MapView } from './Views'

/** Video and export are lazy chunks of their own (lazySlots.tsx). */
export const show = (root: HTMLElement): void => render(<App mapSlot={<MapView />} chartSlot={<ChartView />} videoSlot={<LazyVideo />} exportSlot={<LazyExport />} />, root)
