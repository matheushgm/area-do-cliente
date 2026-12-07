// Indicadores no topo da área de tarefas do VertaTask (pedido do Matheus em 07/12/2026):
// tarefas de hoje x concluídas, horas x workload da semana e tarefas abertas por prioridade.
// Regras puras: recebem as tarefas que a tela mostra (mesmos filtros da view, concluídas
// incluídas) e devolvem os números. As horas de cada tarefa seguem o motor do Atividades
// (estimativa > tipo > dificuldade > padrão, `horasDaNova`), para bater com a Capacidade do time.
import { horasDaNova } from './capacidadeCalendario'
import { diaSP, somaDias, diaDaSemana } from './colaboradores'
import { PRIORIDADES } from './tarefas'

export const DIAS_UTEIS_SEMANA = 5
const CAPACIDADE_PADRAO_DIA = 6 // DEFAULT_CONFIG do motor (api/_atividades_engine.js)

const fechada = (it) => it.status_tipo === 'closed'
const r1 = (n) => Math.round(n * 10) / 10

/** Semana de segunda a domingo em São Paulo (a mesma do "Esta semana" da aba Horas). */
export function semanaDe(hoje) {
  const ini = somaDias(hoje, -((diaDaSemana(hoje) + 6) % 7))
  return { ini, fim: somaDias(ini, 6) }
}

/** Tarefas que vencem hoje: quantas, quantas já concluídas, e as abertas em atraso à parte. */
export function resumoHoje(itens, hoje) {
  let total = 0
  let concluidas = 0
  let atrasadas = 0
  for (const it of itens) {
    const venc = diaSP(it.data_vencimento)
    if (!venc) continue
    if (venc === hoje) {
      total += 1
      if (fechada(it)) concluidas += 1
    } else if (venc < hoje && !fechada(it)) atrasadas += 1
  }
  return { total, concluidas, pendentes: total - concluidas, atrasadas, pct: total ? Math.round((concluidas / total) * 100) : 0 }
}

/** Abertas por prioridade, na ordem urgente → baixa, mais as sem prioridade. */
export function resumoPrioridade(itens) {
  const cont = Object.fromEntries(PRIORIDADES.map((p) => [p.key, 0]))
  let sem = 0
  let total = 0
  for (const it of itens) {
    if (fechada(it)) continue
    total += 1
    if (it.prioridade && it.prioridade in cont) cont[it.prioridade] += 1
    else sem += 1
  }
  return {
    total,
    sem,
    faixas: PRIORIDADES.map((p) => ({ key: p.key, cor: p.cor, n: cont[p.key] })),
    urgentesOuAltas: (cont.urgent || 0) + (cont.high || 0),
  }
}

/**
 * Horas que faltam até o fim da semana: abertas que vencem até domingo, atrasadas incluídas
 * (no Atividades elas caem em hoje). `semEstimativa` = quantas contaram pelo tipo ou pelo padrão.
 */
export function workloadAte(itens, fimSemana, config = {}) {
  let horas = 0
  let tarefas = 0
  let semEstimativa = 0
  for (const it of itens) {
    if (fechada(it)) continue
    const venc = diaSP(it.data_vencimento)
    if (!venc || venc > fimSemana) continue
    const h = horasDaNova(it, config)
    horas += h.horas
    tarefas += 1
    if (h.origem !== 'estimativa') semEstimativa += 1
  }
  return { horas: r1(horas), tarefas, semEstimativa }
}

/** Horas por dia de uma pessoa: `capacidade_por_pessoa[clickup_user_id]` ou o padrão da config. */
export function capacidadeDia(membro, config = {}) {
  const cid = membro?.clickup_user_id ?? membro?.clickupUserId
  const v = Number((config.capacidade_por_pessoa || {})[String(cid)])
  if (cid != null && Number.isFinite(v) && v > 0) return v
  const p = Number(config.capacidade_padrao_horas_dia)
  return Number.isFinite(p) && p > 0 ? p : CAPACIDADE_PADRAO_DIA
}

/** Capacidade da semana das pessoas (dias úteis × horas por dia, sem feriados). */
export function capacidadeSemana(membros, config = {}) {
  return r1(membros.reduce((s, m) => s + capacidadeDia(m, config) * DIAS_UTEIS_SEMANA, 0))
}

/**
 * Barra do card de horas: registradas no timer + a fazer, contra a capacidade.
 * Sem capacidade (escopo sem pessoas definidas) a barra mede só a proporção entre as duas.
 */
export function barraHoras({ feitas, aFazer, capacidade }) {
  const ocupado = feitas + aFazer
  const base = capacidade > 0 ? Math.max(capacidade, ocupado) : ocupado
  if (!(base > 0)) return { feitasPct: 0, aFazerPct: 0, livres: capacidade || 0, excedente: 0, ocupacaoPct: 0 }
  return {
    feitasPct: (feitas / base) * 100,
    aFazerPct: (aFazer / base) * 100,
    livres: capacidade > 0 ? r1(Math.max(0, capacidade - ocupado)) : null,
    excedente: capacidade > 0 ? r1(Math.max(0, ocupado - capacidade)) : 0,
    ocupacaoPct: capacidade > 0 ? Math.round((ocupado / capacidade) * 100) : null,
  }
}
