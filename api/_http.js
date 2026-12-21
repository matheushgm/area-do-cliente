// Helpers compartilhados das funções /api/* (arquivos com "_" não viram rota).
// Resposta JSON, CORS de endpoint público, validação do JWT do Supabase,
// PostgREST com a chave de serviço e HMAC dos links públicos.

export const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Idioma',
}
export const NO_STORE = { 'Cache-Control': 'no-store' }

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json', ...headers },
  })
}

// Endpoints públicos (chamados de landing pages / páginas sem login).
export function jsonCors(body, status = 200, headers = {}) {
  return json(body, status, { ...CORS, ...headers })
}

export function jsonErr(message, status = 400, extra) {
  return json({ error: { message, ...(extra || {}) } }, status)
}

export function preflight() {
  return new Response(null, { headers: CORS })
}

// Idioma de quem chamou: a tela manda `X-Idioma: pt | en` (src/lib/api.js e src/lib/claude.js).
// Sem o header (cron, webhook, link antigo), português.
export function idiomaDe(req) {
  const h = typeof req.headers?.get === 'function' ? req.headers.get('x-idioma') : req.headers?.['x-idioma']
  return h === 'en' ? 'en' : 'pt'
}

// Mensagem no idioma de quem chamou: msg(req, { pt: 'Senha incorreta.', en: 'Wrong password.' }).
export function msg(req, textos) {
  return textos[idiomaDe(req)] ?? textos.pt
}

// Token do header Authorization (Request do edge ou req do Node).
export function bearer(req) {
  const h = typeof req.headers?.get === 'function' ? req.headers.get('authorization') : req.headers?.authorization
  return String(h || '').replace(/^Bearer\s+/i, '').trim()
}

// Valida o JWT do Supabase. Devolve { ok, jwt, user } ou { ok: false, message }.
// Usuário "só VertaTask" (app_metadata.role = 'vertatask', migration 142): acesso de terceiro,
// limitado às pastas dos clientes liberados. Toda função /api o recusa, salvo as que passam
// `{ restrito: true }` (as do VertaTask), que ficam responsáveis por não devolver dado de outro cliente.
export function usuarioRestrito(user) {
  return user?.app_metadata?.role === 'vertatask'
}

