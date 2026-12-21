// Indicadores no topo da área de tarefas do VertaTask (pedido do Matheus em 07/12/2026):
// tarefas finalizadas hoje, horas x workload de hoje e tarefas abertas por prioridade.
// Regras puras: recebem as tarefas que a tela mostra (mesmos filtros da view, concluídas
// incluídas) e devolvem os números. As horas de cada tarefa seguem o motor do Atividades
// (estimativa > tipo > dificuldade > padrão, `horasDaNova`), para bater com a Capacidade do time.
import { horasDaNova } from './capacidadeCalendario'
import { diaSP, diaDaSemana } from './colaboradores'
import { PRIORIDADES } from './tarefas'

const CAPACIDADE_PADRAO_DIA = 6 // DEFAULT_CONFIG do motor (api/_atividades_engine.js)

const fechada = (it) => it.status_tipo === 'closed'
const r1 = (n) => Math.round(n * 10) / 10

/**
 * Tarefas finalizadas hoje (data de conclusão = hoje em São Paulo), qualquer que seja o
 * vencimento, contra o que ainda falta do dia (abertas que vencem hoje). `deOutrasDatas` = as
 * concluídas hoje que venciam em outro dia ou não tinham vencimento. Atrasadas ficam à parte.
 */
export function resumoConcluidasHoje(itens, hoje) {
  let concluidas = 0
  let deOutrasDatas = 0
  let pendentes = 0
  let atrasadas = 0
  for (const it of itens) {
    const venc = diaSP(it.data_vencimento)
    if (fechada(it)) {
      if (diaSP(it.data_conclusao) !== hoje) continue
      concluidas += 1
      if (venc !== hoje) deOutrasDatas += 1
    } else if (venc === hoje) pendentes += 1
    else if (venc && venc < hoje) atrasadas += 1
  }
  const total = concluidas + pendentes
  return { concluidas, deOutrasDatas, pendentes, atrasadas, total, pct: total ? Math.round((concluidas / total) * 100) : 0 }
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
 * Workload de hoje: horas das abertas que vencem hoje. As atrasadas não entram na conta e vêm à
 * parte (`horasAtrasadas`). `semEstimativa` = quantas de hoje contaram pelo tipo ou pelo padrão.
 */
export function workloadHoje(itens, hoje, config = {}) {
  let horas = 0
  let tarefas = 0
  let semEstimativa = 0
  let horasAtrasadas = 0
  let atrasadas = 0
  for (const it of itens) {
    if (fechada(it)) continue
    const venc = diaSP(it.data_vencimento)
    if (!venc || venc > hoje) continue
    const h = horasDaNova(it, config)
    if (venc < hoje) { horasAtrasadas += h.horas; atrasadas += 1; continue }
    horas += h.horas
    tarefas += 1
    if (h.origem !== 'estimativa') semEstimativa += 1
  }
  return { horas: r1(horas), tarefas, semEstimativa, horasAtrasadas: r1(horasAtrasadas), atrasadas }
}

/** Horas por dia de uma pessoa: `capacidade_por_pessoa[id do perfil]` (ou a chave antiga, o
 *  clickup_user_id; mesma regra de capacidadeDe em api/_atividades_engine.js) ou o padrão da config. */
export function capacidadeDia(membro, config = {}) {
  for (const k of [membro?.id, membro?.clickup_user_id ?? membro?.clickupUserId]) {
    const v = Number((config.capacidade_por_pessoa || {})[String(k)])
    if (k != null && Number.isFinite(v) && v > 0) return v
  }
  const p = Number(config.capacidade_padrao_horas_dia)
  return Number.isFinite(p) && p > 0 ? p : CAPACIDADE_PADRAO_DIA
}

/** Capacidade de hoje das pessoas (horas por dia; sábado e domingo = 0, feriado não é visto). */
export function capacidadeHoje(membros, config = {}, hoje) {
  const dow = diaDaSemana(hoje)
  if (dow === 0 || dow === 6) return 0
  return r1(membros.reduce((s, m) => s + capacidadeDia(m, config), 0))
}

/**
 * Barra do card de horas: registradas no timer + a fazer, contra a capacidade.
 * Sem capacidade (escopo sem pessoas definidas) a barra mede só a proporção entre as duas.
 */
export function barraHoras({ feitas, aFazer, capacidade }) {
  const ocupado = feitas + aFazer
  const base = capacidade > 0 ? Math.max(capacidade, ocupado) : ocupado
  if (!(base > 0)) return { feitasPct: 0, aFazerPct: 0, livres: capacidade > 0 ? capacidade : null, excedente: 0, ocupacaoPct: capacidade > 0 ? 0 : null }
  return {
    feitasPct: (feitas / base) * 100,
    aFazerPct: (aFazer / base) * 100,
    livres: capacidade > 0 ? r1(Math.max(0, capacidade - ocupado)) : null,
    excedente: capacidade > 0 ? r1(Math.max(0, ocupado - capacidade)) : 0,
    ocupacaoPct: capacidade > 0 ? Math.round((ocupado / capacidade) * 100) : null,
  }
}
