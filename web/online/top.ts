// Signed out, the top of Home on a phone has the way in where the bell and the messages are (SRV-27).
import { onWho, who } from './seen'
import './top.css'

const root = document.documentElement
root.toggleAttribute('data-out', !who())
onWho((id) => root.toggleAttribute('data-out', !id))
