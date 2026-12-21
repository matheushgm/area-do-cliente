import { getUser, idiomaDe, msg, sb, usuarioRestrito } from './_http.js'
// Serverless Function (Node) — Planejador de Atividades.
// POST /api/atividades  { action, ...payload }   (JWT do Supabase no Authorization)
//
//   action=config    → configuração mesclada (padrão do motor + atividades_config)
//   action=carga     → carga do time (sem tarefa nova): agenda projetada por
//                      pessoa para o painel de capacidade
//   action=sugerir   → lê as tarefas abertas dos responsáveis e devolve a
//                      agenda projetada + data de entrega sugerida
//   action=listas    → listas (com status) da pasta do cliente (do espelho)
//
//   action=listas    → listas da pasta do cliente no VertaTask (por projectId)
//   action=tipar     → grava o "Tipo de tarefa" numa tarefa do VertaTask e, com
//                      ele, a estimativa em horas que o tipo define
//   action=estimar   → grava a estimativa (horas) numa tarefa do VertaTask
//   action=concluidas → tarefas CONCLUÍDAS entre duas datas
//                      (relatório de entregas por colaborador e por cliente)
//   action=criar     → cria a tarefa aprovada no VertaTask (lista do cliente,
//                      responsável, datas, estimativa, tipo / departamento /
//                      dificuldade) e registra em atividades_planejadas
//
// Tudo lê e grava as tabelas tarefas_* (api/_atividades_fonte.js), sem chamar o ClickUp
// (desde 21/12/2026). As escritas vão com o JWT de quem chama: entram no histórico da tarefa
// e na outbox, e a tarefa chega ao ClickUp pelo push de sempre. `assignees` = id do perfil
// (o clickup_user_id ainda é aceito, para quem tiver uma versão antiga da tela aberta).
//
// Variáveis de ambiente (servidor):
//   SUPABASE_URL, SUPABASE_ANON_KEY (validar JWT e gravar como a pessoa)
//   SUPABASE_SECRET_KEY ou SUPABASE_SERVICE_ROLE_KEY (ler o espelho / config, gravar histórico)

import {
  DEFAULT_CONFIG,
  planejarParaPessoa,
  resumirConcluida,
  hojeISO,
  addDays,
  diffDias,
} from './_atividades_engine.js'
import { carregarMapas, resolverPessoas, abertasDe, concluidasEntre, listasDoProjeto } from './_atividades_fonte.js'

export const config = { maxDuration: 60 }

