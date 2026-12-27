// Which lap of the table the learner's is (SRV-104): where it lay there as number 4, in pink, it is that here too, in the films, on the map and in every figure. The page round it has it as
// `data-seat` for the colours (seat.css), and what writes the number asks here. 1 where there was no more than two.
import { createContext } from 'preact'
import { useContext } from 'preact/hooks'
import './seat.css'

export const Seat = createContext(1)
/** Both numbers, as the player wants them. */
export const useNumbers = (): readonly [number, number] => [1, useContext(Seat) + 1]
