import { bearer, getUser, msg } from './_http.js'
// Serverless Function (Node) — chamada pelo front logo depois de cada escrita do VertaTask.
// GET/POST /api/tarefas-push   (Authorization: Bearer <CRON_SECRET> ou JWT)
// Manda ao Google Chat as notificações e os cards que a escrita gerou. Até 22/12/2026 também
// esvaziava a fila do ClickUp (api/_tarefas_push_core.js); o ClickUp foi desligado e a fila não
// recebe mais nada (migration 186).
// POST /api/tarefas-push?acao=migrar-anexo { tarefa, anexo } (JWT): traz para o Storage o anexo antigo do
// ClickUp em que a pessoa clicou (o link guardado já venceu) e, em segundo plano, os outros da tarefa.
import { createClient } from '@supabase/supabase-js'
import { waitUntil } from '@vercel/functions'
import { mapAnexos, comAnexosDoClickup } from './_tarefas_clickup_map.js'
import { migrarAnexo } from './_anexos_migrar.js'
import { enviarNotificacoesChat } from './_notificacoes_chat.js'
import { atualizarCardsChat } from './_gworkspace_cards.js'

export const config = { maxDuration: 60 }

const envClean = (n) => String(process.env[n] || '').replace(/\\n/g, '').trim()

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: msg(req, { pt: 'Método não permitido.', en: 'Method not allowed.' }) })
  const SUPABASE_URL = process.env.SUPABASE_URL
  const SERVICE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  const TOKEN = envClean('CLICKUP_API_TOKEN')
  if (!SUPABASE_URL || !SERVICE_KEY) return res.status(500).json({ error: msg(req, { pt: 'Servidor não configurado.', en: 'Server not configured.' }) })
  if (req.query?.acao === 'migrar-anexo' && !TOKEN) return res.status(410).json({ ok: false, codigo: 'sumiu' })
  if (req.query?.acao === 'migrar-anexo') return migrarAoClicar(req, res, { SUPABASE_URL, SERVICE_KEY, TOKEN })
  const t = bearer(req)
  const cron = envClean('CRON_SECRET')
  if (!(cron && t && t === cron)) { const a = await getUser(req, undefined, { restrito: true }); if (!a.ok) return res.status(401).json({ error: msg(req, { pt: 'Não autorizado.', en: 'Unauthorized.' }) }) }
  const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  const [notificacoes, cards] = await Promise.all([
    enviarNotificacoesChat(sb).catch((e) => ({ erro: e.message })),
    atualizarCardsChat().catch((e) => ({ erro: e.message })), // card "criou uma tarefa" (migration 159)
  ])
  return res.status(200).json({ ok: true, notificacoes, cards })
}

// Códigos devolvidos à tela (tarefaPainel.migrar.*): sumiu (tarefa ou anexo não está mais no ClickUp),
// grande (acima do limite do Storage), limite (ClickUp ocupado), falhou.
async function migrarAoClicar(req, res, { SUPABASE_URL, SERVICE_KEY, TOKEN }) {
  if (req.method !== 'POST') return res.status(405).json({ error: msg(req, { pt: 'Método não permitido.', en: 'Method not allowed.' }) })
  const a = await getUser(req, undefined, { restrito: true })
  if (!a.ok) return res.status(401).json({ error: a.message })
  const { tarefa, anexo } = req.body || {}
  if (!/^[0-9a-f-]{36}$/i.test(String(tarefa || '')) || !anexo) return res.status(400).json({ error: msg(req, { pt: 'Pedido inválido.', en: 'Invalid request.' }) })
  // lida com o token da pessoa: a RLS decide se ela vê a tarefa (lista pessoal de outro, usuário restrito)
  const comoPessoa = createClient(SUPABASE_URL, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${a.jwt}` } } })
  const { data: row } = await comoPessoa.from('tarefas_itens').select('id, clickup_task_id, anexos').eq('id', tarefa).maybeSingle()
  if (!row) return res.status(404).json({ error: msg(req, { pt: 'Tarefa não encontrada.', en: 'Task not found.' }) })
  const ja = (row.anexos || []).find((x) => x.path && String(x.clickup_id) === String(anexo))
  if (ja) return res.status(200).json({ ok: true, entrada: ja })
  if (!row.clickup_task_id) return res.status(410).json({ ok: false, codigo: 'sumiu' })
  const r = await fetch(`https://api.clickup.com/api/v2/task/${row.clickup_task_id}`, { headers: { Authorization: TOKEN }, signal: AbortSignal.timeout(15_000) }).catch(() => null)
  if (r?.status === 429) return res.status(429).json({ ok: false, codigo: 'limite' })
  if (r && (r.status === 404 || r.status === 401)) return res.status(410).json({ ok: false, codigo: 'sumiu' })
  if (!r?.ok) return res.status(502).json({ ok: false, codigo: 'falhou' })
  const task = await r.json()
  const pendentes = comAnexosDoClickup(row.anexos, mapAnexos(task.attachments)).filter((x) => x.source === 'clickup')
  const alvo = pendentes.find((x) => x.id === String(anexo))
  if (!alvo) return res.status(410).json({ ok: false, codigo: 'sumiu' })
  const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  let entrada
  try { entrada = await migrarAnexo({ sb, tarefaId: row.id, a: alvo }) } catch (e) {
    console.warn(`[migrar-anexo] ${row.id} ${alvo.id}: ${e.message}`)
    return res.status(e.codigo === 'grande' ? 413 : 502).json({ ok: false, codigo: e.codigo === 'grande' ? 'grande' : 'falhou' })
  }
  // os outros anexos antigos da tarefa vêm junto, depois da resposta (os links lidos agora vencem em minutos)
  const resto = pendentes.filter((x) => x !== alvo)
  if (resto.length) waitUntil((async () => {
    for (const x of resto) await migrarAnexo({ sb, tarefaId: row.id, a: x }).catch((e) => console.warn(`[migrar-anexo] ${row.id} ${x.id}: ${e.message}`))
  })())
  return res.status(200).json({ ok: true, entrada, outros: resto.length })
}
