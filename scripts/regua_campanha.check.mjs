// Self-check da régua de custo dos anúncios: node scripts/regua_campanha.check.mjs
// Regra do Matheus (24/12/2026): a calculadora vale até a campanha converter abaixo de 2× a meta;
// daí em diante o custo ideal é a média da campanha em 7 dias e o corte, 2× essa média.
import assert from 'node:assert/strict'
import { modoDoAgente } from '../src/lib/otimizacoesAgente.js'
import { gerarSugestoesConta, reguaDeCusto } from '../public/dash-teste/vendor/playbookSugestoes.js'

const regua = (...a) => { const r = reguaDeCusto(...a); return r && [r.fonte, r.valor, +(r.valor * r.fator).toFixed(2)] }
assert.deepEqual(regua(30, null, null), ['meta', 30, 60]) // campanha nova, sem conversão
assert.deepEqual(regua(30, null, 15.42), ['campanha', 15.42, 30.84]) // Colégio Cordeiro
assert.deepEqual(regua(30, null, 59), ['campanha', 59, 118])
assert.deepEqual(regua(30, null, 60), ['meta', 30, 60]) // no custo máximo ou acima: segue a calculadora
assert.deepEqual(regua(2, 12, 13), ['media', 12, 18]) // meta fora da realidade: média da conta, como antes
assert.deepEqual(regua(null, 20, 15), ['campanha', 15, 30]) // sem meta
assert.deepEqual(regua(null, null, 15), ['campanha', 15, 30])
assert.equal(regua(null, null, null), null)

const somaDias = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const ontem = somaDias(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }), -1)
const brl = (v) => `R$ ${v.toFixed(2).replace('.', ',')}`
// Conjuntos com dois anúncios; gasto dividido em 7 dias e as conversas todas no último dia.
const linhas = (ads, extra = {}) => ads.flatMap(([conj, nome, gasto, conv], i) => Array.from({ length: 7 }, (_, d) => ({
  Dia: somaDias(ontem, -d), 'Nome da conta': 'Colégio X', account_id: '1', campaign_id: '10', adset_id: `2${conj}`, ad_id: `3${i}`,
  'Nome da campanha': 'FUNDO_ABO_WhatsApp', 'Conjunto de Anúncio': conj, 'Nome do Anúncio': nome,
  'Valor investido': brl(gasto / 7), 'Impressões': '300', 'Número de cliques no link': '6', 'Tipo de resultado': 'Conversas',
  'Número de conversas iniciadas no Whatsapp': d === 0 ? String(conv) : '0',
  'Status do Aúncio': 'ACTIVE', 'Status da Campanha': 'ACTIVE', 'Status do Conjunto de Anúncio': 'ACTIVE', ...extra,
})))
const rodar = (ads, cpl = 30) => gerarSugestoesConta({ meta: linhas(ads), metas: { cpl }, conta: 'Colégio X' })
  .filter((s) => /^meta:ad_(cpl_alto|sem_conv|ctr_baixo):/.test(s.chave))
const saem = (...a) => rodar(...a).map((s) => `${s.chave.split(':')[1]}:${s.entidade}`)

