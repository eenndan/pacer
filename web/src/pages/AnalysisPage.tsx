// A published comparison, the list of them, and writing one (WEB-222).
import type { PageProps } from './index'
import { Later } from '../social/ui'

const read = () => import('../analyses/Read'), list = () => import('../analyses/Browse'), write = () => import('../analyses/Composer')
export default function AnalysisPage({ args: [id], q }: PageProps) {
  if (!id) return <Later key="list" load={list} with={{ q }} />
  return id === 'new' ? <Later key="new" load={write} with={{ q }} /> : <Later key={id} load={read} with={{ id }} />
}
