// Sessão do portal do cliente / parceiro (/portal/:projectId), compartilhada
// entre api/portal.js (que emite o token) e as APIs que aceitam o token do
// portal como alternativa ao client_share_token / login próprio
// (api/anuncios-aprovacao.js, api/criativos-public.js).
//
// Token: `<base64url(JSON{sid,pid,exp,hv})>.<hmac>`; `hv` são os últimos 16
// caracteres do password_hash da chave, então trocar a senha invalida tudo.
import { getUser, hmacHex, msg, sb, serviceKey } from './_http.js'
import { sanitizePermissions } from '../src/lib/portalModules.js'

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

export function b64url(str) {
  return btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export function fromB64url(s) {
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : ''
  return decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad)))
}
export function safeEq(a, b) {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}
export function hashVersion(stored) { return String(stored || '').slice(-16) }
export function isExpired(s) { return !!(s.expires_at && new Date(s.expires_at) < new Date()) }

export async function signSession(secret, payload) {
  const body = b64url(JSON.stringify(payload))
  const sig  = await hmacHex(secret, `portal-session|${body}`)
  return `${body}.${sig}`
}

async function parseSession(secret, token) {
  const [body, sig] = String(token || '').split('.')
  if (!body || !sig) return null
  const calc = await hmacHex(secret, `portal-session|${body}`)
  if (!safeEq(calc, sig)) return null
  try {
    const p = JSON.parse(fromB64url(body))
    if (!p?.sid || !p?.pid || !p?.exp || p.exp < Date.now()) return null
    return p
  } catch { return null }
}

function bearerOf(req) {
  const h = typeof req.headers?.get === 'function' ? req.headers.get('authorization') : req.headers?.authorization
  return String(h || '').replace(/^Bearer\s+/i, '').trim()
}

// Lê o token do portal do header Authorization. Devolve
// { ok: true, projectId, share, permissions } ou { ok: false, status, message }.
// `projectId` (opcional) força que a sessão seja daquele projeto.
export async function readPortalSession(req, projectId) {
  const secret = serviceKey()
  const token = bearerOf(req)
  if (!token || !token.includes('.')) return { ok: false, status: 401, message: msg(req, { pt: 'Sessão inválida.', en: 'Invalid session.' }) }
  const sess = await parseSession(secret, token)
  if (!sess) return { ok: false, status: 401, message: msg(req, { pt: 'Sessão inválida.', en: 'Invalid session.' }) }
  if (projectId && sess.pid !== projectId) return { ok: false, status: 401, message: msg(req, { pt: 'Sessão inválida.', en: 'Invalid session.' }) }
  const { data: rows } = await sb(`/project_shares?id=eq.${encodeURIComponent(sess.sid)}&project_id=eq.${encodeURIComponent(sess.pid)}&select=*&limit=1`)
  const share = Array.isArray(rows) ? rows[0] : null
  if (!share || !share.enabled || isExpired(share) || hashVersion(share.password_hash) !== sess.hv) {
    return { ok: false, status: 401, message: msg(req, { pt: 'Sessão expirada.', en: 'Session expired.' }) }
  }
  return { ok: true, projectId: sess.pid, share, permissions: sanitizePermissions(share.permissions) }
}

// Tem o header de sessão do portal? (para decidir entre portal e token público)
export function hasPortalBearer(req) {
  return bearerOf(req).includes('.')
}

// Time com acesso ao projeto: admin ou membro do squad dele.
export async function podeGerirProjeto(user, projectId) {
  if (user?.app_metadata?.role === 'admin') return true
  const enc = encodeURIComponent
  const { data: rows } = await sb(`/projects_v2?id=eq.${enc(projectId)}&select=squad&limit=1`)
  const squad = rows?.[0]?.squad
  if (!squad) return false
  const { data: sq } = await sb(`/squads?id=eq.${enc(squad)}&select=members&limit=1`)
  return (sq?.[0]?.members || []).some((m) => m?.profile_id === user.id)
}

// Análise de calls e metodologia (api/calls-analise-public.js, api/calls-metodologia.js): aceita
// a sessão do portal ou o JWT do time. O time só lê as análises (D5) e edita a metodologia (D12).
// Devolve { ok, calls, metodologia, autor, autorNome, shareId } ou { ok: false, status, message }.
export async function acessoCalls(req, projectId) {
  const portal = await readPortalSession(req, projectId)
  if (portal.ok) {
    return {
      ok: true,
      calls: portal.permissions.calls || null,
      metodologia: portal.permissions.metodologia || null,
      autor: `portal:${portal.share.id}`,
      autorNome: portal.share.label || null,
      shareId: portal.share.id,
      time: false,
    }
  }
  const auth = await getUser(req)
  if (!auth.ok) return { ok: false, status: 401, message: portal.message }
  if (!(await podeGerirProjeto(auth.user, projectId))) {
    return { ok: false, status: 403, message: msg(req, { pt: 'Sem acesso a este projeto.', en: "You don't have access to this project." }) }
  }
  const u = auth.user
  // Time analisa e apaga como o cliente com `edit` (11/12/2026, pedido do Matheus; antes só lia, D5).
  return { ok: true, calls: 'edit', metodologia: 'edit', autor: u.email || u.id, autorNome: u.user_metadata?.name || u.email || null, shareId: null, time: true }
}
