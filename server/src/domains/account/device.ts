import type { Ctx } from '../../ctx'
/** "Chrome on macOS": as a person would say it, from what the browser says of itself. */
export function deviceOf(c: Pick<Ctx, 'req'>, ua = c.req.headers.get('user-agent') ?? ''): string {
  const first = (all: [RegExp, string][]) => all.find(([r]) => r.test(ua))?.[1]
  const b = first([[/Edg/, 'Edge'], [/OPR\//, 'Opera'], [/Firefox|FxiOS/, 'Firefox'], [/SamsungBrowser/, 'Samsung Internet'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']])
  const s = first([[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Mac OS X/, 'Mac'], [/Windows/, 'Windows'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux']])
  return b && s ? `${b} on ${s}` : b ?? s ?? 'Another device'
}
