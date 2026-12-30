// Self-check da régua de custo dos anúncios: node scripts/regua_campanha.check.mjs
// Regra do Matheus (29/12/2026): a calculadora de ROI é o teto, corte em 1×. Média abaixo do teto: vale a média
// mais 20% de margem (30/12/2026), sem passar da calculadora
// (do conjunto, se a campanha tem mais de um ativo; da campanha, se tem um só). Acima do teto: vale a calculadora.
import assert from 'node:assert/strict'
import { modoDoAgente } from '../src/lib/otimizacoesAgente.js'
import { gerarSugestoesConta, orcamentosDoStatus, reguaDeCusto, reguaDoGoogle } from '../public/dash-teste/vendor/playbookSugestoes.js'

const regua = (meta, media, v, fonte = 'conjunto') => { const r = reguaDeCusto(meta, media, v ? { valor: v, fonte } : null); return r && [r.fonte, r.valor, +(r.valor * r.fator).toFixed(2)] }
assert.deepEqual(regua(30, null, null), ['meta', 30, 30]) // campanha nova, sem conversão
assert.deepEqual(regua(30, null, 15.42), ['conjunto', 15.42, 18.5])
assert.deepEqual(regua(30, null, 27), ['conjunto', 27, 30]) // média + 20% passaria da calculadora: para nela
assert.deepEqual(regua(30, null, 15.42, 'campanha'), ['campanha', 15.42, 18.5])
assert.deepEqual(regua(30, null, 30), ['meta', 30, 30]) // no teto ou acima: segue a calculadora
assert.deepEqual(regua(2, 12, 13), ['meta', 2, 2]) // meta irreal: a calculadora continua mandando
assert.deepEqual(regua(null, 20, 15), ['conjunto', 15, 18]) // calculadora vazia: teto = média da conta
assert.deepEqual(regua(null, 20, 25), ['media', 20, 24])
assert.deepEqual(regua(null, null, 15), ['conjunto', 15, 18])
assert.equal(regua(null, null, null), null)
// Google não mudou: 2× a meta, ou 1,5× a média quando a meta não serve
const google = (...a) => { const r = reguaDoGoogle(...a); return r && [r.fonte, r.valor * r.fator] }
assert.deepEqual([google(30, null), google(2, 12), google(null, 20), google(null, null)], [['meta', 60], ['media', 18], ['media', 30], null])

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

// Campanha com um conjunto só: a régua é a média da campanha
const bons = [['A', 'bom1', 60, 6], ['A', 'bom2', 60, 5]]
assert.deepEqual(saem([...bons, ['A', 'caro', 40, 1]]), ['ad_cpl_alto:caro']) // média R$ 13,33
assert.deepEqual(saem([...bons, ['A', 'medio', 40, 2]]), ['ad_cpl_alto:medio']) // R$ 20 > média de R$ 12,31 mais 20%
assert.deepEqual(saem([...bons, ['A', 'perto', 40, 3]]), []) // R$ 13,33: acima da média de R$ 11,43, dentro dos 20%
assert.deepEqual(saem(bons.map((x) => [...x.slice(0, 3), 5])), []) // todos na média: ninguém sai
assert.deepEqual(saem([...bons, ['A', 'pouco', 30, 1]]), []) // caro, mas gastou menos que o piso de R$ 35
assert.deepEqual(saem([...bons, ['A', 'zero', 40, 0]]), ['ad_sem_conv:zero'])
assert.deepEqual(saem([...bons, ['A', 'zero', 34, 0]]), []) // piso de R$ 35 sem conversão
// Média acima da calculadora: o corte é a calculadora, e quem está abaixo dela fica
assert.deepEqual(saem([['A', 'ok', 75, 3], ['A', 'ruim', 160, 4]]), ['ad_cpl_alto:ruim'])
// Dois conjuntos: cada anúncio é julgado pela média do próprio conjunto, não pela da campanha
const doisConj = [['A', 'a1', 60, 6], ['A', 'a2', 60, 6], ['B', 'b1', 60, 3], ['B', 'b2', 60, 3]]
assert.deepEqual(saem(doisConj), []) // B custa R$ 20, acima da campanha (R$ 13,33), mas ninguém passa da média de B
assert.deepEqual(saem([...doisConj, ['B', 'b3', 50, 2]]), []) // R$ 25, dentro dos 20% sobre a média de B (R$ 21,25)
assert.deepEqual(saem([...doisConj, ['B', 'b3', 56, 2]]), ['ad_cpl_alto:b3']) // R$ 28 > R$ 26,40
// Conjunto sem 5 conversões: vale a calculadora
assert.deepEqual(saem([['A', 'a1', 60, 6], ['A', 'a2', 60, 6], ['B', 'b1', 40, 2], ['B', 'b2', 36, 1]]), ['ad_cpl_alto:b2'])
// CTR baixo segue na calculadora (gastou 1× a meta), não na média
const semClique = (gasto) => gerarSugestoesConta({ meta: [...linhas(bons), ...linhas([['A', 'x', gasto, 0]], { ad_id: '99', 'Número de cliques no link': '0' })], metas: { cpl: 30 }, conta: 'Colégio X' }).filter((s) => s.chave.startsWith('meta:ad_ctr_baixo:')).length
assert.deepEqual([semClique(20), semClique(32)], [0, 1])
// Campanha nova, sem conversão: corte na calculadora, com o piso de R$ 35
assert.deepEqual(saem([['A', 'novo1', 34, 0], ['A', 'novo2', 20, 0]]), [])
assert.deepEqual(saem([['A', 'novo1', 36, 0], ['A', 'novo2', 20, 0]]), ['ad_sem_conv:novo1'])
assert.deepEqual(saem([['A', 'novo1', 45, 0], ['A', 'novo2', 20, 0]], 50), []) // R$ 45 ainda não é 1× a meta de R$ 50
// O texto diz de onde veio a régua
const s = rodar([...bons, ['A', 'caro', 40, 1]])[0]
assert.match(s.titulo, /média da campanha R\$/)
assert.match(s.contexto, /abaixo do teto de R\$/)
assert.match(rodar([...doisConj, ['B', 'b3', 56, 2]])[0].titulo, /média do conjunto R\$/)
assert.ok(!/undefined|NaN/.test(JSON.stringify(s)))

