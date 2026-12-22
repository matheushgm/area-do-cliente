import { bearer, getUser, msg } from './_http.js'
// Serverless Function (Node) — mão de volta VertaTask → ClickUp.
// GET/POST /api/tarefas-push   (Authorization: Bearer <CRON_SECRET> ou JWT)
// Esvazia a fila tarefas_outbox (ver api/_tarefas_push_core.js). O front chama
// com debounce logo depois de cada escrita; o cron diário de tarefas-sync
// também empurra antes de puxar, como rede de segurança.
// POST /api/tarefas-push?acao=migrar-anexo { tarefa, anexo } (JWT): traz para o Storage o anexo antigo do
// ClickUp em que a pessoa clicou (o link guardado já venceu) e, em segundo plano, os outros da tarefa.
import { createClient } from '@supabase/supabase-js'
import { waitUntil } from '@vercel/functions'
import { mapAnexos, comAnexosDoClickup } from './_tarefas_clickup_map.js'
import { migrarAnexo } from './_anexos_migrar.js'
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
  // sem o token do ClickUp a fila não sai, mas as notificações e os cards do Chat continuam
  if (!SUPABASE_URL || !SERVICE_KEY) return res.status(500).json({ error: msg(req, { pt: 'Servidor não configurado.', en: 'Server not configured.' }) })
  if (req.query?.acao === 'migrar-anexo' && !TOKEN) return res.status(410).json({ ok: false, codigo: 'sumiu' })
  if (req.query?.acao === 'migrar-anexo') return migrarAoClicar(req, res, { SUPABASE_URL, SERVICE_KEY, TOKEN })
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
    let r = TOKEN ? await empurrar({ sb, token: TOKEN, orcamentoMs: ORCAMENTO }) : { semClickup: true }
    let devolvidas = r.devolvidas // item devolvido (anexo sem tempo, criação em curso): uma invocação nova resolve
    while (TOKEN && r.restantes > 0 && !devolvidas && Date.now() - inicio < ORCAMENTO - 10_000) {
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