function norm(s) {
  return String(s || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

// ─── Supabase ─────────────────────────────────────────────────────────────────

async function validarJwt(req) {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) return { error: 'Servidor não configurado.', status: 500 }
  const auth = await getUser(req, undefined, { restrito: true })
  return auth.ok ? { ok: true, user: auth.user, jwt: auth.jwt } : { error: auth.message, status: 401 }
}

async function carregarConfig() {
  const { data, ok } = await sb(`/atividades_config?id=eq.global&select=config`)
  const stored = ok && Array.isArray(data) && data[0]?.config ? data[0].config : {}
  return {
    ...DEFAULT_CONFIG,
    ...stored,
    horas_por_tipo: { ...DEFAULT_CONFIG.horas_por_tipo, ...(stored.horas_por_tipo || {}) },
    horas_por_dificuldade: { ...DEFAULT_CONFIG.horas_por_dificuldade, ...(stored.horas_por_dificuldade || {}) },
    capacidade_por_pessoa: { ...(stored.capacidade_por_pessoa || {}) },
  }
}

// PostgREST como a pessoa logada (RLS, histórico e outbox veem o auth.uid()).
function comoPessoa(ctx, path, opts = {}) {
  return sb(path, { ...opts, headers: { apikey: process.env.SUPABASE_ANON_KEY, Authorization: `Bearer ${ctx.jwt}` } })
}
const erroSb = (r) => (typeof r.data === 'string' ? r.data : r.data?.message) || `Supabase ${r.status}`
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// data sem hora: meio-dia de São Paulo, como a tela do VertaTask grava (deInputDate)
const diaParaBanco = (iso) => new Date(`${iso}T12:00:00-03:00`).toISOString()
// capacidade da config: pelo perfil e, enquanto houver chave antiga, pelo clickup_user_id
const chavesCapacidade = (perfil) => [perfil.id, perfil.clickup_user_id].filter(Boolean)

// ─── Actions ──────────────────────────────────────────────────────────────────

async function actionSugerir(body) {
  const ids = (Array.isArray(body.assignees) ? body.assignees : [body.assignee]).filter((v) => v != null && v !== '')
  if (ids.length === 0) return { status: 400, error: 'Informe ao menos um responsável.' }
  const horas = body.horas != null ? Number(body.horas) : null
  if (horas != null && !(horas > 0)) return { status: 400, error: 'Horas estimadas inválidas.' }

  const cfg = await carregarConfig()
  const hoje = hojeISO()
  const naoAntesDe = /^\d{4}-\d{2}-\d{2}$/.test(body.naoAntesDe || '') ? body.naoAntesDe : null
  const dataDesejada = /^\d{4}-\d{2}-\d{2}$/.test(body.dataDesejada || '') ? body.dataDesejada : null

  const resultados = []
  const erros = []
  const mapas = await carregarMapas()
  for (const { chave, perfil, erro } of resolverPessoas(ids, mapas)) {
    if (!perfil) { erros.push({ chave, error: erro }); continue }
    try {
      const tasks = await abertasDe(perfil.id, mapas)
      resultados.push({ ...planejarParaPessoa({ chave, capacidadeChaves: chavesCapacidade(perfil), tasks, horas, naoAntesDe, dataDesejada, config: cfg, hoje }), profileId: perfil.id })
    } catch (e) {
      erros.push({ chave, profileId: perfil.id, error: e?.message || 'Falha ao ler as tarefas', code: e?.code || null })
    }
  }
  return { data: { hoje, geradoEm: new Date().toISOString(), resultados, erros, config: { capacidade_padrao_horas_dia: cfg.capacidade_padrao_horas_dia, dias_atraso_maximo: cfg.dias_atraso_maximo } } }
}

/** Carga do time para o painel de capacidade: mesma leitura, sem tarefa nova. */
async function actionCarga(body) {
  const ids = (Array.isArray(body.assignees) ? body.assignees : []).filter((v) => v != null && v !== '')
  if (ids.length === 0) return { status: 400, error: 'Informe as pessoas do time.' }
  if (ids.length > 30) return { status: 400, error: 'No máximo 30 pessoas por chamada.' }
  const cfg = await carregarConfig()
  const hoje = hojeISO()
  const pessoas = []
  const erros = []
  const mapas = await carregarMapas()
  await Promise.all(resolverPessoas(ids, mapas).map(async ({ chave, perfil, erro }) => {
    if (!perfil) { erros.push({ chave, error: erro }); return }
    try {
      const tasks = await abertasDe(perfil.id, mapas)
      pessoas.push({ ...planejarParaPessoa({ chave, capacidadeChaves: chavesCapacidade(perfil), tasks, horas: null, config: cfg, hoje, diasResumo: 10 }), profileId: perfil.id })
    } catch (e) {
      erros.push({ chave, profileId: perfil.id, error: e?.message || 'Falha ao ler as tarefas', code: e?.code || null })
    }
  }))
  return { data: { hoje, geradoEm: new Date().toISOString(), pessoas, erros, config: { capacidade_padrao_horas_dia: cfg.capacidade_padrao_horas_dia, dias_atraso_maximo: cfg.dias_atraso_maximo, horizonte_dias_uteis: cfg.horizonte_dias_uteis } } }
}

/**
 * Disponibilidade dia a dia dos responsáveis de uma tarefa nova (calendário de
 * vencimento do VertaTask): a mesma agenda da Capacidade do time, no horizonte
 * inteiro (60 dias úteis), só com os números de cada dia. Lê só o espelho.
 * `excluir` (uuid de tarefas_itens) tira da agenda a tarefa cuja data está sendo mudada.
 */
async function actionDisponibilidade(body) {
  const ids = (Array.isArray(body.assignees) ? body.assignees : []).filter((v) => v != null && v !== '')
  if (ids.length === 0) return { status: 400, error: 'Informe ao menos um responsável.' }
  if (ids.length > 8) return { status: 400, error: 'No máximo 8 pessoas por chamada.' }
  // tarefa que já existe (mudar o vencimento dela): sai da agenda, senão contaria duas vezes
  const excluir = typeof body.excluir === 'string' && body.excluir ? body.excluir : null
  const cfg = await carregarConfig()
  const hoje = hojeISO()
  const n = Number(cfg.horizonte_dias_uteis) || 60
  const pessoas = []
  const erros = []
  const mapas = await carregarMapas()
  await Promise.all(resolverPessoas(ids, mapas).map(async ({ chave, perfil, erro }) => {
    if (!perfil) { erros.push({ chave, error: erro }); return }
    try {
      const tasks = (await abertasDe(perfil.id, mapas)).filter((t) => !excluir || t.vertatask_id !== excluir)
      const p = planejarParaPessoa({ chave, capacidadeChaves: chavesCapacidade(perfil), tasks, horas: null, config: cfg, hoje, diasResumo: n })
      pessoas.push({
        chave, profileId: perfil.id, capacidadeDia: p.capacidadeDia,
        dias: p.resumo.map((d) => ({ data: d.data, capacidade: d.capacidade, carga: d.carga, livre: d.livre, tarefas: d.tarefas })),
      })
    } catch (e) {
      erros.push({ chave, profileId: perfil.id, error: e?.message || 'Falha ao ler as tarefas' })
    }
  }))
  return {
    data: {
      hoje, pessoas, erros,
      config: {
        horas_por_tipo: cfg.horas_por_tipo, horas_por_dificuldade: cfg.horas_por_dificuldade,
        horas_padrao_sem_estimativa: cfg.horas_padrao_sem_estimativa,
      },
    },
  }
}

/** Relatório de concluídas: tudo que fechou entre `desde` e `ate` (inclusive). */
async function actionConcluidas(body) {
  const hoje = hojeISO()
  const isoOk = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '')
  const ate = isoOk(body.ate) ? body.ate : hoje
  const desde = isoOk(body.desde) ? body.desde : addDays(ate, -6)
  const span = diffDias(desde, ate)
  if (span < 0) return { status: 400, error: 'Período inválido: "desde" é depois de "ate".' }
  if (span > 31) return { status: 400, error: 'Período máximo de 31 dias por chamada.' }
  const cfg = await carregarConfig()
  const mapas = await carregarMapas()
  const tasks = await concluidasEntre(desde, ate, mapas)
  const truncado = false
  // o recorte por dia (São Paulo) é feito aqui, no resumo
  const tarefas = tasks
    .map((t) => resumirConcluida(t, cfg))
    .filter((t) => t && t.dia && t.dia >= desde && t.dia <= ate)
    .sort((a, b) => (b.concluidaEm || '').localeCompare(a.concluidaEm || ''))
  return { data: { hoje, desde, ate, geradoEm: new Date().toISOString(), total: tarefas.length, truncado, tarefas } }
}

