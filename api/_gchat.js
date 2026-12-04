// Google Chat API como o app VertaTask (autenticação de app, escopo chat.bot): acha a mensagem
// direta entre o app e uma pessoa e manda mensagem nela. Usado pelas notificações.
//
// Credencial: GCHAT_SA_KEY = o JSON da chave de uma conta de serviço do projeto Google Cloud
// `vertatask-workspace` (o mesmo onde a Chat API do add-on está configurada). Não é a conta de
// serviço do add-on (GWORKSPACE_SA_EMAIL): dessa o Google não dá chave.
// WebCrypto, fetch e Buffer: roda nas funções Node (não no edge).

const API = 'https://chat.googleapis.com/v1'
let cacheToken = { valor: null, ate: 0 }

export function credencialChat(bruto = process.env.GCHAT_SA_KEY) {
  if (!bruto) return null
  // as envs da Vercel às vezes chegam com um "\n" literal colado no fim
  const c = JSON.parse(String(bruto).trim().replace(/\\n$/, ''))
  return c.client_email && c.private_key ? c : null
}

const b64url = (bytes) => Buffer.from(bytes).toString('base64url')

async function assinar(cred) {
  const pem = cred.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const chave = await crypto.subtle.importKey('pkcs8', Buffer.from(pem, 'base64'),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const agora = Math.floor(Date.now() / 1000)
  const cab = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const corpo = b64url(JSON.stringify({
    iss: cred.client_email, scope: 'https://www.googleapis.com/auth/chat.bot',
    aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600,
  }))
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', chave, new TextEncoder().encode(`${cab}.${corpo}`))
  return `${cab}.${corpo}.${b64url(new Uint8Array(sig))}`
}

export async function tokenChat(cred = credencialChat()) {
  if (!cred) throw new Error('GCHAT_SA_KEY não configurada')
  if (cacheToken.valor && cacheToken.ate > Date.now() + 60_000) return cacheToken.valor
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await assinar(cred) }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !j.access_token) throw new Error(`token do Google ${r.status}: ${j.error_description || j.error || ''}`)
  cacheToken = { valor: j.access_token, ate: Date.now() + (j.expires_in || 3600) * 1000 }
  return j.access_token
}

async function chamar(token, caminho, opcoes = {}) {
  const r = await fetch(`${API}/${caminho}`, {
    ...opcoes, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opcoes.headers || {}) },
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) { const e = new Error(`Chat API ${r.status}: ${j.error?.message || ''}`); e.status = r.status; throw e }
  return j
}

/** Nome do espaço da mensagem direta app ↔ pessoa (`spaces/…`), ou null se não existe (404). */
export async function dmDe(token, id) {
  try { return (await chamar(token, `spaces:findDirectMessage?name=${encodeURIComponent(`users/${id}`)}`)).name || null } catch (e) {
    if (e.status === 404) return null
    throw e
  }
}

/** Manda `mensagem` (texto e/ou cardsV2) no espaço; `fio` agrupa as mensagens do mesmo assunto. */
export function enviarMensagem(token, espaco, mensagem, fio = null) {
  const q = fio ? `?messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD&threadKey=${encodeURIComponent(fio)}` : ''
  return chamar(token, `${espaco}/messages${q}`, { method: 'POST', body: JSON.stringify(fio ? { ...mensagem, thread: { threadKey: fio } } : mensagem) })
}
