// The lap records (WEB-102, WEB-217): boards/RecordsTab.tsx, with a page's heading.
import { RecordsTab } from '../boards/RecordsTab'
import { Heading } from './ui'

export { RecordsTab }
export default function Records() {
  return <div class="bd"><Heading title="Records" class="soc-sr" /><RecordsTab /></div>
}
