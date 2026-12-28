// What the colours of a lap's line say (SRV-103): "no word on which colour is quick", every stranger asked.
import './Heat.css'
export const Heat = (props: { class?: string }) => <span class={`k-heat ${props.class ?? ''}`} role="note" aria-label="The line's colours: dark is slow, light is fast">slow<i />fast</span>
