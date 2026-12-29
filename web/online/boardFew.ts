// Stands in for src/boards/few.ts in the online build: the server sends no more than is shown (server/src/few.ts).
import type * as own from '../src/boards/few'
import { ask } from './wire'

type Own = typeof own
export const versusPage: Own['versusPage'] = (a, b, cursor) => ask('more/boards/versus', [a, b, cursor])
export const found: Own['found'] = (text) => ask('more/boards/found', [text])
export const drivers: Own['drivers'] = (text) => ask('more/boards/drivers', [text])
export const people: Own['people'] = (text) => ask('more/boards/people', [text])
export const regulars: Own['regulars'] = (track) => ask('more/boards/regulars', [track])
export const here: Own['here'] = ({ id }) => ask('more/clubs/at', [id])
