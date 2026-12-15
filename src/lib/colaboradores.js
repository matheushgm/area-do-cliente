// Regras puras do painel de Colaboradores (/colaboradores). Recebem as linhas de tarefas_itens
// (o espelho do VertaTask), as listas e pastas, e devolvem o que a tela mostra: as tarefas de
// cada pessoa por prazo e por cliente (a daily) e a produtividade por período.
//
// A carga em horas (ocupação, saúde, dia a dia) NÃO é calculada aqui: vem do motor do módulo
// Atividades (useCargaTime), para os dois lugares mostrarem o mesmo número.
import { horasDaNova } from './capacidadeCalendario'

export const TZ = 'America/Sao_Paulo'
export const DIAS_LEITURA = 60        // concluídas lidas: cobre 30 dias + os 30 anteriores
export const SEMANAS = 8              // barrinhas de entregas por semana
export const PROXIMOS_DIAS = 7        // "Próximos" = vence até daqui a 7 dias
export const PERIODOS = [7, 14, 30]

const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })

/** Timestamp → dia (yyyy-mm-dd) em São Paulo. */
export function diaSP(v) {
  if (v == null || v === '') return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : fmtDia.format(d)
}
export function hojeSP() { return diaSP(Date.now()) }

const utc = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) }
export function somaDias(iso, n) { return new Date(utc(iso) + n * 864e5).toISOString().slice(0, 10) }
/** Dias de `a` até `b` (positivo quando b é depois). */
export function diffDias(a, b) { return Math.round((utc(b) - utc(a)) / 864e5) }
export function diaDaSemana(iso) { return new Date(utc(iso)).getUTCDay() }
/** Último dia útil antes de `iso` (segunda volta para sexta). */
export function diaUtilAnterior(iso) {
  let d = somaDias(iso, -1)
  while ([0, 6].includes(diaDaSemana(d))) d = somaDias(d, -1)
  return d
}

// O perfil "Cliente" recebe as tarefas que dependem do cliente: aparece no painel, mas não
// entra nos números do time nem no ranking de produtividade.
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
export function ehExterno(membro) { return norm(membro?.nome ?? membro?.name) === 'cliente' }

// ─── Cliente de cada tarefa ─────────────────────────────────────────────────

/**
 * Devolve `clienteDe(lista_id)`: o cliente da tarefa (pasta → projeto) ou `null` quando a
 * tarefa não deve aparecer (lista pessoal, lista ou pasta arquivada, lista que sumiu).
 */
export function mapaDeClientes({ listas = [], pastas = [], projetos = [] }) {
  const pastaDe = new Map(pastas.map((p) => [p.id, p]))
  const projetoDe = new Map(projetos.map((p) => [p.id, p]))
  const porLista = new Map()
  for (const l of listas) {
    if (l.arquivada || l.dono_id) { porLista.set(l.id, null); continue }
    const pasta = l.pasta_id ? pastaDe.get(l.pasta_id) : null
    if (pasta?.arquivada) { porLista.set(l.id, null); continue }
    const projeto = pasta?.project_id ? projetoDe.get(pasta.project_id) : null
    if (projeto) {
      porLista.set(l.id, { chave: projeto.id, nome: projeto.company_name || projeto.companyName || pasta.nome, projectId: projeto.id, squad: projeto.squad || null })
    } else if (pasta) {
      porLista.set(l.id, { chave: `pasta:${pasta.id}`, nome: pasta.nome, projectId: null, squad: null })
    } else {
      porLista.set(l.id, { chave: `lista:${l.id}`, nome: l.nome, projectId: null, squad: null })
    }
  }
  return (listaId) => porLista.get(listaId) || null
}

// ─── Filtro por squad ───────────────────────────────────────────────────────
// O squad é do CLIENTE (`projects_v2.squad`). Filtrar por squad = ver só as tarefas dos clientes
// daquele squad e as pessoas que o atendem. `SEM_SQUAD` = clientes sem squad e listas internas.
export const SEM_SQUAD = 'sem'

/** Squads da operação (sem os de teste), em ordem alfabética. */
export function squadsAtivos(squads = []) {
  return squads.filter((s) => !s.isTest && !s.is_test).sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR'))
}

/** Tarefas dos clientes do squad. `squad` vazio = todas. */
export function filtrarPorSquad(tarefas, squad) {
  if (!squad) return tarefas
  return tarefas.filter((t) => (squad === SEM_SQUAD ? !t.cliente.squad : t.cliente.squad === squad))
}

/** Quem atende o squad: os membros dele e os responsáveis por departamento. */
export function pessoasDoSquad(squad) {
  const ids = new Set()
  for (const m of squad?.members || []) if (m?.profile_id) ids.add(m.profile_id)
  for (const pid of Object.values(squad?.department_assignments || squad?.departmentAssignments || {})) if (pid) ids.add(pid)
  return ids
}

// ─── Tarefas ────────────────────────────────────────────────────────────────

