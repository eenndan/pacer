// A notice on this device while Pacer is closed. There is none without a server: online/phone.tsx stands here where there is one.
/** `bare`: nothing is said where none can be had. */
export const Phone = (props: { bare?: boolean; on?: string }) => (props.bare ? null : <p class="k-meta">Pacer sends no notices to your phone.</p>)
