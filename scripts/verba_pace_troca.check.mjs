// Self-check do aumento de verba (cabe no orçamento do cliente ou sai de outra campanha): node scripts/verba_pace_troca.check.mjs
import assert from 'node:assert/strict'
import { gerarSugestoesConta, pendente } from '../public/dash-teste/vendor/playbookSugestoes.js'
import { modoDoAgente } from '../src/lib/otimizacoesAgente.js'
import { bolsaDaCampanha, pacesDaRpc, paceDoProjeto, folgaDaConta, orcamentoVigente } from '../src/lib/paceVerba.js'

const somaDias = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const perto = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} != ${b}`)

// ─── Folga do orçamento ──────────────────────────────────────────────────────
const H = '2026-12-25' // faltam 7 dias (25 a 31)
const linha = (o) => ({ project_id: 'p', roi: 3000, plano: null, contas: [{ canal: 'meta', conta: 'A', mes: 1000, periodo: 400, ult3: 90 }, { canal: 'google', conta: 'G', mes: 465, periodo: 100, ult3: 60 }], ...o })
let p = paceDoProjeto(linha(), H)
perto(p.gasto, 1000 * 1.135 + 465); assert.equal(p.restantes, 7) // Meta com 13,5% de imposto, Google sem
perto(p.ritmo, 30 * 1.135 + 20); perto(p.necessario, 200); perto(p.folga, 200 - 54.05)
// A folga se divide pelo ritmo e a soma das partes é a folga
perto(folgaDaConta(p, 'meta', 'A') + folgaDaConta(p, 'google', 'G'), p.folga)
assert.equal(folgaDaConta(p, 'meta', 'outra'), 0); assert.equal(folgaDaConta(null, 'meta', 'A'), 0)
assert.equal(paceDoProjeto(linha({ roi: 1000 }), H).folga, 0) // já passou do orçamento
// Plano do meio do mês: conta o gasto do período mais o "Valor já usado" antes dele
const plano = { startDate: '2026-12-16', endDate: '2026-12-31', impostoMeta: 0, accounts: [{ orcamentoTotal: 4000, valorJaUsado: 2800 }] }
p = paceDoProjeto(linha({ plano }), H); assert.equal(p.fonte, 'plano'); perto(p.gasto, 2800 + 400 + 100)
assert.equal(paceDoProjeto(linha({ plano: { ...plano, endDate: '2026-12-20' } }), H).fonte, 'roi') // plano vencido
assert.equal(orcamentoVigente({ roi: { media_orcamento: 9 }, hoje: '2027-01-01', ref: '2027-01-01' }).de, '2027-01-01') // dia 1 já é o mês novo
assert.equal(pacesDaRpc({ hoje: H, projetos: [linha({ roi: null })] }).size, 0); assert.equal(pacesDaRpc(null).size, 0)

// ─── Meta ────────────────────────────────────────────────────────────────────
const ontem = somaDias(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }), -1)
const brl = (v) => `R$ ${v.toFixed(2).replace('.', ',')}`
// [conjunto, gasto em 7 dias, conversas por dia, { camp }]
const meta = (cjs, { conta = 'Loja X', fim = ontem } = {}) => cjs.flatMap(([nome, gasto, porDia, o = {}], i) => Array.from({ length: 7 }, (_, d) => ({
  Dia: somaDias(fim, -d), 'Nome da conta': conta, account_id: '1', campaign_id: `c${o.camp || 'FUNDO_X'}`, adset_id: `2${i}`, ad_id: `3${i}`,
  'Nome da campanha': o.camp || 'FUNDO_X', 'Conjunto de Anúncio': nome, 'Nome do Anúncio': `a${i}`, 'Valor investido': brl(gasto / 7),
  'Impressões': '3000', 'Número de cliques no link': '60', 'Tipo de resultado': 'Conversas', 'Objetivo de Campanha': 'OUTCOME_ENGAGEMENT',
  'Número de conversas iniciadas no Whatsapp': String(porDia), 'Número de vendas': '0',
  'Status do Aúncio': 'ACTIVE', 'Status da Campanha': 'ACTIVE', 'Status do Conjunto de Anúncio': o.status || 'ACTIVE',
})))
const pace = (folga, conta = 'Loja X') => ({ orcamento: 3000, de: '2026-12-01', ate: '2026-12-31', restantes: 7, imposto: 13.5, gasto: 1000, ritmo: 100, necessario: 100 + folga, folga, ritmoPorConta: { [`meta|${conta}`]: 100, [`google|${conta}`]: 100 } })
const verbas = (cjs, dia = 30) => new Map([...cjs.map((_, i) => [`2${i}`, { orc: 'ABO', orcDia: dia }]), ['cFUNDO_X', { orc: 'ABO', orcDia: 90 }]])
const RE = /(escalar|perda_orcamento|trocar_verba):/
const rodar = (cjs, o = {}) => gerarSugestoesConta({
  meta: meta(cjs, o), metas: { cpl: 20 }, conta: o.conta || 'Loja X', orcamentos: o.verbas || verbas(cjs, o.dia), ...('pace' in o ? { pace: o.pace } : {}),
}).filter((s) => RE.test(s.chave))
const resumo = (l) => l.map((s) => (s.remanejar ? ['troca', s.remanejar.de.nome, s.remanejar.para.nome, s.remanejar.valor] : ['pace', s.caminho.conjunto]))
const bom = ['bom', 210, 6] // R$ 5
const caro = ['caro', 210, 4] // R$ 7,50: dentro da meta de 20 e 1,5x o do bom (mais caro que isso, outras regras já desligam)

// 1) Cabe no orçamento: aumenta. O +20% de R$ 30 custa R$ 6,81 no cartão, com o imposto
assert.deepEqual(resumo(rodar([bom, caro], { pace: pace(6.82) })), [['pace', 'bom']])
// 2) Não cabe: tira do mais caro e soma no melhor, o total não muda
assert.deepEqual(resumo(rodar([bom, caro], { pace: pace(6.8) })), [['troca', 'caro', 'bom', 6]])
let [s] = rodar([bom, caro], { pace: pace(0) })
assert.equal(s.chave, 'meta:trocar_verba:20'); assert.equal(s.condicao, 'troca'); assert.equal(modoDoAgente(s), 'critica')
assert.deepEqual([s.remanejar.de, s.remanejar.para].map((x) => [x.adsetId, x.orcDia, x.novo]), [['21', 30, 24], ['20', 30, 36]])
assert.match(s.titulo, /para o conjunto "bom", tirando do conjunto "caro"/); assert.doesNotMatch(JSON.stringify(s), /[—–]|undefined|NaN/)
assert.equal(modoDoAgente({ ...s, remanejar: { de: {}, para: s.remanejar.para } }), 'manual') // sem o ID de quem cede
// Nem folga nem de quem tirar: não sugere
assert.deepEqual(rodar([bom], { pace: pace(0) }), [])
assert.deepEqual(rodar([bom, ['quase', 210, 5]], { pace: pace(0) }), []) // R$ 6 contra R$ 5: abaixo de 1,5x
// Orçamento não carregou: nada. Cliente sem orçamento cadastrado: só a troca
assert.deepEqual(rodar([bom, caro]), [])
assert.deepEqual(resumo(rodar([bom, caro], { pace: null })), [['troca', 'caro', 'bom', 6]])
// Folga para um só: vai para o melhor
assert.deepEqual(resumo(rodar([['b2', 210, 5], bom], { pace: pace(7) })), [['pace', 'bom']])
// Quem não pode ceder: pausado, outra etapa, vaga, verba no mínimo, verba fixa por unidade, conta sem dado recente
for (const o of [{ status: 'PAUSED' }, { camp: 'MEIO_Y' }, { camp: 'FUNDO_VAGA_Y' }]) assert.deepEqual(rodar([bom, ['caro', 210, 4, o]], { pace: pace(0) }), [])
assert.deepEqual(rodar([bom, caro], { pace: pace(0), dia: 7 }), [])
assert.deepEqual(rodar([bom, caro], { pace: pace(0, 'Nacional Kart'), conta: 'Nacional Kart' }), [])
assert.deepEqual(rodar([bom, caro], { pace: pace(0), fim: somaDias(ontem, -5) }), [])
// CBO: a verba é da campanha, então dois conjuntos bons dela dão uma sugestão só e um não cede para o outro
const cbo = new Map([['cFUNDO_X', { orc: 'CBO', orcDia: 60 }], ['cFUNDO_Y', { orc: 'CBO', orcDia: 40 }]])
s = rodar([bom, caro], { pace: pace(50), verbas: cbo })
assert.deepEqual(resumo(s), [['pace', 'bom']]); assert.match(s[0].acao, /R\$\s60,00 para R\$\s72,00/)
;[s] = rodar([bom, ['caro', 210, 4, { camp: 'FUNDO_Y' }]], { pace: pace(0), verbas: cbo })
assert.deepEqual([s.remanejar.de.campaignId, s.remanejar.para.campaignId, s.remanejar.valor], ['cFUNDO_Y', 'cFUNDO_X', 8])

// ─── Google ──────────────────────────────────────────────────────────────────
// [campanha, gasto em 7 dias, conversões por dia, { orc, status }]; a primeira perde 40% das impressões por orçamento
const google = (camps) => camps.flatMap(([nome, gasto, porDia, o = {}], i) => Array.from({ length: 7 }, (_, d) => ({
  Data: somaDias(ontem, -d), 'Nome da conta': 'Loja X', customer_id: '123', campaign_id: `9${i}`, Campanha: nome, Gasto: brl(gasto / 7), 'Impressões': '100', Cliques: '10',
  'Conversões': String(porDia), '% de perda por orçamento': i ? '0%' : '40%', 'Orçamento diário': '30', 'ID do orçamento': o.orc || `b${i}`, 'Veiculação da campanha': o.status || 'ACTIVE',
})))
const rodarG = (camps, pc) => gerarSugestoesConta({ google: google(camps), metas: { cpl: 20 }, conta: 'Loja X', pace: pc }).filter((x) => RE.test(x.chave))
const temPerda = rodarG([['Pesquisa A', 210, 6]], pace(50))
assert.equal(temPerda.length, 1, 'a fixture do Google precisa disparar a regra'); assert.equal(temPerda[0].condicao, 'pace')
const caraG = (o) => ['Pesquisa B', 210, 2, o]
;[s] = rodarG([['Pesquisa A', 210, 6], caraG()], pace(0))
assert.deepEqual([s.chave, s.remanejar.de.campaignId, s.remanejar.valor, modoDoAgente(s)], ['google:trocar_verba:90', '91', 6, 'critica'])
assert.deepEqual(rodarG([['Pesquisa A', 210, 6]], pace(0)), [])
assert.deepEqual(rodarG([['Pesquisa A', 210, 6, { orc: 'x' }], caraG({ orc: 'x' })], pace(0)), []) // orçamento compartilhado
assert.deepEqual(rodarG([['Pesquisa A', 210, 6], caraG({ status: 'PAUSED' })], pace(0)), [])
assert.deepEqual(rodarG([['Pesquisa A', 210, 6], ['Pesquisa Institucional', 210, 2]], pace(0)), [])

// ─── Orçamento por unidade (Nacional Kart) ───────────────────────────────────
const un = (nome, m, g, pct = 13) => ({ nome, meta: m, metaImposto: pct, google: g, googleImposto: 0, contaGoogle: `NK - ${nome}` })
const nk = { project_id: 'nk', roi: 60000, plano: null, unidades: { unidades: [un('Morumbi', 6000, 2000), un('Tietê', 3000, 1000), un('Goiânia', 4000, 1000, 13.5)] },
  campanhas: [{ campanha: 'Fundo_Morumbi', mes: 4350, ult3: 261 }, { campanha: '[TOPO][MORUMBI]', mes: 435, ult3: 0 }, { campanha: 'Fundo_ABO_Tiete', mes: 3000, ult3: 87 }, { campanha: 'Fundo_Morumbi_Goiania', mes: 999, ult3: 9 }],
  contas: [{ canal: 'meta', conta: 'NK', mes: 8784, ult3: 357 }, { canal: 'google', conta: 'NK - Morumbi', mes: 1300, ult3: 60 }] }
const pnk = pacesDaRpc({ hoje: H, projetos: [nk] }).get('nk')
const bolsa = (canal, conta, camp) => bolsaDaCampanha(pnk, canal, conta, camp)
let b = bolsa('meta', 'NK', 'Fundo_LEADS_Morumbi')
perto(b.pace.gasto, 4785 / 0.87); perto(b.pace.ritmo, 100); assert.equal(b.folga, 0); assert.equal(b.pace.orcamento, 6000) // R$ 4.785 de anúncio = R$ 5.500 com o imposto
assert.equal(bolsa('meta', 'NK', 'Fundo_ABO_Tiete').folga, 0) // acento não importa, e a unidade já passou da verba
perto(bolsa('meta', 'NK', 'Fundo_Goiania_LP').folga, 4000 / 7) // imposto de 13,5%, sem gasto
perto(bolsa('google', 'NK - Morumbi', 'x').folga, 700 / 7 - 20); assert.equal(bolsa('google', 'NK - Penha', 'x'), null)
for (const c of ['Fundo_Geral', 'Fundo_Morumbi_Goiania']) assert.equal(bolsa('meta', 'NK', c), null) // sem unidade ou de duas
// No motor: Goiânia tem verba e recebe; Tietê, no mesmo relatório e com o mesmo custo, não. O texto cita a unidade
const lojas = [['go', 210, 6, { camp: 'FUNDO_Goiania' }], ['ti', 210, 6, { camp: 'FUNDO_Tiete' }], ['ge', 210, 6, { camp: 'FUNDO_Geral' }]]
s = rodar(lojas, { pace: pnk, conta: 'Nacional Kart' })
assert.deepEqual(resumo(s), [['pace', 'go']]); assert.match(s[0].contexto, /da unidade Goiânia/); assert.doesNotMatch(JSON.stringify(s), /undefined|NaN|\[object/)
assert.equal(s[0].pace.orcamento, 4000)

// Troca recusada pelo agente reabre depois de 3 dias, como as outras de remanejar
const st = { chave: 'meta:trocar_verba:20', status: 'aceita', execucao_status: 'executada', decidida_em: `${somaDias(H, -4)}T12:00:00Z` }
assert.equal(pendente(st, H), true); assert.equal(pendente({ ...st, decidida_em: `${somaDias(H, -1)}T12:00:00Z` }, H), false)
console.log('verba_pace_troca: ok')
