// The comments of the lap in sight (WEB-214), the shared ones (social/Comments.tsx): a sheet over the shrunken video on a phone, a panel
// beside it elsewhere. This chunk comes at the press.
import { CommentsSheet, type CommentsProps } from '../social/Comments'
import './Talk.css'

const Talk = (props: CommentsProps & { onClose: () => void }) => <CommentsSheet open {...props} />
export default Talk
