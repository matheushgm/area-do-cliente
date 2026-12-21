import { getUser, json, jsonErr, msg } from './_http.js'
// Edge Function — integração com ClickUp.
// POST /api/clickup com body { action: 'list_workspace_members' }: membros do workspace do
// ClickUp (id, nome, e-mail) para o mapeamento na gestão de usuários. A antiga
// 'create_client_folder' saiu em 21/12/2026: o cliente novo nasce no VertaTask
// (src/lib/onboardingVertaTask.js) e a pasta vai ao ClickUp pela fila do push.
//
// Variáveis de ambiente esperadas (servidor):
//   CLICKUP_API_TOKEN, CLICKUP_TEAM_ID (default: 9009170774)
//   SUPABASE_URL + SUPABASE_ANON_KEY — para validar JWT do caller
export const config = { runtime: 'edge' }

const CLICKUP_BASE       = 'https://api.clickup.com/api/v2'
const DEFAULT_TEAM       = '9009170774'

// As variáveis CLICKUP_* na Vercel foram salvas com uma quebra de linha colada
// no valor ("9009170774\n"): sem limpar, a URL vira /team/9009170774\n → 404.
function envClean(name) {
  return String(process.env[name] || '').replace(/\\n/g, '').trim()
}

const jsonOk = (data) => json(data)

// Helper para chamar ClickUp API com tratamento de erro padronizado.
async function clickup(method, path, token, body) {
  const res = await fetch(`${CLICKUP_BASE}${path}`, {
    method,
    headers: {
      Authorization: token,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let json
  try { json = text ? JSON.parse(text) : null } catch { json = null }
  if (!res.ok) {
    const err = new Error(`ClickUp ${method} ${path} falhou: ${res.status}`)
    err.status = res.status
    err.body   = json || text
    throw err
  }
  return json
}

export default async function handler(req) {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  // ── Validar JWT do caller ──────────────────────────────────────────────────
  const SUPABASE_URL  = process.env.SUPABASE_URL
  const SUPABASE_ANON = process.env.SUPABASE_ANON_KEY
  if (!SUPABASE_URL || !SUPABASE_ANON) {
    return jsonErr(msg(req, { pt: 'Servidor não configurado.', en: 'Server not configured.' }), 500)
  }
  const auth = await getUser(req)
  if (!auth.ok) return jsonErr(auth.message, 401)

  // ── Configuração de ambiente ───────────────────────────────────────────────
  const token       = envClean('CLICKUP_API_TOKEN')
  if (!token) return jsonErr(msg(req, { pt: 'CLICKUP_API_TOKEN não configurado.', en: 'CLICKUP_API_TOKEN is not configured.' }), 500)

  // ── Parse do body ──────────────────────────────────────────────────────────
  let body
  try { body = await req.json() }
  catch { return jsonErr(msg(req, { pt: 'Body inválido.', en: 'Invalid body.' }), 400) }

  const action = body?.action

  // ── Action: list_workspace_members ─────────────────────────────────────────
  // Retorna lista de usuários do ClickUp (id + name + email) para popular o
  // dropdown de mapeamento na página de gestão de usuários.
  if (action === 'list_workspace_members') {
    const teamId = envClean('CLICKUP_TEAM_ID') || DEFAULT_TEAM
    try {
      const res = await clickup('GET', `/team/${teamId}`, token)
      const members = (res?.team?.members || []).map((m) => ({
        id: Number(m?.user?.id),
        name: m?.user?.username || m?.user?.email || `User ${m?.user?.id}`,
        email: m?.user?.email || null,
      })).filter((m) => Number.isFinite(m.id))
      return jsonOk({ members })
    } catch (e) {
      return jsonErr(e?.message || msg(req, { pt: 'Erro ao listar membros', en: 'Failed to list members' }), e?.status >= 400 ? e.status : 502, { detail: e?.body })
    }
  }

  return jsonErr(msg(req, { pt: 'Ação não suportada.', en: 'Unsupported action.' }), 400)
}
