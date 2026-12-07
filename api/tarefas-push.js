import { bearer, getUser, msg } from './_http.js'
// Serverless Function (Node) — mão de volta VertaTask → ClickUp.
// GET/POST /api/tarefas-push   (Authorization: Bearer <CRON_SECRET> ou JWT)
// Esvazia a fila tarefas_outbox (ver api/_tarefas_push_core.js). O front chama
// com debounce logo depois de cada escrita; o cron diário de tarefas-sync
// também empurra antes de puxar, como rede de segurança.
import { createClient } from '@supabase/supabase-js'
import { empurrar } from './_tarefas_push_core.js'
import { enviarNotificacoesChat } from './_notificacoes_chat.js'
import { atualizarCardsChat } from './_gworkspace_cards.js'

export const config = { maxDuration: 60 }

const envClean = (n) => String(process.env[n] || '').replace(/\\n/g, '').trim()

function somar(a, b) {
  const out = { ...a }
  for (const [k, v] of Object.entries(b)) {
    if (k === 'avisos') out.avisos = [...(a.avisos || []), ...v].slice(0, 50)
    else if (k === 'restantes' || k === 'aguardando') out[k] = v
    else if (typeof v === 'number') out[k] = (a[k] || 0) + v
  }
  return out
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: msg(req, { pt: 'Método não permitido.', en: 'Method not allowed.' }) })
  const SUPABASE_URL = process.env.SUPABASE_URL
  const SERVICE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  const TOKEN = envClean('CLICKUP_API_TOKEN')
  if (!SUPABASE_URL || !SERVICE_KEY || !TOKEN) return res.status(500).json({ error: msg(req, { pt: 'Servidor não configurado.', en: 'Server not configured.' }) })
  const t = bearer(req)
  const cron = envClean('CRON_SECRET')
  if (!(cron && t && t === cron)) { const a = await getUser(req, undefined, { restrito: true }); if (!a.ok) return res.status(401).json({ error: msg(req, { pt: 'Não autorizado.', en: 'Unauthorized.' }) }) }
  const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  try {
    // Rodadas seguidas na mesma invocação enquanto houver fila e tempo (um template pode
    // passar de 40 itens). O que sobrar volta em `restantes`: o front chama de novo.
    // O orçamento é também o prazo de cada chamada ao ClickUp (ver fazClickup); a folga até
    // os 60 s cobre a chamada em curso e as gravações no Supabase.
    const inicio = Date.now()
    const ORCAMENTO = 45_000
    // notificações que a escrita gerou (comentário, menção, responsável) vão ao Google Chat junto com o push,
    // sem esperar a fila do ClickUp
    const envioChat = enviarNotificacoesChat(sb).catch((e) => ({ erro: e.message }))
    // card "criou uma tarefa" do Chat acompanha a tarefa (migration 159)
    const cardsChat = atualizarCardsChat().catch((e) => ({ erro: e.message }))
    let r = await empurrar({ sb, token: TOKEN, orcamentoMs: ORCAMENTO })
    let devolvidas = r.devolvidas // item devolvido (anexo sem tempo, criação em curso): uma invocação nova resolve
    while (r.restantes > 0 && !devolvidas && Date.now() - inicio < ORCAMENTO - 10_000) {
      const r2 = await empurrar({ sb, token: TOKEN, orcamentoMs: ORCAMENTO - (Date.now() - inicio) })
      devolvidas = r2.devolvidas
      r = somar(r, r2)
    }
    const [notificacoes, cards] = await Promise.all([envioChat, cardsChat])
    return res.status(200).json({ ok: true, ...r, notificacoes, cards })
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message })
  }
}
