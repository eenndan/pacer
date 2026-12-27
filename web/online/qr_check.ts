// The codes of qr.ts, one of each size, as they were when a reader that is not ours (OpenCV's) read every one of them back (SRV-101, 2026-12-27). A change of a single square is another number here:
// then they are to be read again before the numbers are.
import { createHash } from 'node:crypto'
import { qr } from './qr'

const READ: [number, number, string][] = [[14, 21, '381f465cecde'], [26, 25, 'b35b2e6859aa'], [42, 29, 'eb5014a7ad0d'], [62, 33, '4fe22c2b6bfe'], [84, 37, 'fd6aa660a2fc'], [106, 41, 'dd326f879605'], [122, 45, 'a43f94595824'], [152, 49, 'c62b6137c5d2'], [180, 53, '5f35297b89b3'], [213, 57, 'd5f3e3724d4b']]
let bad = 0
for (const [letters, size, is] of READ) {
  const rows = qr(`https://example.test/#/club/${'abcdefghij0123456789'.repeat(20)}`.slice(0, letters)), got = rows && createHash('sha256').update(rows.map((l) => l.map(Number).join('')).join('\n')).digest('hex').slice(0, 12)
  if (rows?.length !== size || got !== is) { bad++; console.log(`${letters} letters: ${rows?.length} ${got}, not ${size} ${is}`) }
}
if (qr('x'.repeat(214)) !== null) { bad++; console.log('more than it holds is a code') }
console.log(bad ? `${bad} are not as they were read` : 'a code of each of the ten sizes is as it was read')
process.exit(bad ? 1 : 0)
