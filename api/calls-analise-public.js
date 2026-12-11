// Análise de calls de vendas no portal do cliente (/portal/:projectId, módulo `calls`).
// Plano: docs/PLANO-analise-calls-portal.md. Aceita a sessão do portal (Authorization: Bearer
// <token de api/portal.js>; `view` lista e abre, `edit` também analisa e apaga) e o JWT do time
// (admin ou squad do projeto; também analisa e apaga desde 11/12/2026), via acessoCalls. O teto diário
// conta as análises do time junto com as do cliente.
//
//   POST { action: 'list',     projectId }                  → { analises: [...] (sem a transcrição), teto, metodologias: [{ id, nome, tipo }] }
//   POST { action: 'get',      projectId, id }              → { analise }
//   POST { action: 'apagar',   projectId, id }              → { ok: true }  (remove de vez, D8)
//   POST { action: 'limite',   projectId, teto }            → { ok: true }  (só o time; 0 a 100, 0 pausa; calls_config)
//   POST { action: 'zerar',    projectId }                  → { ok: true }  (só o time; o consumo de hoje volta a 0)
//   POST { action: 'analisar', projectId, titulo, tipo, metodologiaId?, vendedor?, prospect?, dataCall?, contexto?, transcricao }
//        → 202 { id }  (a linha nasce `processing`; a tela consulta `get` até virar completed/failed)
//
// A análise leva de 15 s a 2 min e não depende da aba: a função responde na hora e continua
// em segundo plano (waitUntil, no limite de maxDuration). Por isso roda em Node com Fluid
// compute (300 s), não na edge. O prompt é montado só no servidor (api/_calls_prompt.js).
import { waitUntil } from '@vercel/functions'
import { json, msg, idiomaDe, preflight, sb } from './_http.js'
import { acessoCalls } from './_portal_auth.js'
import { claudeJson } from './_claude_json.js'
import { criteriosParaAnalise, serveParaTipo } from './_calls_metodologia.js'
import { METODOLOGIAS_PADRAO, PADRAO_POR_TIPO, metodologiaPadrao } from '../src/lib/callsMetodologiasPadrao.js'
import {
  MODELO_CALLS, TETO_DIARIO, TRANSCRICAO_MAX, TRANSCRICAO_MIN,
  inicioDoDiaSP, montarPrompt, normalizar, schemaSaida,
} from './_calls_prompt.js'

export const config = { maxDuration: 300 }

// Linha em `processing` há mais que isso morreu (a função passou do maxDuration ou caiu).
// shortcut: marcada como falha só na leitura, sem gravar; se virar incômodo, um cron limpa.
const PROCESSANDO_MAX_MS = 10 * 60 * 1000
// As metodologias padrão (src/lib/callsMetodologiasPadrao.js) aparecem para todo projeto, antes das dele.
const PADROES_LISTA = METODOLOGIAS_PADRAO.map(({ id, nome, tipo }) => ({ id, nome, tipo, padrao: true }))
const COLS_LISTA = 'id,titulo,tipo,vendedor,prospect,data_call,overall_score,score_label,status,erro,created_at,concluido_at,metodologia_nome'
const COLS_DETALHE = `${COLS_LISTA},metodologia_id,contexto,transcricao,criterios,resumo,scores,feedback,modelo`

const erro = (mensagem, status) => json({ error: mensagem }, status)
const texto = (v, max) => String(v ?? '').trim().slice(0, max)
const uuid = (v) => /^[0-9a-f-]{36}$/i.test(String(v || ''))

function comStatusReal(row) {
  if (row.status === 'processing' && Date.now() - new Date(row.created_at).getTime() > PROCESSANDO_MAX_MS) {
    return { ...row, status: 'failed', erro: row.erro || 'interrompida' }
  }
  return row
}

export const OPTIONS = () => preflight()