/** Grava a estimativa (horas) numa tarefa do VertaTask (edição inline das horas no painel). */
async function actionEstimar(body, ctx) {
  const taskId = String(body.taskId || '').trim()
  const horas = Number(body.horas)
  if (!UUID.test(taskId)) return { status: 400, error: 'taskId inválido.' }
  if (!(horas > 0) || horas > 200) return { status: 400, error: 'Horas inválidas (entre 0,25 e 200).' }
  const r = await comoPessoa(ctx, `/tarefas_itens?id=eq.${taskId}&select=id,estimativa_min`, { method: 'PATCH', body: JSON.stringify({ estimativa_min: Math.round(horas * 60) }) })
  if (!r.ok) throw new Error(erroSb(r))
  if (!Array.isArray(r.data) || !r.data.length) return { status: 404, error: 'Tarefa não encontrada.' }
  return { data: { ok: true, taskId, horas } }
}

/**
 * Define o "Tipo de tarefa" de uma tarefa do VertaTask. O tipo é quem define o tempo: as horas
 * configuradas para ele viram a estimativa da tarefa (a não ser que venha aplicarHoras=false).
 */
async function actionTipar(body, ctx) {
  const taskId = String(body.taskId || '').trim()
  const tipo = String(body.tipo || '').trim()
  if (!UUID.test(taskId)) return { status: 400, error: 'taskId inválido.' }
  if (!tipo) return { status: 400, error: 'Tipo de tarefa é obrigatório.' }
  const cfg = await carregarConfig()
  const key = Object.keys(cfg.horas_por_tipo || {}).find((k) => norm(k) === norm(tipo))
  const horas = key ? Number(cfg.horas_por_tipo[key]) : null
  const patch = { tipo_tarefa: key || tipo }
  if (horas > 0 && body.aplicarHoras !== false) patch.estimativa_min = Math.round(horas * 60)
  const r = await comoPessoa(ctx, `/tarefas_itens?id=eq.${taskId}&select=id,estimativa_min`, { method: 'PATCH', body: JSON.stringify(patch) })
  if (!r.ok) throw new Error(erroSb(r))
  if (!Array.isArray(r.data) || !r.data.length) return { status: 404, error: 'Tarefa não encontrada.' }
  const min = r.data[0].estimativa_min
  return { data: { ok: true, taskId, tipo: patch.tipo_tarefa, horas, time_estimate: min ? min * 60000 : null } }
}

