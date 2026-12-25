// Whose a backup is: here there is one person, and nothing is said of it. The online app has its own in this place (online/whose.ts, SRV-18).
export interface Whose { id: string; handle: string; brought: string[] }
export const ONLINE: boolean = false
export const mine = async (): Promise<Whose | null> => null
export const whoseIn = (_: unknown): Whose | null => null
export const another = (_: Whose | undefined): string | null => null
export const brought = (_: Whose): void => {}
export const notInIt = async (): Promise<number> => 0