export async function POST(req) {

  let body
  try { body = await req.json() } catch { return erro(msg(req, { pt: 'JSON inválido.', en: 'Invalid JSON.' }), 400) }
  const projectId = String(body?.projectId || '').trim()
  if (!uuid(projectId)) return erro(msg(req, { pt: 'Link incompleto.', en: 'Incomplete link.' }), 400)

  const sess = await acessoCalls(req, projectId)
  if (!sess.ok) return erro(sess.message, sess.status)
  const nivel = sess.calls
  if (!nivel) return erro(msg(req, { pt: 'Sem acesso a este módulo.', en: "You don't have access to this module." }), 403)
  const action = body?.action
  const precisaEditar = action === 'analisar' || action === 'apagar'
  if (precisaEditar && nivel !== 'edit') {
    return erro(msg(req, { pt: 'Sua chave só permite ver as análises.', en: 'Your key only allows viewing analyses.' }), 403)
  }
  const pid = encodeURIComponent(projectId)

  if (action === 'limite' || action === 'zerar') {
    if (!sess.time) return erro(msg(req, { pt: 'Só o time configura o limite.', en: 'Only the team can set the limit.' }), 403)
    const linha = { project_id: projectId, atualizado_por: sess.autorNome || sess.autor, updated_at: new Date().toISOString() }
    if (action === 'limite') {
      const teto = Number(body?.teto)
      if (!Number.isInteger(teto) || teto < 0 || teto > 100) return erro(msg(req, { pt: 'O limite vai de 0 a 100.', en: 'The limit must be between 0 and 100.' }), 400)
      linha.teto_diario = teto
    } else {
      linha.zerado_em = linha.updated_at
      linha.zerado_por = sess.autorNome || sess.autor
    }
    const { ok } = await sb('/calls_config?on_conflict=project_id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: JSON.stringify(linha) })
    if (!ok) return erro(msg(req, { pt: 'Erro ao salvar.', en: 'Failed to save.' }), 500)
    return json({ ok: true })
  }

  // O limite só é lido onde conta (o `get` roda a cada 3 s enquanto a análise anda).
  const cfg = action === 'list' || action === 'analisar' ? await configDoProjeto(pid) : undefined
  if (cfg === null) return erro(msg(req, { pt: 'Erro ao carregar o limite.', en: 'Failed to load the limit.' }), 500)

  if (action === 'list') {
    const [{ data, ok }, { data: mets }, usadas] = await Promise.all([
      sb(`/calls_analises?project_id=eq.${pid}&select=${COLS_LISTA}&order=created_at.desc&limit=500`),
      sb(`/calls_metodologias?project_id=eq.${pid}&select=id,nome,tipo&order=nome.asc`),
      usadasHoje(pid, cfg),
    ])
    if (!ok) return erro(msg(req, { pt: 'Erro ao carregar as análises.', en: 'Failed to load analyses.' }), 500)
    const zeradoHoje = cfg.zeradoEm && new Date(cfg.zeradoEm) > new Date(inicioDoDiaSP()) ? { em: cfg.zeradoEm, por: cfg.zeradoPor } : null
    return json({ analises: data.map(comStatusReal), teto: cfg.teto, usadasHoje: usadas, zerado: zeradoHoje, gestao: !!sess.time, metodologias: [...PADROES_LISTA, ...(Array.isArray(mets) ? mets : [])] })
  }

  if (action === 'get' || action === 'apagar') {
    if (!uuid(body?.id)) return erro(msg(req, { pt: 'Análise inválida.', en: 'Invalid analysis.' }), 400)
    const filtro = `id=eq.${encodeURIComponent(body.id)}&project_id=eq.${pid}`
    if (action === 'apagar') {
      const { data, ok } = await sb(`/calls_analises?${filtro}&select=id`, { method: 'DELETE' })
      if (!ok) return erro(msg(req, { pt: 'Erro ao apagar.', en: 'Failed to delete.' }), 500)
      if (!data.length) return erro(msg(req, { pt: 'Análise não encontrada.', en: 'Analysis not found.' }), 404)
      return json({ ok: true })
    }
    const { data, ok } = await sb(`/calls_analises?${filtro}&select=${COLS_DETALHE}&limit=1`)
    if (!ok) return erro(msg(req, { pt: 'Erro ao carregar a análise.', en: 'Failed to load the analysis.' }), 500)
    if (!data.length) return erro(msg(req, { pt: 'Análise não encontrada.', en: 'Analysis not found.' }), 404)
    return json({ analise: comStatusReal(data[0]) })
  }

  if (action === 'analisar') return analisar(req, body, sess, projectId, cfg)

  return erro(msg(req, { pt: 'Ação desconhecida.', en: 'Unknown action.' }), 400)
}

async function analisar(req, body, sess, projectId, cfg) {
  if (cfg.teto === 0) {
    return erro(msg(req, { pt: 'As análises estão pausadas para este cliente.', en: 'Analyses are paused for this client.' }), 429)
  }
  if (!process.env.ANTHROPIC_API_KEY) return erro(msg(req, { pt: 'IA não configurada no servidor.', en: 'AI is not configured on the server.' }), 500)

  const tipo = body?.tipo === 'closer' ? 'closer' : body?.tipo === 'sdr' ? 'sdr' : null
  const titulo = texto(body?.titulo, 200)
  const transcricao = String(body?.transcricao ?? '').trim()
  const dataCall = /^\d{4}-\d{2}-\d{2}$/.test(body?.dataCall || '') ? body.dataCall : null
  if (!tipo) return erro(msg(req, { pt: 'Escolha o tipo da call (SDR ou Closer).', en: 'Choose the call type (SDR or Closer).' }), 400)
  if (!titulo) return erro(msg(req, { pt: 'Dê um título para a call.', en: 'Give the call a title.' }), 400)
  if (transcricao.length < TRANSCRICAO_MIN) {
    return erro(msg(req, { pt: 'A transcrição está curta demais para analisar.', en: 'The transcript is too short to analyze.' }), 400)
  }
  if (transcricao.length > TRANSCRICAO_MAX) {
    return erro(msg(req, {
      pt: `A transcrição passa de ${TRANSCRICAO_MAX.toLocaleString('pt-BR')} caracteres. Envie um trecho menor.`,
      en: `The transcript is over ${TRANSCRICAO_MAX.toLocaleString('en-US')} characters. Send a shorter part.`,
    }), 413)
  }

  const pid = encodeURIComponent(projectId)

  // Metodologia do projeto (Fase 3), uma das padrão ou, sem escolha, a padrão do tipo.
  let metodologia = body?.metodologiaId ? metodologiaPadrao(body.metodologiaId) : PADRAO_POR_TIPO[tipo]
  if (!metodologia && uuid(body?.metodologiaId)) {
    const { data: mets } = await sb(`/calls_metodologias?id=eq.${encodeURIComponent(body.metodologiaId)}&project_id=eq.${pid}&select=id,nome,descricao,tipo,criterios&limit=1`)
    metodologia = Array.isArray(mets) ? mets[0] : null
  }
  if (!metodologia || !serveParaTipo(metodologia, tipo) || !metodologia.criterios?.length) {
    return erro(msg(req, { pt: 'Metodologia não encontrada para este tipo de call.', en: 'Methodology not found for this call type.' }), 400)
  }
  const criterios = criteriosParaAnalise(metodologia)

  // Grava antes de contar: duas análises ao mesmo tempo não passam juntas do teto (no pior caso
  // as duas desistem). O teto é por cliente, somando todas as chaves (D7); falha não conta.
  const { data: criada, ok: gravou } = await sb('/calls_analises', {
    method: 'POST',
    body: JSON.stringify({
      project_id: projectId,
      share_id: sess.shareId,
      criado_por: sess.autor,
      titulo,
      tipo,
      vendedor: texto(body?.vendedor, 120) || null,
      prospect: texto(body?.prospect, 200) || null,
      data_call: dataCall,
      contexto: texto(body?.contexto, 4000) || null,
      transcricao,
      criterios: criterios.map(({ nome, peso }) => ({ nome, peso })),
      metodologia_id: metodologia.padrao ? null : metodologia.id, // a padrão não é linha do banco
      metodologia_nome: metodologia.nome,
      modelo: MODELO_CALLS,
    }),
  })
  if (!gravou || !criada?.[0]?.id) return erro(msg(req, { pt: 'Erro ao iniciar a análise.', en: 'Failed to start the analysis.' }), 500)
  const id = criada[0].id

  // O uso fica em calls_uso (migration 174), que apagar a análise não toca: senão apagar liberava o teto.
  const { ok: registrou } = await sb('/calls_uso', { method: 'POST', prefer: 'return=minimal', body: JSON.stringify({ analise_id: id, project_id: projectId }) })
  const usadas = registrou ? await usadasHoje(pid, cfg) : null
  if (usadas === null || usadas > cfg.teto) {
    await Promise.all([
      sb(`/calls_analises?id=eq.${id}`, { method: 'DELETE', prefer: 'return=minimal' }),
      sb(`/calls_uso?analise_id=eq.${id}`, { method: 'DELETE', prefer: 'return=minimal' }),
    ])
    if (usadas === null) return erro(msg(req, { pt: 'Erro ao iniciar a análise.', en: 'Failed to start the analysis.' }), 500)
    return erro(msg(req, {
      pt: `Limite de ${cfg.teto} análises por dia atingido. Tente de novo amanhã.`,
      en: `Daily limit of ${cfg.teto} analyses reached. Try again tomorrow.`,
    }), 429)
  }

  const { system, user } = montarPrompt({
    tipo, transcricao, contexto: texto(body?.contexto, 4000), criterios, idioma: idiomaDe(req),
    metodologia: metodologia ? [metodologia.nome, metodologia.descricao].filter(Boolean).join(' — ') : undefined,
  })
  waitUntil(processar(id, criterios, system, user))
  return json({ id }, 202)
}

// Limite do cliente (calls_config, migration 175; sem linha = TETO_DIARIO) e o último "zerar"; null se falhar.
async function configDoProjeto(pid) {
  const { data, ok } = await sb(`/calls_config?project_id=eq.${pid}&select=teto_diario,zerado_em,zerado_por&limit=1`)
  if (!ok) return null
  const c = Array.isArray(data) ? data[0] : null
  return { teto: Number.isInteger(c?.teto_diario) ? c.teto_diario : TETO_DIARIO, zeradoEm: c?.zerado_em || null, zeradoPor: c?.zerado_por || null }
}

// Análises que contam no teto hoje (dia de São Paulo, ou desde o último "zerar" de hoje); null se a leitura falhar.
async function usadasHoje(pid, cfg) {
  const inicio = inicioDoDiaSP()
  const desde = cfg.zeradoEm && new Date(cfg.zeradoEm) > new Date(inicio) ? cfg.zeradoEm : inicio
  const { data, ok } = await sb(`/calls_uso?project_id=eq.${pid}&created_at=gte.${encodeURIComponent(desde)}&falhou=eq.false&select=analise_id`)
  return ok && Array.isArray(data) ? data.length : null
}

// Chama a IA, normaliza e grava o resultado (ou a falha) na linha. Roda depois da resposta.
async function processar(id, criterios, system, user) {
  const linha = `/calls_analises?id=eq.${id}`
  const falhar = (codigo) => Promise.all([
    sb(linha, {
      method: 'PATCH', prefer: 'return=minimal',
      body: JSON.stringify({ status: 'failed', erro: codigo, concluido_at: new Date().toISOString() }),
    }),
    sb(`/calls_uso?analise_id=eq.${id}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ falhou: true }) }),
  ])
  try {
    const resp = await claudeJson({ model: MODELO_CALLS, system, user, schema: schemaSaida(criterios) })
    if (!resp.ok) return void await falhar(resp.codigo)
    const saida = resp.texto

    let res
    try { res = normalizar(saida, criterios) } catch (e) {
      console.error('[calls-analise] normalizar', e.message, `${saida.length} caracteres`) // sem o texto: traz dados da call
      return void await falhar(e.message)
    }
    const { ok } = await sb(linha, {
      method: 'PATCH', prefer: 'return=minimal',
      body: JSON.stringify({
        status: 'completed',
        overall_score: res.overall,
        score_label: res.rotulo,
        resumo: res.resumo,
        scores: res.notas,
        feedback: res.feedback,
        concluido_at: new Date().toISOString(),
      }),
    })
    if (!ok) await falhar('gravar')
  } catch (e) {
    console.error('[calls-analise]', e?.message || e)
    await falhar('excecao').catch(() => {})
  }
}