async function actionListas(body) {
  const projectId = String(body.projectId || '').trim()
  if (!UUID.test(projectId)) return { status: 400, error: 'projectId é obrigatório.' }
  const listas = listasDoProjeto(projectId, await carregarMapas())
  // "Geral" primeiro (é a lista de operação do cliente), depois o resto
  listas.sort((a, b) => (norm(a.name) === 'geral' ? -1 : norm(b.name) === 'geral' ? 1 : 0))
  return { data: { listas } }
}

function dificuldadePorHoras(h) {
  if (h > 3) return 'Complexa'
  if (h > 1) return 'Regular'
  return 'Baixa'
}

async function actionCriar(body, ctx) {
  const listId = String(body.listId || '').trim()
  const nome = String(body.titulo || '').trim()
  const horas = Number(body.horas)
  const dueDate = body.dataEscolhida
  const responsavel = UUID.test(body.responsavelProfileId || '') ? body.responsavelProfileId : null
  if (!UUID.test(listId)) return { status: 400, error: 'Lista do cliente não informada.' }
  if (!nome) return { status: 400, error: 'Título é obrigatório.' }
  if (!(horas > 0)) return { status: 400, error: 'Horas estimadas inválidas.' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate || '')) return { status: 400, error: 'Data de entrega inválida.' }

  const [rl, rp] = await Promise.all([
    sb(`/tarefas_listas?id=eq.${listId}&select=id,statuses,arquivada,dono_id`),
    sb(`/profiles?id=eq.${ctx.user?.id}&select=name`),
  ])
  const lista = rl.ok && Array.isArray(rl.data) ? rl.data[0] : null
  if (!lista || lista.arquivada || lista.dono_id) return { status: 400, error: 'Lista do cliente não informada.' }

  // Status: "a fazer" se a lista tiver; senão o primeiro aberto
  const statuses = [...(Array.isArray(lista.statuses) ? lista.statuses : [])].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
  const st = statuses.find((s) => norm(s.key) === 'a fazer') || statuses.find((s) => s.tipo === 'open') || statuses[0] || { key: 'a fazer', tipo: 'open' }

  const descricao = [
    String(body.descricao || '').trim(),
    '',
    '---',
    `Planejado pela Área do Cliente em ${new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })} por ${ctx.user?.email || 'time'}.`,
    `Estimativa: ${horas}h. Entrega sugerida pelo sistema: ${body.dataSugerida ? fmtBR(body.dataSugerida) : 'n/d'}.`,
    body.sobrecarga ? `Atenção: data escolhida ANTES da sugerida (sobrecarga de ${body.horasExcedentes || '?'}h). Justificativa: ${body.justificativa || 'não informada'}.` : '',
  ].filter((l, i) => l !== '' || i === 1).join('\n')

  // Com data escolhida antes da sugerida, o início sugerido (dia em que o responsável fica
  // livre) cai depois dela: limita à data escolhida (o ClickUp recusa início depois do vencimento).
  const inicio = /^\d{4}-\d{2}-\d{2}$/.test(body.dataInicio || '') ? (body.dataInicio > dueDate ? dueDate : body.dataInicio) : null
  const tarefa = {
    lista_id: listId,
    titulo: nome,
    descricao,
    status: st.key,
    status_tipo: st.tipo || 'open',
    prioridade: ['urgent', 'high', 'normal', 'low'].includes(body.prioridade) ? body.prioridade : 'normal',
    responsaveis: responsavel ? [responsavel] : [],
    data_inicio: inicio ? diaParaBanco(inicio) : null,
    data_vencimento: diaParaBanco(dueDate),
    estimativa_min: Math.round(horas * 60),
    tipo_tarefa: body.tipoTarefa || null,
    dificuldade: dificuldadePorHoras(horas),
    departamento: body.departamento ? [body.departamento] : [],
    posicao: Date.now(),
    criado_por: ctx.user?.id || null,
    criador_nome: (rp.ok && rp.data?.[0]?.name) || null,
  }
  const ins = await comoPessoa(ctx, '/tarefas_itens?select=id', { method: 'POST', body: JSON.stringify(tarefa) })
  if (!ins.ok || !ins.data?.[0]?.id) throw new Error(erroSb(ins))
  const tarefaId = ins.data[0].id

  // registro no histórico (service key)
  const row = {
    project_id: body.projectId || null,
    titulo: nome,
    descricao: String(body.descricao || '').trim() || null,
    tipo_tarefa: body.tipoTarefa || null,
    departamento: body.departamento || null,
    responsavel_profile_id: responsavel,
    horas_estimadas: horas,
    prioridade: tarefa.prioridade,
    data_inicio_sugerida: body.dataInicio || null,
    data_sugerida: body.dataSugerida || null,
    data_escolhida: dueDate,
    sobrecarga: !!body.sobrecarga,
    horas_excedentes: body.horasExcedentes != null ? Number(body.horasExcedentes) : null,
    justificativa: body.justificativa || null,
    snapshot_carga: body.snapshot || null,
    tarefa_id: tarefaId,
    status: 'criada',
    created_by: ctx.user?.id || null,
  }
  const reg = await sb('/atividades_planejadas', { method: 'POST', body: JSON.stringify(row) })
  if (!reg.ok) console.warn('[atividades] falha ao gravar histórico:', reg.status, reg.data)

  return {
    data: {
      tarefaId,
      url: `/tarefas?tarefa=${tarefaId}`,
      aviso: null,
      registro: reg.ok && Array.isArray(reg.data) ? reg.data[0] : null,
    },
  }
}