// Passar verba: só quando não há anúncio a cortar no conjunto
const verba = (ads) => gerarSugestoesConta({ meta: linhas(ads), metas: { cpl: 30 }, conta: 'Colégio X' }).filter((x) => x.chave.startsWith('meta:conj_remanejar:')).map((x) => `${x.caminho.conjunto}>${x.remanejar.para.nome}`)
const caroB = [['A', 'a1', 60, 6], ['A', 'a2', 60, 6], ['B', 'b1', 75, 3], ['B', 'b2', 75, 3]]
assert.deepEqual([saem(caroB), verba(caroB)], [[], ['B>A']])
const comCorte = [...caroB, ['B', 'b3', 60, 1]]
assert.deepEqual([saem(comCorte), verba(comCorte)], [['ad_cpl_alto:b3'], []])

// Conjunto com um anúncio só, acima do corte: desliga o conjunto
const conjs = (ads, extra) => gerarSugestoesConta({ meta: linhas(ads, extra), metas: { cpl: 30 }, conta: 'Colégio X' })
  .filter((x) => /^meta:(conj_desligar|ad_trocar):/.test(x.chave))
  .map((x) => [x.chave.split(':')[1], x.caminho.conjunto, x.destino?.nome || null, modoDoAgente(x)])
assert.deepEqual(conjs([['A', 'a', 60, 6], ['B', 'b', 60, 5], ['C', 'c', 40, 1]]), [['conj_desligar', 'C', 'A', 'auto']])
assert.deepEqual(conjs([['A', 'a', 60, 6], ['B', 'b', 60, 5], ['C', 'c', 40, 2]]), []) // R$ 20: abaixo da calculadora, decide a verba
assert.deepEqual(conjs([['A', 'a', 40, 0], ['B', 'b', 30, 0]]), [['conj_desligar', 'A', null, 'auto']])
// Único anúncio da campanha: nunca sozinho, vira aprovação que fala em pedir criativos ou desligar a campanha
assert.deepEqual(conjs([['A', 'a', 40, 0]]), [['conj_desligar', 'A', null, 'critica']])
assert.deepEqual(conjs([['A', 'a', 45, 0], ['B', 'b', 40, 0]]), [['conj_desligar', 'A', null, 'auto'], ['conj_desligar', 'B', null, 'critica']])
assert.deepEqual(conjs([['A', 'a', 60, 6], ['B', 'b', 60, 5], ['C', 'c', 25, 1]]), []) // abaixo do piso de gasto
const cartoes = (ads) => gerarSugestoesConta({ meta: linhas(ads), metas: { cpl: 30 }, conta: 'Colégio X' }).filter((x) => x.chave.startsWith('meta:conj_desligar:'))
const unico = cartoes([['A', 'a', 40, 0]])[0]
assert.equal(unico.paraCampanha, true)
assert.match(unico.titulo, /Pedir criativos ou desligar a campanha "FUNDO_ABO_WhatsApp"/)
// CTR baixo não é custo: segue a regra antiga (troca o criativo)
assert.deepEqual(conjs([['A', 'a', 32, 0]], { 'Número de cliques no link': '0' }), [['ad_trocar', 'A', null, 'manual']])
assert.equal(modoDoAgente({ chave: 'meta:conj_desligar:1', caminho: { adId: '1', adsetId: '2' } }), 'critica') // cartões antigos
for (const c of [unico, cartoes([['A', 'a', 40, 0], ['B', 'b', 30, 0]])[0]]) {
  assert.ok(!/undefined|NaN|"null"|null por|"\\"null/.test(JSON.stringify([c.titulo, c.acao, c.contexto, c.passos, c.evidencias])))
}

// Pedir criativo por conjunto: menos de 3 ativos e gaveta vazia; zero ativos também conta
const foto = (ativos, gaveta) => orcamentosDoStatus([{ ID: '2A', 'Nível': 'conjunto', 'Orçamento': 'ABO', 'Orçamento diário': 'R$ 20,00', 'Anúncios ativos': String(ativos), Gaveta: String(gaveta) }])
const pede = (orcamentos) => gerarSugestoesConta({ meta: linhas(bons), metas: { cpl: 30 }, conta: 'Colégio X', orcamentos }).filter((x) => x.chave.startsWith('meta:poucos_criativos:'))
assert.deepEqual([[2, 0], [2, 1], [3, 0], [0, 0]].map((f) => pede(foto(...f)).length), [1, 0, 0, 1])
assert.equal(pede(null).length, 0) // sem a foto do Meta não dá para saber da gaveta
assert.match(pede(foto(2, 0))[0].titulo, /^Pedir 1 criativo para o conjunto "A" \(só 2 ativos/)
assert.match(pede(foto(2, 0))[0].acao, /variações do "bom1"/)
assert.match(pede(foto(0, 0))[0].titulo, /Pedir 3 criativos .*nenhum ativo/)
assert.equal(pede(foto(0, 0))[0].prioridade, 'alta')
console.log('regua_campanha: ok')