const bons = [['A', 'bom1', 60, 6], ['A', 'bom2', 60, 5]]
// Campanha a ~R$ 15: anúncio de R$ 40 sai (antes ficava, por estar abaixo de R$ 60)
assert.deepEqual(saem([...bons, ['A', 'caro', 40, 1]]), ['ad_cpl_alto:caro'])
assert.deepEqual(saem([...bons, ['A', 'medio', 40, 2]]), []) // R$ 20 por conversa, abaixo do corte: fica
assert.deepEqual(saem([...bons, ['A', 'pouco', 30, 1]]), []) // caro, mas gastou menos que o piso de R$ 35
assert.deepEqual(saem([...bons, ['A', 'zero', 40, 0]]), ['ad_sem_conv:zero']) // gastou o corte sem converter
assert.deepEqual(saem([...bons, ['A', 'zero', 34, 0]]), []) // piso de R$ 35 sem conversão
// CTR baixo segue na calculadora (gastou 1× a meta), não na média da campanha
const semClique = (gasto) => gerarSugestoesConta({ meta: [...linhas(bons), ...linhas([['A', 'x', gasto, 0]], { ad_id: '99', 'Número de cliques no link': '0' })], metas: { cpl: 30 }, conta: 'Colégio X' }).filter((s) => s.chave.startsWith('meta:ad_ctr_baixo:')).length
assert.deepEqual([semClique(20), semClique(32)], [0, 1])
// Campanha nova, sem conversão: só a calculadora (corte R$ 60)
assert.deepEqual(saem([['A', 'novo1', 50, 0], ['A', 'novo2', 20, 0]]), [])
assert.deepEqual(saem([['A', 'novo1', 65, 0], ['A', 'novo2', 20, 0]]), ['ad_sem_conv:novo1'])
// Menos de 5 conversões: ainda a calculadora
assert.deepEqual(saem([['A', 'a', 20, 3], ['A', 'b', 40, 1]]), [])
// O texto diz de onde veio a régua, nos dois idiomas
const s = rodar([...bons, ['A', 'caro', 40, 1]])[0]
assert.match(s.titulo, /média da campanha R\$/)
assert.match(s.contexto, /abaixo do máximo da calculadora/)
assert.ok(!/undefined|NaN/.test(JSON.stringify(s)))

// Conjunto com um anúncio só, acima do corte: desliga o conjunto (regra de 24/12/2026)
const conjs = (ads, extra) => gerarSugestoesConta({ meta: linhas(ads, extra), metas: { cpl: 30 }, conta: 'Colégio X' })
  .filter((x) => /^meta:(conj_desligar|ad_trocar):/.test(x.chave))
  .map((x) => [x.chave.split(':')[1], x.caminho.conjunto, x.destino?.nome || null, modoDoAgente(x)])
assert.deepEqual(conjs([['A', 'a', 60, 6], ['B', 'b', 60, 5], ['C', 'c', 40, 1]]), [['conj_desligar', 'C', 'A', 'auto']]) // 2x a média da campanha
assert.deepEqual(conjs([['A', 'a', 65, 0], ['B', 'b', 40, 0]]), [['conj_desligar', 'A', null, 'auto']]) // custo máximo da calculadora, sem destino pra verba
assert.deepEqual(conjs([['A', 'a', 65, 0]]), [['conj_desligar', 'A', null, 'critica']]) // único conjunto: a campanha pararia
assert.deepEqual(conjs([['A', 'a', 70, 0], ['B', 'b', 65, 0]]), [['conj_desligar', 'A', null, 'auto'], ['conj_desligar', 'B', null, 'critica']])
assert.deepEqual(conjs([['A', 'a', 60, 6], ['B', 'b', 60, 5], ['C', 'c', 25, 1]]), []) // abaixo do piso de gasto
// CTR baixo não é custo: segue a regra antiga (troca o criativo, ou aprovação se há conjunto melhor)
assert.deepEqual(conjs([['A', 'a', 40, 0]], { 'Número de cliques no link': '0' }), [['ad_trocar', 'A', null, 'manual']])
assert.equal(modoDoAgente({ chave: 'meta:conj_desligar:1', caminho: { adId: '1', adsetId: '2' } }), 'critica') // cartões antigos
const semDest = gerarSugestoesConta({ meta: linhas([['A', 'a', 65, 0], ['B', 'b', 40, 0]]), metas: { cpl: 30 }, conta: 'Colégio X' }).find((x) => x.chave.startsWith('meta:conj_desligar:'))
assert.ok(!/undefined|NaN|"null"|null por|"\\"null/.test(JSON.stringify([semDest.titulo, semDest.acao, semDest.contexto, semDest.passos, semDest.evidencias])))
console.log('regua_campanha: ok')
