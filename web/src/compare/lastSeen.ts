// The lap somebody looked at last, of another driver (SRV-104.44): whoever then brings a film without GPS had to look for it among ten tracks. For as long as the tab is open.
const KEY = 'pacer.lap.seen'
export const sawLap = (id: string): void => { try { sessionStorage.setItem(KEY, id) } catch { /* it is looked for, then */ } }
export const lapSeen = (): string | null => { try { return sessionStorage.getItem(KEY) } catch { return null } }
