// A username out of a name (SRV-105), until one is typed: ours are of Latin letters and digits, and names are not. "Юрий" and "Γιώργος" are written as their passports would nearly have it; of a name in Arabic or
// Japanese nothing sure can be made, and an empty field that has to be filled stopped people: there it is "kart" and a number of their own ("driver_…" is what the server calls whoever has no profile yet, and nobody else may).
const of = (letters: string, as: string): [string, string][] => { const a = as.split(' '); return [...letters].map((c, i) => [c, a[i]!]) }
const LATIN = new Map([...of('ßøłđæœþðı', 'ss o l d ae oe th d i'),
  ...of('абвгдежзиклмнопрстуфхцчшщъыьэюяієґ', 'a b v g d e zh z i k l m n o p r s t u f kh ts ch sh shch  y  e yu ya i ye g'),
  ...of('αβγδεζηθικλμνξοπρσςτυφχψω', 'a v g d e z i th i k l m n x o p r s s t y f ch ps o')])

/** `most` letters; '' for no name at all. `seed`: their helmet's, by which the number goes. */
export function handleOf(name: string, seed: number, most = 20): string {
  if (!name.trim()) return ''
  const h = [...name.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')].map((c) => LATIN.get(c) ?? c).join('').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, most).replace(/_+$/, '')
  return h.length > 1 ? h : `kart_${1000 + (Math.abs(Math.trunc(seed)) % 9000)}`
}
