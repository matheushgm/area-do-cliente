import { jsonCors, preflight, sb, msg } from './_http.js'
// Edge Function pública pra Proposta Comercial preenchível pelo cliente (/proposta/:token).
// Validação SÓ pelo client_share_token (sem JWT), o mesmo da Matriz de Objeção.
// GET (carregar) + PATCH (salvar). Grava em projects_v2.proposta_comercial.
export const config = { runtime: 'edge' }

const SUPABASE_URL = process.env.SUPABASE_URL
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY

const json = jsonCors

// Os ids dos campos são chaves curtas em camelCase (src/lib/propostaComercial.js).
// Aceita só isso, texto, com limite de tamanho, pra ninguém gravar lixo pelo link público.
const ID_VALIDO = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/
function sanitizar(dados) {
  const out = {}
  if (!dados || typeof dados !== 'object') return out
  for (const [k, v] of Object.entries(dados).slice(0, 80)) {
    if (k === 'updatedAt' || !ID_VALIDO.test(k)) continue
    if (typeof v !== 'string') continue
    out[k] = v.slice(0, 8000)
  }
  return out
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflight()

  if (!SUPABASE_URL || !SERVICE_KEY) {
    return json({ error: msg(req, { pt: 'Servidor não configurado.', en: 'Server not configured.' }) }, 500)
  }

  // ── GET — carrega a proposta pelo token ──────────────────────────────────
  if (req.method === 'GET') {
    const url   = new URL(req.url)
    const token = url.searchParams.get('token')
    if (!token) return json({ error: msg(req, { pt: 'Token inválido.', en: 'Invalid token.' }) }, 400)

    const { data: projects, status } = await sb(
      `/projects_v2?client_share_token=eq.${encodeURIComponent(token)}&select=company_name,proposta_comercial`
    )
    if (status !== 200 || !Array.isArray(projects) || !projects.length) {
      return json({ error: msg(req, { pt: 'Link inválido ou expirado.', en: 'This link is invalid or has expired.' }) }, 404)
    }
    return json({
      companyName: projects[0].company_name || '',
      proposta:    projects[0].proposta_comercial || {},
    })
  }

  // ── PATCH — salva a proposta ─────────────────────────────────────────────
  if (req.method === 'PATCH') {
    let body
    try { body = await req.json() } catch { return json({ error: msg(req, { pt: 'JSON inválido.', en: 'Invalid JSON.' }) }, 400) }

    const { token, proposta } = body || {}
    if (!token || !proposta) return json({ error: msg(req, { pt: 'Dados incompletos.', en: 'Missing data.' }) }, 400)

    const { data: projects } = await sb(
      `/projects_v2?client_share_token=eq.${encodeURIComponent(token)}&select=id`
    )
    if (!Array.isArray(projects) || !projects.length) {
      return json({ error: msg(req, { pt: 'Token inválido.', en: 'Invalid token.' }) }, 404)
    }
    const pid = projects[0].id

    const { status, data } = await sb(
      `/projects_v2?id=eq.${encodeURIComponent(pid)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          proposta_comercial: { ...sanitizar(proposta), updatedAt: new Date().toISOString() },
        }),
      }
    )
    if (status >= 400) return json({ error: msg(req, { pt: 'Erro ao salvar.', en: 'Error saving.' }), detail: data }, 500)

    return json({ success: true })
  }

  return json({ error: msg(req, { pt: 'Método não permitido.', en: 'Method not allowed.' }) }, 405)
}
