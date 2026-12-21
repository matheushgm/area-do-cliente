// node scripts/portal_auth.check.mjs — sessão do portal e comparação em tempo constante (api/_portal_auth.js)
import assert from 'node:assert/strict'
import { b64url, fromB64url, safeEq, signSession, isExpired, hashVersion } from '../api/_portal_auth.js'
import { hmacHex } from '../api/_http.js'

assert.equal(fromB64url(b64url('ação ✓ {"a":1}')), 'ação ✓ {"a":1}')
assert.equal(safeEq('abc', 'abc'), true)
assert.equal(safeEq('abc', 'abd'), false)
assert.equal(safeEq('abc', 'abcd'), false)

const tok = await signSession('segredo', { sid: 's1', pid: 'p1', exp: Date.now() + 1000 })
const [body, sig] = tok.split('.')
assert.equal(JSON.parse(fromB64url(body)).pid, 'p1')
assert.equal(sig, await hmacHex('segredo', `portal-session|${body}`))
assert.notEqual(sig, await hmacHex('outro', `portal-session|${body}`), 'segredo diferente = assinatura diferente')

assert.equal(isExpired({ expires_at: '2000-01-01' }), true)
assert.equal(isExpired({ expires_at: null }), false)
assert.equal(hashVersion('v1$salt$' + 'x'.repeat(40)).length, 16)
console.log('ok')
