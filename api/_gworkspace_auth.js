// Confere que a chamada a /api/gworkspace veio do Google (add-on do Workspace com runtime HTTP).
//
// O Google manda um ID token (JWT RS256) da conta de serviço do add-on no header
// `Authorization: Bearer` e também em `authorizationEventObject.systemIdToken`. Ele é aceito só se:
//   - a assinatura bate com uma das chaves públicas do Google (JWKS abaixo);
//   - o emissor é accounts.google.com;
//   - `aud` = GWORKSPACE_AUDIENCE (o URL do endpoint, como cadastrado no deploy do add-on);
//   - `email` = GWORKSPACE_SA_EMAIL (a conta de serviço que aparece em Marketplace SDK →
//     HTTP Deployments → Authorization Resource) e `email_verified`;
//   - não venceu.
// Sem as duas variáveis, recusa tudo: a função lê tarefas com a chave de serviço.
// Só WebCrypto, roda no edge sem dependência.

const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs'
const EMISSORES = new Set(['https://accounts.google.com', 'accounts.google.com'])
const FOLGA_S = 60

let cache = { chaves: new Map(), ate: 0 }

function b64urlBytes(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function b64urlJson(s) {
  return JSON.parse(new TextDecoder().decode(b64urlBytes(s)))
}

async function carregarChaves(forcar = false) {
  if (!forcar && cache.ate > Date.now() && cache.chaves.size) return cache.chaves
  const res = await fetch(JWKS_URL)
  if (!res.ok) throw new Error(`JWKS ${res.status}`)
  const { keys = [] } = await res.json()
  const chaves = new Map()
  for (const jwk of keys) {
    if (jwk.kty !== 'RSA' || !jwk.kid) continue
    const chave = await crypto.subtle.importKey(
      'jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'],
    )
    chaves.set(jwk.kid, chave)
  }
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1]) || 3600
  cache = { chaves, ate: Date.now() + Math.min(maxAge, 6 * 3600) * 1000 }
  return chaves
}

// Valida o JWT e devolve { ok: true, claims } ou { ok: false, motivo }.
// `opcoes` permite testar sem rede: { chaves: Map(kid → CryptoKey), agora: segundos }.
export async function verificarTokenGoogle(token, { audience, email, chaves, agora } = {}) {
  if (!audience || !email) return { ok: false, motivo: 'GWORKSPACE_AUDIENCE/GWORKSPACE_SA_EMAIL não configuradas' }
  const partes = String(token || '').split('.')
  if (partes.length !== 3) return { ok: false, motivo: 'sem token' }

  let cab, claims
  try { cab = b64urlJson(partes[0]); claims = b64urlJson(partes[1]) } catch { return { ok: false, motivo: 'token malformado' } }
  if (cab.alg !== 'RS256' || !cab.kid) return { ok: false, motivo: 'algoritmo inesperado' }

  let mapa = chaves || await carregarChaves()
  let chave = mapa.get(cab.kid)
  if (!chave && !chaves) { mapa = await carregarChaves(true); chave = mapa.get(cab.kid) }
  if (!chave) return { ok: false, motivo: 'chave desconhecida' }

  const valido = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5', chave, b64urlBytes(partes[2]),
    new TextEncoder().encode(`${partes[0]}.${partes[1]}`),
  )
  if (!valido) return { ok: false, motivo: 'assinatura inválida' }

  const agoraS = agora ?? Math.floor(Date.now() / 1000)
  if (!EMISSORES.has(claims.iss)) return { ok: false, motivo: 'emissor inesperado' }
  const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (!auds.includes(audience)) return { ok: false, motivo: 'audience inesperada' }
  if (claims.email !== email || claims.email_verified !== true) return { ok: false, motivo: 'conta de serviço inesperada' }
  if (!(Number(claims.exp) > agoraS - FOLGA_S)) return { ok: false, motivo: 'token vencido' }
  if (Number(claims.iat) > agoraS + FOLGA_S) return { ok: false, motivo: 'token do futuro' }
  return { ok: true, claims }
}

// Token da requisição: header Authorization; sem ele, o systemIdToken do evento.
export function tokenDoEvento(req, evento) {
  const h = req.headers.get('authorization') || ''
  const doHeader = h.replace(/^Bearer\s+/i, '').trim()
  return doHeader || evento?.authorizationEventObject?.systemIdToken || ''
}
