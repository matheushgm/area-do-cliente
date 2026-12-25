// GERADO por scripts/sync-playbook-vendor.mjs a partir de src/lib/paceVerba.js.
// NÃO EDITE AQUI: a alteração se perde na próxima geração. Edite o original.
// Quanto de verba ainda cabe no orçamento do cliente (pedido do Matheus, 25/12/2026): a Central só sugere
// aumentar verba quando o gasto está abaixo do orçamento. Tudo em valor no cartão (o Meta com o imposto).
// Funções puras, usadas pela Central, pelo Escritório dos Agentes e, pela cópia em vendor/, pelo painel do
// Dashboard. Self-check: node scripts/verba_pace_troca.check.mjs

const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }

// ─── Datas (yyyy-mm-dd) ──────────────────────────────────────────────────────
export function somaDias(iso, dias) {
  const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10)
}
export function diasEntre(a, b) { // b - a, em dias
  return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5)
}
export const inicioDoMes = (iso) => iso.slice(0, 8) + '01'
export function fimDoMes(iso) {
  const d = new Date(iso.slice(0, 8) + '01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10)
}
export const dataValida = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.slice(0, 10))

// ─── Imposto do Meta ─────────────────────────────────────────────────────────
// O Meta cobra o imposto POR CIMA do que o anúncio gasta: com 13,5%, R$ 100 de
// anúncio viram R$ 113,50 no cartão. O orçamento do planejador é o que sai do
// cartão (anúncio + imposto), então a verba de mídia do Meta é
// orçamento ÷ (1 + imposto). Pedido do Matheus em 07/12/2026: 10 mil de
// orçamento = 10 mil no cartão, não 10 mil de anúncio. A rotina de Checagem de
// orçamento (Escritório) lê o mesmo campo `impostoMeta` do plano.
export const IMPOSTO_META_PADRAO = 13.5

/** % do imposto do Meta gravado no plano (vazio = padrão; 0 é aceito). */
export function impostoMetaDe(plan) {
  const bruto = plan?.impostoMeta
  if (bruto == null || bruto === '') return IMPOSTO_META_PADRAO
  const v = Number(bruto)
  return Number.isFinite(v) && v >= 0 ? v : IMPOSTO_META_PADRAO
}
/** Valor no cartão → verba de anúncio do Meta. */
export const midiaMeta = (cartao, pct) => cartao / (1 + (pct || 0) / 100)
/** Gasto de anúncio do Meta → valor no cartão. */
export const cartaoMeta = (midia, pct) => midia * (1 + (pct || 0) / 100)

// ─── Orçamento do projeto ────────────────────────────────────────────────────
// O Planejamento de Campanhas (1ª conta) quando o período dele está valendo; senão a Calculadora de ROI,
// como orçamento do mês. É a mesma ordem da rotina de Checagem de orçamento. `ref` = dia que define o
// período: ontem no pace da Inicial (só dia fechado), hoje na folga de verba (dia 1 já é o mês novo).
export function orcamentoVigente({ plano, roi, hoje, ref = somaDias(hoje, -1) }) {
  if (plano) {
    const a = plano.answers || {}
    const conta = Array.isArray(a.accounts) && a.accounts.length ? a.accounts[0] : null
    const valor = conta ? n(conta.orcamentoTotal) : n(a.orcamentoTotal ?? a.totalBudget)
    const ini = dataValida(a.startDate) ? a.startDate.slice(0, 10) : null
    const fim = dataValida(a.endDate) ? a.endDate.slice(0, 10) : null
    if (valor > 0 && ini && fim && ini <= ref && fim >= hoje && fim >= ini) {
      return { valor, de: ini, ate: fim, fonte: 'plano', usado: n(conta ? conta.valorJaUsado : a.valorJaUsado) }
    }
  }
  const valorRoi = n(roi?.media_orcamento)
  if (valorRoi > 0) return { valor: valorRoi, de: inicioDoMes(ref), ate: fimDoMes(ref), fonte: 'roi' }
  return null
}

// ─── Folga de verba ──────────────────────────────────────────────────────────
/**
 * `linha` = um projeto da RPC `verba_pace` (migration 191): { plano, roi, contas: [{ canal, conta, mes, periodo, ult3 }] },
 * gastos de mídia até ontem. Devolve null sem orçamento cadastrado. `folga` = quanto ainda dá para gastar a mais
 * por dia até o fim do período: o necessário para fechar no orçamento menos o ritmo dos últimos 3 dias.
 */
export function paceDoProjeto(linha, hoje) {
  const orc = orcamentoVigente({ plano: linha.plano ? { answers: linha.plano } : null, roi: { media_orcamento: linha.roi }, hoje, ref: hoje })
  if (!orc) return null
  const imposto = impostoMetaDe(linha.plano)
  const noCartao = (canal, v) => (canal === 'meta' ? cartaoMeta(n(v), imposto) : n(v))
  // Plano que começa no meio do mês traz o que já tinha saído do orçamento antes ("Valor já usado", no cartão).
  let gasto = orc.usado || 0, ritmo = 0
  const ritmoPorConta = {}
  for (const c of linha.contas || []) {
    gasto += noCartao(c.canal, orc.fonte === 'plano' ? c.periodo : c.mes)
    const r = noCartao(c.canal, c.ult3) / 3
    ritmo += r
    ritmoPorConta[`${c.canal}|${c.conta}`] = r
  }
  const restantes = diasEntre(hoje, orc.ate) + 1 // hoje incluído: o gasto vai até ontem
  const necessario = Math.max(0, orc.valor - gasto) / restantes
  return {
    orcamento: orc.valor, fonte: orc.fonte, de: orc.de, ate: orc.ate, restantes, imposto,
    gasto, ritmo, necessario, previsto: gasto + ritmo * restantes, folga: Math.max(0, necessario - ritmo), ritmoPorConta,
  }
}

/** Resposta da RPC → Map project_id → pace. Projeto sem orçamento fica de fora do Map. */
export function pacesDaRpc(resp) {
  const m = new Map()
  for (const l of resp?.projetos || []) {
    const p = paceDoProjeto(l, resp.hoje)
    if (p) m.set(l.project_id, p)
  }
  return m
}

/**
 * Parte da folga que cabe a uma conta e canal, na proporção do que ela gasta hoje. Dividir assim (e não por ordem de
 * chegada) faz a Central, que vê o cliente inteiro, e o Dashboard, que vê uma conta por vez, darem a mesma sugestão.
 */
export const folgaDaConta = (pace, canal, conta) =>
  (pace && pace.ritmo > 0 ? pace.folga * ((pace.ritmoPorConta[`${canal}|${conta}`] || 0) / pace.ritmo) : 0)