/** Linha de tarefas_itens → o formato da tela. `null` = tarefa fora do painel. */
export function normalizar(row, { clienteDe, config }) {
  const cliente = clienteDe(row.lista_id)
  if (!cliente) return null
  const { horas, origem } = horasDaNova(row, config || {})
  return {
    id: row.id,
    titulo: row.titulo || '',
    status: row.status || '',
    fechada: row.status_tipo === 'closed',
    prioridade: row.prioridade || null,
    responsaveis: row.responsaveis || [],
    venc: diaSP(row.data_vencimento),
    concl: diaSP(row.data_conclusao),
    criada: diaSP(row.created_at),
    horas,
    estimada: origem === 'estimativa',
    tipo: row.tipo_tarefa || null,
    subtarefa: !!row.parent_id,
    cliente,
  }
}

/** Onde a tarefa aberta cai na daily. */
export function faixaDe(t, hoje) {
  if (!t.venc) return 'semData'
  if (t.venc < hoje) return 'atrasadas'
  if (t.venc === hoje) return 'hoje'
  return diffDias(hoje, t.venc) <= PROXIMOS_DIAS ? 'proximos' : 'depois'
}

const PESO_PRIORIDADE = { urgent: 0, high: 1, normal: 2, low: 3 }
const porPrazo = (a, b) => (a.venc || '9999').localeCompare(b.venc || '9999')
  || (PESO_PRIORIDADE[a.prioridade] ?? 2) - (PESO_PRIORIDADE[b.prioridade] ?? 2)
  || a.titulo.localeCompare(b.titulo, 'pt-BR')

export const FAIXAS = ['atrasadas', 'hoje', 'proximos', 'depois', 'semData']
const faixasVazias = () => ({ atrasadas: [], hoje: [], proximos: [], depois: [], semData: [] })

/** Tarefas abertas de cada pessoa, separadas por prazo. Map id do perfil → faixas. */
export function abertasPorPessoa(abertas, hoje) {
  const out = new Map()
  for (const t of abertas) {
    const faixa = faixaDe(t, hoje)
    for (const pid of t.responsaveis) {
      if (!out.has(pid)) out.set(pid, faixasVazias())
      out.get(pid)[faixa].push(t)
    }
  }
  for (const f of out.values()) for (const k of FAIXAS) f[k].sort(porPrazo)
  return out
}
export function faixasDe(mapa, pessoaId) { return mapa.get(pessoaId) || faixasVazias() }

const somaHoras = (arr) => Math.round(arr.reduce((s, t) => s + (t.horas || 0), 0) * 10) / 10

/** Agrupa uma lista de tarefas por cliente, do cliente com mais tarefas para o com menos. */
export function agruparPorCliente(tarefas) {
  const m = new Map()
  for (const t of tarefas) {
    if (!m.has(t.cliente.chave)) m.set(t.cliente.chave, { cliente: t.cliente, tarefas: [] })
    m.get(t.cliente.chave).tarefas.push(t)
  }
  return [...m.values()]
    .map((g) => ({ ...g, horas: somaHoras(g.tarefas) }))
    .sort((a, b) => b.tarefas.length - a.tarefas.length || a.cliente.nome.localeCompare(b.cliente.nome, 'pt-BR'))
}

/** Clientes de uma pessoa, com quantas tarefas em cada faixa (os chips de filtro do perfil). */
export function clientesDaPessoa(faixas) {
  const m = new Map()
  for (const k of FAIXAS) {
    for (const t of faixas[k]) {
      if (!m.has(t.cliente.chave)) m.set(t.cliente.chave, { cliente: t.cliente, total: 0, atrasadas: 0, hoje: 0 })
      const c = m.get(t.cliente.chave)
      c.total += 1
      if (k === 'atrasadas') c.atrasadas += 1
      if (k === 'hoje') c.hoje += 1
    }
  }
  return [...m.values()].sort((a, b) => b.atrasadas - a.atrasadas || b.total - a.total || a.cliente.nome.localeCompare(b.cliente.nome, 'pt-BR'))
}

/** Onde o time está com tarefa aberta: por cliente, com atrasadas, horas e quem atende. */
export function cargaPorCliente(abertas, hoje, { ignorar = new Set() } = {}) {
  const m = new Map()
  for (const t of abertas) {
    const quem = t.responsaveis.filter((id) => !ignorar.has(id))
    if (!quem.length) continue
    if (!m.has(t.cliente.chave)) m.set(t.cliente.chave, { cliente: t.cliente, tarefas: 0, atrasadas: 0, horas: 0, pessoas: new Set() })
    const c = m.get(t.cliente.chave)
    c.tarefas += 1
    c.horas += t.horas || 0
    if (t.venc && t.venc < hoje) c.atrasadas += 1
    for (const id of quem) c.pessoas.add(id)
  }
  return [...m.values()]
    .map((c) => ({ ...c, horas: Math.round(c.horas * 10) / 10, pessoas: [...c.pessoas] }))
    .sort((a, b) => b.tarefas - a.tarefas || a.cliente.nome.localeCompare(b.cliente.nome, 'pt-BR'))
}

// ─── Produtividade ──────────────────────────────────────────────────────────

