// Self-check da regra de mover verba entre campanhas: node scripts/remanejar_campanha.check.mjs
import assert from 'node:assert/strict'
import { gerarSugestoesConta, pendente } from '../public/dash-teste/vendor/playbookSugestoes.js'
import { modoDoAgente } from '../src/lib/otimizacoesAgente.js'

const somaDias = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const ontem = somaDias(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }), -1)
const brl = (v) => `R$ ${v.toFixed(2).replace('.', ',')}`
// [nome, gasto em 7 dias, conversões, { roas, tipo, verba, antigas }]: um conjunto e um anúncio por campanha.
// As conversões caem no último dia; com `antigas`, no mais velho da janela (nada nos últimos 3 dias).
const linhas = (camps, { conta = 'Loja X', fim = ontem } = {}) => camps.flatMap(([nome, gasto, conv, o = {}], i) => Array.from({ length: 7 }, (_, d) => {
  const n = d === (o.antigas ? 6 : 0) ? String(conv) : '0'
  const lead = o.tipo === 'Conversas'
  return {
    Dia: somaDias(fim, -d), 'Nome da conta': conta, account_id: '1', campaign_id: `1${i}`, adset_id: `2${i}`, ad_id: `3${i}`,
    'Nome da campanha': nome, 'Conjunto de Anúncio': `c${i}`, 'Nome do Anúncio': `a${i}`,
    'Valor investido': brl(gasto / 7), 'Impressões': '300', 'Número de cliques no link': '6', 'Tipo de resultado': o.tipo || 'Compras',
    'Objetivo de Campanha': lead ? 'OUTCOME_ENGAGEMENT' : 'OUTCOME_SALES',
    'Número de conversas iniciadas no Whatsapp': lead ? n : '0', 'Número de vendas': lead ? '0' : n, 'ROAS de vendas': String(o.roas ?? 5).replace('.', ','),
    'Status do Aúncio': 'ACTIVE', 'Status da Campanha': o.status || 'ACTIVE', 'Status do Conjunto de Anúncio': 'ACTIVE',
  }
}))
// Em ABO, o snapshot traz a verba no conjunto e também na campanha (a soma dos conjuntos).
const verbas = (camps, abo) => new Map(camps.flatMap(([, , , o = {}], i) => (abo ? [1, 2] : [1])
  .map((n) => [`${n}${i}`, { orc: abo ? 'ABO' : 'CBO', orcDia: o.verba === undefined ? 100 : o.verba }])))
const rodar = (camps, o = {}) => gerarSugestoesConta({ meta: linhas(camps, o), metas: { cpl: 1000, cac: 1000 }, conta: o.conta || 'Loja X', orcamentos: o.semVerba ? null : verbas(camps, o.abo) })
  .filter((s) => s.chave.startsWith('meta:camp_remanejar:'))
const troca = (camps, o) => rodar(camps, o).map(({ remanejar: r }) => [r.de.nome, r.para.nome, r.valor])

// Bio Cosméticos, 17 a 23/12/2026: média R$ 120,86, corte R$ 181,29
const bio = [
  ['FUNDO_ECOMMERCE', 3541.31, 35, { roas: 11.49, verba: 1039.12 }],
  ['FUNDO_NATAL', 2061.44, 15, { roas: 6.66, verba: 300 }],
  ['FUNDO_GOIAS', 561.13, 1, { roas: 1.11, verba: 86.4 }],
]
assert.deepEqual(troca(bio), [['FUNDO_GOIAS', 'FUNDO_ECOMMERCE', 17.28]])
assert.deepEqual(troca(bio, { abo: true }), [['FUNDO_GOIAS', 'FUNDO_ECOMMERCE', 17.28]]) // verba nos conjuntos
assert.deepEqual(rodar(bio, { abo: true })[0].remanejar.para.conjuntos, ['20']) // em ABO, vai a lista dos que rodam
const s = rodar(bio)[0]
assert.equal(modoDoAgente(s), 'critica') // nunca sozinho
assert.equal(modoDoAgente({ chave: s.chave }), 'manual') // sem os IDs
assert.equal(rodar(bio, { semVerba: true }).length, 0) // orçamento de agora desconhecido
assert.equal(rodar(bio, { conta: 'Nacional Kart' }).length, 0) // verba por unidade
assert.equal(rodar(bio, { fim: somaDias(ontem, -5) }).length, 0) // conta sem dado recente

