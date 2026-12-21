import { getUser, json, msg } from './_http.js'
import { sincronizarAgendas } from './_agenda.js'
// Edge Function: reuniões do Google Agenda do time para o VertaTask (api/_agenda.js, migration 186).
// GET  /api/agenda   (Authorization: Bearer <CRON_SECRET>): lê a agenda de todo o time. Chamada pelo pg_cron do
//      Supabase a cada 15 min em horário comercial (migration 187), porque o cron da Vercel no Hobby é diário.
// POST /api/agenda { pessoas?: [profileId] }   (Authorization: Bearer <JWT>): a tela pede ao abrir. Lê só quem
//      não foi lido nos últimos LEITURA_MIN minutos (sem `pessoas`, o time todo). A tela lê o resultado do banco.

export const config = { runtime: 'edge' }

const LEITURA_MIN = 10
const uuid = /^[0-9a-f-]{36}$/i

export default async function handler(req) {
  if (req.method === 'GET') {
    const segredo = String(process.env.CRON_SECRET || '').trim().replace(/\\n$/, '')
    const token = String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
    if (!segredo || token !== segredo) return json({ error: 'Não autorizado.' }, 401)
    try {
      const r = await sincronizarAgendas()
      console.log('[agenda]', JSON.stringify({ lidas: r.lidas, erros: r.pessoas.filter((p) => !p.ok).map((p) => `${p.nome}: ${p.erro}`) }))
      return json({ ok: true, ...r })
    } catch (e) {
      console.error('[agenda]', e)
      return json({ error: e.message }, 500)
    }
  }
  if (req.method !== 'POST') return json({ error: msg(req, { pt: 'Método não permitido.', en: 'Method not allowed.' }) }, 405)

  const auth = await getUser(req)
  if (!auth.ok) return json({ error: auth.message }, 401)
  let body = {}
  try { body = await req.json() } catch { /* corpo vazio = o time todo */ }
  const ids = Array.isArray(body?.pessoas) ? body.pessoas.filter((x) => uuid.test(String(x))).slice(0, 50) : null
  try {
    const r = await sincronizarAgendas({ ids: ids?.length ? ids : null, desde: LEITURA_MIN * 60e3 })
    return json({ ok: true, lidas: r.lidas, puladas: r.puladas, erros: r.pessoas.filter((p) => !p.ok).length })
  } catch (e) {
    console.error('[agenda] tela', e)
    return json({ error: msg(req, { pt: 'Não foi possível ler as agendas agora.', en: 'Could not read the calendars right now.' }) }, 502)
  }
}
