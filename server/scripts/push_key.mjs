// The host's key for notices on a device that has Pacer closed (src/push.ts), once: `node scripts/push_key.mjs | npx wrangler secret put PUSH_KEY`. It is printed and kept nowhere. With another one every device has to be switched on again.
const { privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']), { x, y, d } = await crypto.subtle.exportKey('jwk', privateKey)
console.log(JSON.stringify({ kty: 'EC', crv: 'P-256', x, y, d }))
