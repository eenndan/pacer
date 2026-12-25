// Stands in for src/store/card.ts in the online build: a card is the person's by the shelf it lies on (store.ts), so it bears one name, 'me', wherever it is
// made: the analysis app knows no accounts, and the pages would ask for it by theirs.
import * as own from '../src/store/card'

export * from '../src/store/card'
export const cardId: typeof own.cardId = (_by, name, demo) => own.cardId('me', name, demo)
export const allCards: typeof own.allCards = () => own.allCards('me')
export const edit: typeof own.edit = (of, f) => own.edit({ ...of, by: 'me' }, f)
