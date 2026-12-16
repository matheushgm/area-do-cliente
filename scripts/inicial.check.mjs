// Confere as regras da Inicial com números reais de 09 a 15/12/2026 (dash_daily).
// Rodar: node scripts/inicial.check.mjs
import assert from 'node:assert/strict'
import {
  ehVaga, mapaDeContas, fundoSemConversao, cplPorProjeto, janelaCpl, acimaDoCpl, tendencia3d, paceDosProjetos,
} from '../src/lib/inicial.js'

const HOJE = '2026-12-16'
const CONTA = 'MEDCARE SHOP'
const FUNDO = 'AF_FUNDO_CBO_CAPTACAO_LEADS_LP'
const VAGA = 'RH_VAGA_PRE_VENDEDOR_FORM_GYN'
// dia, gasto fundo, conversões fundo, gasto vaga, conversões vaga (texto, como vem do banco)
const DIAS = [
  ['2026-12-09', '74.78', '3', '5.61', '3'], ['2026-12-10', '63.55', '2', '5.29', '1'],
  ['2026-12-11', '45.8', '0', '5.5', '2'], ['2026-12-12', '38.61', '1', '3.15', '0'],
  ['2026-12-13', '80.91', '0', '8.86', '5'], ['2026-12-14', '60.17', '0', '7.35', '0'],
  ['2026-12-15', '87.71', '0', '6.69', '2'],
]
const linha = (day, campaign, spend, conv) => ({ channel: 'meta', account: CONTA, day, campaign, spend, conv, clicks: 0, lpv: 0 })
const linhas = DIAS.flatMap(([d, gf, cf, gv, cv]) => [linha(d, FUNDO, gf, cf), linha(d, VAGA, gv, cv)])
const contas = mapaDeContas([{ account_name: CONTA, project_id: 'medcare', hidden: false }])
const metas = new Map([['medcare', 21.93]])

// Nomes reais: os de vaga saem, produto com "RH" no meio do nome fica.
for (const c of [VAGA, 'VAGAS_ABO_Leads_VagasDezembro', 'RH_ABO_Leads_VagaVendedor', 'campanha de vaga',
  'lf-fundo-cbo-formulario-vaga-de-emprego', 'RH_FUNDO_LEAD_ESTAGIO-COMERCIAL-ARQENG_SET26']) assert.ok(ehVaga(c), c)
for (const c of [FUNDO, '[CONVERSÃO] CAMPANHA RH E DP BM - 01', 'lf-fundo-cbo-WhatsApp- Consórcio', '', null]) assert.ok(!ehVaga(c), String(c))

// Fundo: sem conversão em 3 dias, última em 12/12.
const [f] = fundoSemConversao(linhas, { dias: 3, hoje: HOJE, contas })
assert.equal(f.conta, CONTA)
assert.equal(f.gasto.toFixed(2), '228.79')
assert.equal(f.ultimaConversao, '2026-12-12')
// Campanha de vaga com FUNDO no nome não conta como fundo que converteu.
const comVagaFundo = [...linhas, linha('2026-12-15', 'RH_FUNDO_LEAD_VAGAS-SITE', '5', '4')]
assert.equal(fundoSemConversao(comVagaFundo, { dias: 3, hoje: HOJE, contas }).length, 1)

// CPL de 7 dias: 451,53 ÷ 6 = 75,26 (com as vagas dava 26,00).
const cpl = cplPorProjeto(linhas, { ...janelaCpl('7d', HOJE), contas, metas })
assert.equal(cpl[0].conv, 6)
assert.ok(Math.abs(cpl[0].cpl - 75.26) < 0.01)
assert.equal(acimaDoCpl(cpl).length, 1)

// Tendência: 0 contra 3 = queda (com as vagas dava 7 contra 6, estável).
const [t] = tendencia3d(linhas, { hoje: HOJE, contas, metas })
assert.deepEqual([t.conv3, t.conv0, t.tendencia], [0, 3, 'queda'])

// Pace continua somando a verba da vaga: 493,98.
const orcamentos = new Map([['medcare', { valor: 1500, de: '2026-12-01', ate: '2026-12-31', fonte: 'roi' }]])
assert.equal(paceDosProjetos(linhas, { hoje: HOJE, contas, orcamentos })[0].gasto.toFixed(2), '493.98')

console.log('inicial.check: ok')