export async function getUser(req, apikey = process.env.SUPABASE_ANON_KEY, { restrito = false } = {}) {
  const jwt = bearer(req)
  if (!jwt) return { ok: false, message: msg(req, { pt: 'Não autorizado.', en: 'Unauthorized.' }) }
  const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${jwt}`, apikey },
  })
  if (!r.ok) return { ok: false, message: msg(req, { pt: 'Sessão inválida ou expirada.', en: 'Invalid or expired session.' }) }
  const user = await r.json().catch(() => null)
  if (usuarioRestrito(user) && !restrito) return { ok: false, message: msg(req, { pt: 'Acesso restrito ao VertaTask.', en: 'Your access is limited to VertaTask.' }) }
  return { ok: true, jwt, user }
}

export function serviceKey() {
  return process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
}

// PostgREST com a chave de serviço (bypassa RLS — filtre sempre no path).
// `prefer` (padrão return=representation), `range` e `headers` extras.
export async function sb(path, opts = {}) {
  const { prefer = 'return=representation', range, headers, ...init } = opts
  const key = serviceKey()
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
      ...(range ? { Range: range, 'Range-Unit': 'items' } : {}),
      ...(headers || {}),
    },
  })
  const text = await res.text()
  let data = null
  try { data = JSON.parse(text) } catch { data = text }
  return { data, status: res.status, ok: res.ok }
}

// PATCH em projects_v2 que só vale se a linha ainda estiver no `updated_at` lido. As funções
// de aprovação leem o JSONB inteiro (debriefing, lp_central, copy_aprovacoes), mudam um item e
// regravam: sem a conferência, o que outra pessoa gravou no meio se perdia (04/12/2026).
// Devolve 'ok' | 'conflito' | 'erro'; no conflito, quem chamou relê e refaz.
export async function patchProjetoNaVersao(projeto, patch) {
  if (!projeto?.updated_at) return 'erro'
  const { status, data } = await sb(
    `/projects_v2?id=eq.${encodeURIComponent(projeto.id)}&updated_at=eq.${encodeURIComponent(projeto.updated_at)}&select=id`,
    { method: 'PATCH', body: JSON.stringify(patch) },
  )
  if (status >= 400) return 'erro'
  return Array.isArray(data) && data.length ? 'ok' : 'conflito'
}

// HMAC-SHA256(secret, msg) em hex (Web Crypto).
export async function hmacHex(secret, msg) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// ─── Leitura paginada do PostgREST (Dashboard de Tráfego) ────────────────────
// O Supabase devolve no máximo 1000 linhas por resposta, peça o que pedir. Ler
// página a página em série custava ~300 ms de ida e volta por página (medido em
// 2026-10-28: rollup Meta de 29 mil linhas = 30 páginas = 11 s). Aqui as páginas
// saem em ondas paralelas e a leitura para na primeira página curta. `url` já traz
// filtros, select e order (o order precisa ser estável para o Range não repetir
// nem pular linhas). Cada página tenta 3 vezes: uma falha derruba a resposta toda.
// A 1ª página vai SOZINHA: a maioria das leituras (uma conta, uma janela curta) cabe
// nela, e abrir 8 de uma vez fazia o banco rodar a mesma consulta 8 vezes à toa
// (página do cliente: 8 × 0,9 s de CPU para 416 linhas, medido em 2026-10-28).
export const PAGINA_PGRST = 1000
export async function lerPaginado(url, headers, { ondas = 8, max = 200000, rotulo = '' } = {}) {
  const pagina = async (offset) => {
    let ultimo
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      try {
        const r = await fetch(url, {
          headers: { ...headers, Range: `${offset}-${offset + PAGINA_PGRST - 1}`, 'Range-Unit': 'items' },
        })
        if (r.ok) return r.json()
        ultimo = new Error(`${rotulo}+${offset}: HTTP ${r.status}`)
      } catch (e) {
        ultimo = new Error(`${rotulo}+${offset}: ${e?.message || e}`)
      }
      await new Promise((res) => setTimeout(res, 250 * (tentativa + 1)))
    }
    throw ultimo
  }
  const out = await pagina(0)
  if (out.length < PAGINA_PGRST) return out
  for (let offset = PAGINA_PGRST; ; offset += PAGINA_PGRST * ondas) {
    const onda = await Promise.all(Array.from({ length: ondas }, (_, i) => pagina(offset + i * PAGINA_PGRST)))
    let curta = false
    for (const lote of onda) {
      for (const row of lote) out.push(row)
      if (lote.length < PAGINA_PGRST) curta = true
    }
    if (curta || out.length > max) return out
  }
}

// Janela de dias das leituras do dashboard: `dias=N` (de hoje-N até hoje) ou
// `de=YYYY-MM-DD` / `ate=YYYY-MM-DD` (ate exclusivo), que o cache do navegador usa
// para buscar só o período mais antigo que ainda não tem. Devolve o trecho de
// filtro PostgREST sobre a coluna `day`.
export function filtroDias(url) {
  const iso = (d) => d.toISOString().slice(0, 10)
  const dia = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : null)
  const diasRaw = parseInt(url.searchParams.get('dias') || '', 10)
  let de = dia(url.searchParams.get('de'))
  const ate = dia(url.searchParams.get('ate'))
  if (!de && Number.isFinite(diasRaw) && diasRaw > 0) {
    // hoje = dia de São Paulo, o mesmo do cache do navegador (dashCache.isoHoje)
    const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
    const d = new Date(hoje + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - Math.min(diasRaw, 3650)); de = iso(d)
  }
  return { de, ate, qs: (de ? `&day=gte.${de}` : '') + (ate ? `&day=lt.${ate}` : '') }
}
