// Self-check da calculadora de e-commerce às segundas: node scripts/calculadora_ecom.check.mjs
import assert from 'node:assert/strict'
import { atualizarCalculadorasEcom, taxa, taxasDaSemana } from '../api/_calculadora_ecom.js'

assert.deepEqual([taxa(6899, 245), taxa(0, 3), taxa(9, 0), taxa(3, 9)], [3.6, null, null, null])
const bio = { id: 'r1', project_id: 'p1', funil: 'ecommerce', etapa_pagamento: true, media_orcamento: 15000, custo_marketing: 2000, ticket_medio: 1000, qtd_compras: 1, margem_bruta: 20, roi_desejado: 0, taxa_clique_checkout: 9, taxa_checkout_pagamento: 37.6, taxa_pagamento_compra: 53.3 }
const semana = { project_id: 'p1', cliques: 6899, checkouts: 245, pagamentos: 80, compras: 39 }
assert.deepEqual(taxasDaSemana(bio, semana).nova, { taxa_clique_checkout: 3.6, taxa_checkout_pagamento: 32.7, taxa_pagamento_compra: 48.8 })
assert.deepEqual(taxasDaSemana({ ...bio, etapa_pagamento: false, taxa_checkout_compra: 38.3 }, { cliques: 237, checkouts: 9, pagamentos: 0, compras: 4 }).nova, { taxa_clique_checkout: 3.8, taxa_checkout_compra: 44.4 })
assert.deepEqual(Object.keys(taxasDaSemana(bio, { ...semana, compras: 0 }).nova), ['taxa_clique_checkout', 'taxa_checkout_pagamento']) // etapa sem dado fica como está
assert.equal(taxasDaSemana(bio, undefined), null)

const escritas = []
const sb = async (caminho, o = {}) => {
  if (caminho.startsWith('/rpc/')) { assert.deepEqual(JSON.parse(o.body), { p_de: '2026-12-21', p_ate: '2026-12-27' }); return [semana] }
  if (o.method === 'PATCH') { escritas.push([caminho.split('?')[0], JSON.parse(o.body)]); return [{ id: 'x' }] }
  return caminho.startsWith('/roi_calculators') ? [bio] : [{ updated_at: 'v1', roi_cenarios: [{ id: 'c1', calc: { funil: 'ecommerce', mediaOrcamento: 15000, custoMarketing: 2000, ticketMedio: 1000, qtdCompras: 1, margemBruta: 20, roiDesejado: 0, taxaClique2Checkout: 9 } }, { id: 'c2' }] }]
}
const segunda = Date.parse('2026-12-28T10:00:00Z')
await atualizarCalculadorasEcom(sb, { agora: segunda, dryRun: true })
assert.equal(escritas.length, 0)
await atualizarCalculadorasEcom(sb, { agora: segunda })
const [[, proj], [, roi]] = escritas
assert.equal(proj.roi_cenarios[0].calc.taxaClique2Checkout, 3.6)
assert.deepEqual(proj.roi_cenarios[1], { id: 'c2' })
assert.equal(roi.taxa_clique_checkout, 3.6)
assert.equal(+roi.result.cpa.toFixed(2), 176.47) // a meta de CPA não depende das taxas
assert.equal(roi.result.taxasAuto.antes.taxa_clique_checkout, 9)
console.log('calculadora_ecom: ok')