function fmtBR(iso) {
  const [y, m, d] = String(iso).split('-')
  return `${d}/${m}/${y}`
}

// ─── Mensagens para a tela em inglês ─────────────────────────────────────────
// As actions devolvem o erro em português (o `aviso` também vai para
// atividades_planejadas, em português); a tradução é feita só na resposta.
const EN = {
  'Servidor não configurado.': 'Server not configured.',
  'Informe ao menos um responsável.': 'Add at least one assignee.',
  'Horas estimadas inválidas.': 'Invalid estimated hours.',
  'Informe as pessoas do time.': 'Add the team members.',
  'No máximo 30 pessoas por chamada.': 'At most 30 people per request.',
  'No máximo 8 pessoas por chamada.': 'At most 8 people per request.',
  'Período inválido: "desde" é depois de "ate".': 'Invalid range: "desde" is after "ate".',
  'Período máximo de 31 dias por chamada.': 'At most 31 days per request.',
  'taskId inválido.': 'Invalid taskId.',
  'Horas inválidas (entre 0,25 e 200).': 'Invalid hours (between 0.25 and 200).',
  'Tipo de tarefa é obrigatório.': 'Task type is required.',
  'projectId é obrigatório.': 'projectId is required.',
  'Lista do cliente não informada.': "The client's list is missing.",
  'Tarefa não encontrada.': 'Task not found.',
  'Título é obrigatório.': 'Title is required.',
  'Data de entrega inválida.': 'Invalid due date.',
  'Falha ao ler as tarefas': 'Failed to read the tasks',
  'Pessoa sem perfil na Área do Cliente.': 'This person has no profile in the app.',
}
function traduzir(req, s) {
  if (!s || typeof s !== 'string' || idiomaDe(req) !== 'en') return s
  let out = s
  for (const [pt, en] of Object.entries(EN)) out = out.split(pt).join(en)
  return out
}
// Erros por pessoa (erros[].error) e o aviso da criação, na resposta.
function traduzirDados(req, data) {
  if (!data || idiomaDe(req) !== 'en') return data
  const out = { ...data }
  if (Array.isArray(out.erros)) out.erros = out.erros.map((e) => ({ ...e, error: traduzir(req, e.error) }))
  if (out.aviso) out.aviso = traduzir(req, out.aviso)
  return out
}

