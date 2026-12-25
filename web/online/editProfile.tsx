// Stands in for src/social/EditProfile.tsx in the online build: a profile that is there is changed as ever, a new one begins with signing in.
import { ProfileForm as Own } from '../src/social/EditProfile'
import type { User } from '../src/social/contracts'
import { SignIn } from './signin'

export { openEditProfile } from '../src/social/EditProfile'
export const ProfileForm = (props: { user: User | null; onDone: () => void }) => (props.user ? <Own {...props} /> : <SignIn done={props.onDone} />)
