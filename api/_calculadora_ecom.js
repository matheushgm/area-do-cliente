// Calculadora de ROI de e-commerce atualizada sozinha toda segunda (pedido do Matheus, 29/12/2026): as taxas do
// funil passam a ser as dos últimos 7 dias completos do Meta (Clique → Checkout → Pagamento → Compra, ou sem
// Pagamento). Ticket, margem, orçamento e ROI continuam sendo da pessoa. Chamada pelo pg_cron (migration 193) em
// GET /api/resultados-autofill?calculadora=1; com &dry=1 só mostra o que mudaria.
//
// A meta de CPA não muda com isso (ela é mídia ÷ compras necessárias, e as compras saem de ticket e margem):
// o que muda são as metas das etapas (custo por clique, checkout e pagamento). O anterior fica em result.taxasAuto.
import { calcularResultadoRoi, temEtapaPagamento } from '../src/lib/orcamentoSync.js'

const num = (v) => Number(v) || 0

/** Taxa em % com 1 casa; null = sem dado para mudar (sem volume na etapa, ou mais saída que entrada). */
export function taxa(de, para) {
  if (!(num(de) > 0) || !(num(para) > 0) || num(para) > num(de)) return null
  return Math.round((num(para) / num(de)) * 1000) / 10
}

/** { nova: {taxa...}, antes: {taxa...} } só com o que mudou; null = nada a gravar. */
export function taxasDaSemana(roi, funil) {
  const { cliques, checkouts, pagamentos, compras } = funil || {}
  const novas = temEtapaPagamento(roi)
    ? { taxa_clique_checkout: taxa(cliques, checkouts), taxa_checkout_pagamento: taxa(checkouts, pagamentos), taxa_pagamento_compra: taxa(pagamentos, compras) }
    : { taxa_clique_checkout: taxa(cliques, checkouts), taxa_checkout_compra: taxa(checkouts, compras) }
  const mudou = Object.entries(novas).filter(([k, v]) => v != null && v !== num(roi[k]))
  if (!mudou.length) return null
  return { nova: Object.fromEntries(mudou), antes: Object.fromEntries(mudou.map(([k]) => [k, roi[k] ?? null])) }
}

const CAMEL = {
  taxa_clique_checkout: 'taxaClique2Checkout', taxa_checkout_pagamento: 'taxaCheckout2Pagamento',
  taxa_pagamento_compra: 'taxaPagamento2Compra', taxa_checkout_compra: 'taxaCheckout2Compra',
}

/** A linha do banco como a calculadora da tela lê. */
export const calcDaLinha = (r) => ({
  funil: r.funil, etapaPagamento: r.etapa_pagamento !== false,
  mediaOrcamento: r.media_orcamento, custoMarketing: r.custo_marketing, ticketMedio: r.ticket_medio,
  qtdCompras: r.qtd_compras, margemBruta: r.margem_bruta, roiDesejado: r.roi_desejado,
  taxaClique2Checkout: r.taxa_clique_checkout, taxaCheckout2Pagamento: r.taxa_checkout_pagamento,
  taxaPagamento2Compra: r.taxa_pagamento_compra, taxaCheckout2Compra: r.taxa_checkout_compra,
})

/** 1º cenário (espelho da calculadora) com as taxas novas; o resto da lista fica como está. */
export function cenariosComTaxas(cenarios, nova, taxasAuto) {
  if (!Array.isArray(cenarios) || !cenarios.length) return null
  const [primeiro, ...resto] = cenarios
  if (!primeiro?.calc) return null
  const calc = { ...primeiro.calc }
  for (const [k, v] of Object.entries(nova)) { calc[CAMEL[k]] = v; if (k in calc) calc[k] = v }
  const result = calcularResultadoRoi(calc)
  return [{ ...primeiro, calc, result: result ? { ...result, taxasAuto } : primeiro.result ?? null, updatedAt: taxasAuto.em }, ...resto]
}

const iso = (ms) => new Date(ms).toISOString().slice(0, 10)

/** `sb(caminho, opcoes)` devolve o JSON ou lança (o do resultados-autofill). */
export async function atualizarCalculadorasEcom(sb, { dryRun = false, agora = Date.now() } = {}) {
  const hoje = Date.parse(`${iso(agora - 3 * 3600e3)}T00:00:00Z`) // dia de Brasília
  const de = iso(hoje - 7 * 864e5), ate = iso(hoje - 864e5)
  const funis = new Map((await sb('/rpc/funil_ecommerce_semana', { method: 'POST', body: JSON.stringify({ p_de: de, p_ate: ate }) }))
    .map((f) => [f.project_id, f]))
  const linhas = await sb('/roi_calculators?funil=eq.ecommerce&select=*')
  const feitos = []
  for (const r of linhas) {
    const m = taxasDaSemana(r, funis.get(r.project_id))
    if (!m) { feitos.push({ projectId: r.project_id, mudou: false }); continue }
    const taxasAuto = { em: new Date(agora).toISOString(), de, ate, antes: m.antes }
    const result = calcularResultadoRoi(calcDaLinha({ ...r, ...m.nova }))
    if (!dryRun) {
      // O cenário primeiro, na versão lida: se alguém salvou no meio, relê uma vez.
      for (let i = 0; i < 2; i++) {
        const [p] = await sb(`/projects_v2?id=eq.${r.project_id}&select=roi_cenarios,updated_at`)
        const cenarios = cenariosComTaxas(p?.roi_cenarios, m.nova, taxasAuto)
        if (!cenarios) break
        const ok = await sb(`/projects_v2?id=eq.${r.project_id}&updated_at=eq.${encodeURIComponent(p.updated_at)}&select=id`, { method: 'PATCH', body: JSON.stringify({ roi_cenarios: cenarios }) })
        if (ok?.length) break
        if (i) throw new Error(`projeto ${r.project_id}: alguém está editando, tento na próxima segunda`)
      }
      await sb(`/roi_calculators?id=eq.${r.id}`, { method: 'PATCH', body: JSON.stringify({ ...m.nova, result: result ? { ...result, taxasAuto } : r.result }) })
    }
    feitos.push({ projectId: r.project_id, mudou: true, ...m })
  }
  return { periodo: { de, ate }, dryRun, projetos: feitos }
}