const A = (o) => ['FUNDO_A', 500, 10, { roas: 5, ...o }], B = (o) => ['FUNDO_B', 400, 1, { roas: 1, ...o }]
assert.deepEqual(troca([A(), B()]), [['FUNDO_B', 'FUNDO_A', 20]])
assert.deepEqual(troca([A({ verba: 30 }), B()]), [['FUNDO_B', 'FUNDO_A', 6]]) // quem recebe também só muda 20%
assert.equal(rodar([A({ verba: null }), B()]).length, 0) // vitalício
assert.equal(rodar([A({ antigas: true }), B()]).length, 0) // quem recebe parou de converter
assert.equal(rodar([A(), B({ roas: 9 })]).length, 0) // ROAS de quem cede é maior
assert.equal(rodar([A(), B({ status: 'PAUSED' })]).length, 0)
assert.equal(rodar([['FUNDO_A', 100, 4], B()]).length, 0) // quem recebe tem menos de 5 conversões
assert.equal(rodar([A(), ['FUNDO_B', 70, 0]]).length, 0) // sem venda, mas gastou menos de 2× a média
assert.equal(rodar([A(), ['FUNDO_B', 140, 2]]).length, 0) // R$ 70 contra média de R$ 53: abaixo de 1,5×
// Não são comparáveis: etapa, remarketing, tipo de resultado, vaga
assert.equal(rodar([A(), ['MEIO_B', 400, 1]]).length, 0)
assert.equal(rodar([A(), ['FUNDO_RMKT_B', 400, 1]]).length, 0)
assert.equal(rodar([A(), B({ tipo: 'Conversas' })]).length, 0)
assert.equal(rodar([A(), ['FUNDO_VAGA_B', 400, 1]]).length, 0)
// Duas caras no mesmo grupo: só a pior, uma por vez
assert.deepEqual(troca([A({ verba: 1000 }), ['FUNDO_B', 200, 1, { roas: 1 }], ['FUNDO_C', 300, 1, { roas: 1 }]]), [['FUNDO_C', 'FUNDO_A', 20]])
assert.match(rodar([['FUNDO_A', 100, 10, { tipo: 'Conversas' }], ['FUNDO_B', 200, 1, { tipo: 'Conversas' }]])[0].passos[1], /qualificado/)

// A decisão vence 3 dias depois do último passo; reprovação de pessoa não volta
const d = (extra) => ({ chave: 'Conta|meta:camp_remanejar:10', decidida_em: '2026-12-20T11:00:00Z', created_by: null, ...extra })
const feita = { status: 'aceita', execucao_status: 'executada', aprovada_em: '2026-12-22T10:00:00Z', executada_em: '2026-12-22T11:00:00Z' }
assert.equal(pendente(d(feita), '2026-12-24'), false)
assert.equal(pendente(d(feita), '2026-12-25'), true)
assert.equal(pendente(d({ status: 'critica' }), '2026-12-30'), false)
assert.equal(pendente(d({ status: 'recusada', aprovada_em: '2026-12-21T10:00:00Z' }), '2026-12-30'), false) // reprovada na aba Aprovar
assert.equal(pendente(d({ status: 'recusada', aprovada_em: '2026-12-10T10:00:00Z' }), '2026-12-23'), true) // o agente recusou; a aprovação é de uma rodada anterior
console.log('remanejar_campanha: ok')
