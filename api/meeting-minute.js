import { jsonCors, preflight, sb, msg } from './_http.js'
import { passosPublicos } from './_ata_publica.js'
// Edge Function pública da ata compartilhada com o cliente: só leitura, validada pelo share_token (sem JWT).
// Até 15/12/2026 o cliente também marcava ciência e assinava aqui; as assinaturas antigas continuam no banco.
export const config = { runtime: 'edge' }

const SUPABASE_URL = process.env.SUPABASE_URL
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY

const json = jsonCors

export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflight()

  if (!SUPABASE_URL || !SERVICE_KEY) {
    return json({ error: msg(req, { pt: 'Servidor não configurado.', en: 'Server not configured.' }) }, 500)
  }

  // ── GET — carrega ata pública via share_token ────────────────────────────
  if (req.method === 'GET') {
    const url   = new URL(req.url)
    const token = url.searchParams.get('token')
    if (!token) return json({ error: msg(req, { pt: 'Token inválido.', en: 'Invalid token.' }) }, 400)

    const select = encodeURIComponent(
      'id,project_id,title,meeting_date,recording_url,attendees,template,next_actions,notes,created_at,updated_at'
    )
    const { data: rows, status } = await sb(
      `/meeting_minutes?share_token=eq.${encodeURIComponent(token)}&status=eq.revisada&select=${select}`
    )
    if (status !== 200 || !Array.isArray(rows) || !rows.length) {
      return json({ error: msg(req, { pt: 'Link inválido ou expirado.', en: 'This link is invalid or has expired.' }) }, 404)
    }
    const minute = rows[0]

    // Busca o nome da empresa do projeto pra mostrar no header
    const { data: projects } = await sb(
      `/projects_v2?id=eq.${encodeURIComponent(minute.project_id)}&select=company_name`
    )
    const companyName = Array.isArray(projects) && projects[0]
      ? projects[0].company_name
      : ''

    return json({ minute: { ...minute, next_actions: passosPublicos(minute.next_actions) }, companyName })
  }

  return json({ error: msg(req, { pt: 'Método não permitido.', en: 'Method not allowed.' }) }, 405)
}
