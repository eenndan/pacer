// Before each online walk (scripts/online.mjs): a wait that waits for nothing is an error there too (wait-guard.mjs). `another` waited so for who was signed in, and ran into the page's own fresh start (#1695).
import { chromium } from 'playwright'
import { guardWaits } from './wait-guard.mjs'

const launch = chromium.launch.bind(chromium)
chromium.launch = async (...a) => { const b = await launch(...a), p = await b.newPage(); guardWaits(p); await p.close(); return b }