// ─── Handler ─────────────────────────────────────────────────────────────────

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: { message: 'Method not allowed' } })

  const auth = await validarJwt(req)
  if (auth.error) return res.status(auth.status).json({ error: { message: traduzir(req, auth.error) } })

  // Vercel já entrega req.body parseado quando o content-type é JSON; o
  // fallback cobre o caso de vir como string (ex.: outro content-type).
  let body = req.body
  if (typeof body === 'string') { try { body = JSON.parse(body) } catch { body = null } }
  if (!body || typeof body !== 'object') body = {}
  const action = body.action

  // Usuário só VertaTask: a carga e a disponibilidade leem as tarefas de todos os clientes,
  // então ele só pega a config (o calendário da tarefa fica sem as cores de capacidade).
  if (usuarioRestrito(auth.user) && action !== 'config') {
    return res.status(403).json({ error: { message: msg(req, { pt: 'Acesso restrito ao VertaTask.', en: 'Your access is limited to VertaTask.' }) } })
  }

  if (action === 'config') {
    try {
      return res.status(200).json({ config: await carregarConfig() })
    } catch (e) {
      return res.status(502).json({ error: { message: e?.message || msg(req, { pt: 'Erro ao ler configuração', en: 'Error reading the settings' }) } })
    }
  }

  const ctx = { user: auth.user, jwt: auth.jwt }

  try {
    let out
    if (action === 'disponibilidade') out = await actionDisponibilidade(body)
    else if (action === 'sugerir') out = await actionSugerir(body)
    else if (action === 'carga') out = await actionCarga(body)
    else if (action === 'listas') out = await actionListas(body)
    else if (action === 'concluidas') out = await actionConcluidas(body)
    else if (action === 'estimar') out = await actionEstimar(body, ctx)
    else if (action === 'tipar') out = await actionTipar(body, ctx)
    else if (action === 'criar') out = await actionCriar(body, ctx)
    else return res.status(400).json({ error: { message: msg(req, { pt: 'Ação não suportada.', en: 'Unsupported action.' }) } })

    if (out.error) return res.status(out.status || 400).json({ error: { message: traduzir(req, out.error) } })
    return res.status(200).json(traduzirDados(req, out.data))
  } catch (e) {
    const status = e?.status >= 400 && e?.status < 600 ? e.status : 502
    return res.status(status).json({ error: { message: e?.message || msg(req, { pt: 'Erro ao ler as tarefas', en: 'Error reading the tasks' }) } })
  }
}
