// Self-check da regra de remanejar verba entre conjuntos: node scripts/remanejar_verba.check.mjs
import assert from 'node:assert/strict'
import { gerarSugestoesConta, pendente } from '../public/dash-teste/vendor/playbookSugestoes.js'

const somaDias = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const ontem = somaDias(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }), -1)
const brl = (v) => `R$ ${v.toFixed(2).replace('.', ',')}`
// Um anúncio por conjunto (ou a lista de [gasto, conversas] em `ads`), gasto dividido em 7 dias e as
// conversas todas no último dia.
const linhas = (conjs) => conjs.flatMap(([nome, total, convs, ads = [[total, convs]]], i) => ads.flatMap(([gasto, conv], j) => Array.from({ length: 7 }, (_, d) => ({
  Dia: somaDias(ontem, -d), 'Nome da conta': 'Colégio X', account_id: '1', campaign_id: '10', adset_id: `2${i}`, ad_id: `3${i}${j}`,
  'Nome da campanha': 'FUNDO_ABO_WhatsApp', 'Conjunto de Anúncio': nome, 'Nome do Anúncio': `ad${i}${j}`,
  'Valor investido': brl(gasto / 7), 'Impressões': '300', 'Número de cliques no link': '6', 'Tipo de resultado': 'Conversas',
  'Número de conversas iniciadas no Whatsapp': d === 0 ? String(conv) : '0',
  'Status do Aúncio': 'ACTIVE', 'Status da Campanha': 'ACTIVE', 'Status do Conjunto de Anúncio': 'ACTIVE',
}))))
const orc = (tipo, n) => new Map(Array.from({ length: n }, (_, i) => [`2${i}`, { orc: tipo, orcDia: 10 }]))
const rodar = (conjs, { cpl = 29.85, tipo = 'ABO' } = {}) =>
  gerarSugestoesConta({ meta: linhas(conjs), metas: { cpl }, conta: 'Colégio X', orcamentos: orc(tipo, conjs.length) })
    .filter((s) => s.chave.startsWith('meta:conj_remanejar:'))

// Colégio Cordeiro, 16 a 22/12/2026: só a Oferta passa de 1,5× a média (R$ 14,18). Desde 29/12/2026 o anúncio vem
// antes da verba: com a calculadora em R$ 29,85 sai o de R$ 49,20 e a verba fica; acima disso, a verba anda.
const cordeiro = [['Generico', 74.04, 9], ['Problema', 71.18, 5], ['Solucao', 73.82, 5], ['Produto', 64.62, 4], ['Oferta', 70.9, 2, [[49.2, 1], [21.7, 1]]]]
assert.equal(rodar(cordeiro).length, 0)
for (const cpl of [60, 500]) {
  const s = rodar(cordeiro, { cpl })
  assert.deepEqual(s.map((x) => [x.remanejar.de.nome, x.remanejar.para.nome, x.remanejar.valor]), [['Oferta', 'Generico', 2]])
}
assert.equal(rodar(cordeiro, { tipo: 'CBO' }).length, 0)
assert.equal(rodar([['A', 50, 5], ['B', 55, 5]]).length, 0) // custos parecidos
assert.equal(rodar([['A', 10, 2], ['B', 80, 1]]).length, 0) // menos de 5 conversões na campanha
// B custa R$ 18,67: abaixo de 1,5× a média (R$ 19,33), mas acima dela e da calculadora (R$ 13). Também cede.
const poucoCaro = [['A', 60, 6], ['B', 56, 3, [[36, 3], [20, 0]]]]
assert.equal(rodar(poucoCaro, { cpl: 13 })[0]?.remanejar.de.nome, 'B')
assert.equal(rodar([['A', 50, 5], ['B', 30, 0]])[0].remanejar.de.nome, 'B') // gastou e não converteu
// Conjunto de um anúncio só que passa do corte: vira "desligar conjunto" (aprovação), não remanejo
assert.equal(rodar([['A', 50, 5], ['B', 40, 0]]).length, 0)
assert.equal(rodar([['A', 50, 5], ['B', 5, 0]]).length, 0) // sem conversão, mas gastou pouco

// A decisão vence em 3 dias, só nesta regra
const d = (extra) => ({ chave: 'meta:conj_remanejar:20', decidida_em: '2026-12-21T11:05:15Z', status: 'recusada', created_by: null, ...extra })
assert.equal(pendente(d(), '2026-12-23'), false)
assert.equal(pendente(d(), '2026-12-24'), true)
assert.equal(pendente(d({ status: 'aceita', execucao_status: 'executada' }), '2026-12-24'), true)
assert.equal(pendente(d({ status: 'aceita', execucao_status: 'pendente' }), '2026-12-30'), false) // ainda na fila
assert.equal(pendente(d({ created_by: 'uuid' }), '2026-12-30'), false) // recusa de pessoa não volta
assert.equal(pendente(d({ chave: 'Conta|meta:conj_remanejar:20' }), '2026-12-24'), true)
assert.equal(pendente(d({ chave: 'meta:ad_cpl_alto:30' }), '2027-01-30'), false)
console.log('remanejar_verba: ok')