const mediana = (arr) => {
  if (!arr.length) return null
  const s = [...arr].sort((a, b) => a - b)
  const i = Math.floor(s.length / 2)
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2
}

function resumo(tarefas, anteriores) {
  const comPrazo = tarefas.filter((t) => t.venc)
  const noPrazo = comPrazo.filter((t) => t.concl <= t.venc).length
  const ciclos = tarefas.filter((t) => t.criada).map((t) => Math.max(0, diffDias(t.criada, t.concl)))
  const entregues = tarefas.length
  const anterior = anteriores.length
  return {
    entregues,
    anterior,
    // variação contra o período anterior; sem base de comparação fica null
    variacao: anterior > 0 ? (entregues - anterior) / anterior : null,
    horas: somaHoras(tarefas),
    comPrazo: comPrazo.length,
    noPrazo,
    pctNoPrazo: comPrazo.length ? noPrazo / comPrazo.length : null,
    ciclo: mediana(ciclos),
  }
}

/** Entregas em cada uma das últimas `SEMANAS` janelas de 7 dias (a última termina hoje). */
function porSemana(tarefas, hoje) {
  const out = new Array(SEMANAS).fill(0)
  for (const t of tarefas) {
    const atras = diffDias(t.concl, hoje)
    if (atras < 0) continue
    const i = SEMANAS - 1 - Math.floor(atras / 7)
    if (i >= 0) out[i] += 1
  }
  return out
}

/**
 * Produtividade do período (`dias` terminando hoje) contra o período anterior de mesmo tamanho.
 * Devolve `{ desde, ate, porPessoa: Map id → resumo + semanas, time }`. Tarefa com dois
 * responsáveis conta para os dois; no total do time conta uma vez.
 */
export function produtividade(concluidas, { hoje, dias, membros }) {
  const desde = somaDias(hoje, -(dias - 1))
  const desdeAnt = somaDias(desde, -dias)
  const noPeriodo = (t) => t.concl >= desde && t.concl <= hoje
  const noAnterior = (t) => t.concl >= desdeAnt && t.concl < desde
  const ids = new Set(membros.map((m) => m.id))
  const doTime = concluidas.filter((t) => t.concl && t.responsaveis.some((id) => ids.has(id)))

  const porPessoa = new Map()
  for (const m of membros) {
    const minhas = doTime.filter((t) => t.responsaveis.includes(m.id))
    porPessoa.set(m.id, {
      ...resumo(minhas.filter(noPeriodo), minhas.filter(noAnterior)),
      semanas: porSemana(minhas, hoje),
    })
  }
  return {
    desde,
    ate: hoje,
    porPessoa,
    time: { ...resumo(doTime.filter(noPeriodo), doTime.filter(noAnterior)), semanas: porSemana(doTime, hoje) },
  }
}

/** O que a pessoa entregou desde o último dia útil (a pergunta "o que fiz ontem" da daily). */
export function entreguesRecentes(concluidas, pessoaId, hoje) {
  const desde = diaUtilAnterior(hoje)
  return concluidas
    .filter((t) => t.concl >= desde && t.responsaveis.includes(pessoaId))
    .sort((a, b) => b.concl.localeCompare(a.concl) || a.titulo.localeCompare(b.titulo, 'pt-BR'))
}

// ─── Resumo do time ─────────────────────────────────────────────────────────

/** Totais do topo: tarefas em atraso e para hoje do time (cada tarefa conta uma vez). */
export function totaisDoTime(abertas, hoje, membros) {
  const ids = new Set(membros.map((m) => m.id))
  const doTime = abertas.filter((t) => t.responsaveis.some((id) => ids.has(id)))
  const atrasadas = doTime.filter((t) => t.venc && t.venc < hoje)
  const paraHoje = doTime.filter((t) => t.venc === hoje)
  const maisAntiga = atrasadas.reduce((m, t) => (!m || t.venc < m ? t.venc : m), null)
  return {
    abertas: doTime.length,
    atrasadas: atrasadas.length,
    horasAtrasadas: somaHoras(atrasadas),
    diasMaisAntiga: maisAntiga ? diffDias(maisAntiga, hoje) : 0,
    hoje: paraHoje.length,
    horasHoje: somaHoras(paraHoje),
    semData: doTime.filter((t) => !t.venc).length,
  }
}

/**
 * Tarefas que cada pessoa finalizou hoje (o bloco "Finalizadas hoje" do cartão).
 * Recebe as entregas recentes (linha inteira, desde o último dia útil) e devolve Map id → tarefas
 * concluídas hoje, por cliente e título. Tarefa com dois responsáveis aparece para os dois.
 */
export function finalizadasHojePorPessoa(recentes, hoje) {
  const out = new Map()
  const deHoje = recentes
    .filter((t) => t.concl === hoje)
    .sort((a, b) => a.cliente.nome.localeCompare(b.cliente.nome, 'pt-BR') || a.titulo.localeCompare(b.titulo, 'pt-BR'))
  for (const t of deHoje) {
    for (const pid of t.responsaveis) {
      if (!out.has(pid)) out.set(pid, [])
      out.get(pid).push(t)
    }
  }
  return out
}
