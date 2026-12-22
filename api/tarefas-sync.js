import { bearer, getUser, msg } from './_http.js'
// Serverless Function (Node): rotina diária do VertaTask.
// GET/POST /api/tarefas-sync   (Authorization: Bearer <CRON_SECRET> ou JWT do usuário)
//
// Até 22/12/2026 era a rodada da sincronização com o ClickUp (push + leitura + saúde do webhook).
// O ClickUp foi desligado (docs/plano-saida-clickup.md): sobram a recorrência agendada e os avisos
// do Google Chat. A leitura do ClickUp continua em api/_tarefas_sync_core.js para o
// scripts/sincronizar_clickup.mjs (última leitura, consulta).
import { createClient } from '@supabase/supabase-js'
import { enviarNotificacoesChat } from './_notificacoes_chat.js'
import { atualizarCardsChat } from './_gworkspace_cards.js'

export const config = { maxDuration: 60 }

function envClean(name) {
  return String(process.env[name] || '').replace(/\\n/g, '').trim()
}

async function autorizar(req) {
  const token = bearer(req)
  const cron = envClean('CRON_SECRET')
  if (cron && token && token === cron) return { ok: true, via: 'cron' }
  const auth = await getUser(req, undefined, { restrito: true })
  if (!auth.ok) return { ok: false }
  const u = auth.user || {}
  return { ok: true, via: 'user', por: { id: u.id || null, nome: u.user_metadata?.name || u.user_metadata?.full_name || u.email || null } }
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: msg(req, { pt: 'Método não permitido.', en: 'Method not allowed.' }) })
  const SUPABASE_URL = process.env.SUPABASE_URL
  const SERVICE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!SUPABASE_URL || !SERVICE_KEY) return res.status(500).json({ error: msg(req, { pt: 'Servidor não configurado.', en: 'Server not configured.' }) })

  const auth = await autorizar(req)
  if (!auth.ok) return res.status(401).json({ error: msg(req, { pt: 'Não autorizado.', en: 'Unauthorized.' }) })

  const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  return res.status(200).json({ ok: true, via: auth.via, ...(await rotinasDoVertaTask(sb)) })
}

async function recorrenciaAgendada(sb) {
  try { const { data, error } = await sb.rpc('tarefas_recorrencia_agendada'); return error ? { erro: error.message } : data } catch (e) { return { erro: e.message } }
}
async function avisosDoChat(sb) {
  const [notificacoes, cards] = await Promise.all([
    enviarNotificacoesChat(sb).catch((e) => ({ erro: e.message })),
    atualizarCardsChat().catch((e) => ({ erro: e.message })),
  ])
  return { notificacoes, cards }
}
async function rotinasDoVertaTask(sb) {
  const recorrentes = await recorrenciaAgendada(sb)
  return { recorrentes, ...(await avisosDoChat(sb)) }
}
