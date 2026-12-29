// Self-check da tela /otimizacoes: node scripts/otimizacoes_tela.check.mjs
import assert from 'node:assert/strict'
import { abaInicialDe, acoesDoItem, acoesEmMassa, agruparPorCliente, lerNumero, linkSeguro, metricaPrincipal, separarItens, temDecisaoEmMassa, tipoDoErro } from '../src/lib/otimizacoesTela.js'

for (const [t, n] of [['R$ 1.234,56', 1234.56], ['R$ 1,234.56', 1234.56], ['R$ 8,22', 8.22], ['8,2%', 8.2], ['30%', 30], ['8.295', 8295], ['sem conversão', null], ['', null]]) assert.equal(lerNumero(t), n, t)

const s = (chave, evidencias, titulo = '') => ({ chave, titulo, evidencias: evidencias.map(([label, valor]) => ({ label, valor })) })
const m = (...a) => { const r = metricaPrincipal(s(...a)); return r && [r.valor, r.ref, r.refTipo, r.bom] }
const janela = ['Janela analisada', '06/12 a 12/12']
assert.deepEqual(m('meta:conj_desligar:1', [janela, ['CPL', 'R$ 180,09'], ['Meta de CPL', 'R$ 80,00'], ['CPL médio da conta (14 dias)', 'R$ 112,69']]), [180.09, 80, 'meta', false])
assert.deepEqual(m('meta:ad_cpl_alto:1', [['CPL', 'R$ 30,00'], ['Meta de CPL', 'R$ 5,00'], ['CPL médio da conta (14 dias)', 'R$ 15,00']]), [30, 5, 'meta', false]) // Meta: a calculadora manda mesmo longe da média
assert.deepEqual(m('google:camp_cpl_alto:1', [['CPL', 'R$ 30,00'], ['Meta de CPL', 'R$ 5,00'], ['CPL médio da conta (14 dias)', 'R$ 15,00']]), [30, 15, 'media', false])
assert.deepEqual(m('meta:ad_cpl_alto:1', [['CPL', 'R$ 40,00'], ['Meta de CPL', 'R$ 30,00'], ['CPL médio da campanha (7 dias)', 'R$ 15,42']]), [40, 15.42, 'campanha', false])
assert.deepEqual(m('meta:ad_cpl_alto:1', [['CPL', 'R$ 40,00'], ['Meta de CPL', 'R$ 30,00'], ['CPL médio do conjunto (7 dias)', 'R$ 15,42']]), [40, 15.42, 'conjunto', false])
assert.deepEqual(m('Conta|meta:escalar:A::B', [['CPL 7 dias', 'R$ 0,61']], 'Escalar +20% o conjunto "B (x)" (CPL R$ 0,61, meta R$ 10,00)'), [0.61, 10, 'meta', true])
assert.deepEqual(m('meta:escalar:A::B', [['CPL 7 days', 'R$ 1,200.50']], 'Scale +20% (CPL R$ 1,200.50, target R$ 2,000.00)'), [1200.5, 2000, 'meta', true])
assert.deepEqual(m('meta:ad_trocar:1', [['Taxa de gancho', '8,2%']]), [8.2, 30, 'minimo', false])
assert.deepEqual(m('meta:ad_sem_conv:1', [janela, ['Gasto', 'R$ 168,00'], ['Conversões', '0']]), [168, null, null, false])
assert.deepEqual(m('meta:cpl_piorou:c', [['CPL atual', 'R$ 32,60'], ['CPL semana anterior', 'R$ 24,10']]), [32.6, 24.1, 'anterior', false])
assert.equal(m('meta:ad_pausar:1', []), null)

const d = (chave, extra) => ({ project_id: 'p', chave, payload: {}, ...extra })
const base = {
  criticas: [d('meta:escalar:viva', { status: 'critica' }), d('meta:escalar:velha', { status: 'critica' })],
  historico: [
    d('meta:ad_cpl_alto:1', { status: 'aceita', execucao_status: 'erro' }),
    d('meta:ad_pausar:2', { status: 'aceita', execucao_status: 'erro' }),
    d('meta:ad_cpl_alto:3', { status: 'aceita', execucao_status: 'executada', executada_em: '2026-12-01T00:00:00Z' }),
  ],
  pendentes: [{ projectId: 'p', chave: 'meta:poucos_criativos:c', prioridade: 'media' }],
  agora: Date.parse('2026-12-17T00:00:00Z'),
}
const hoje = { projectId: 'p', chave: 'meta:escalar:viva', contexto: 'números de hoje' }
const n = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.length]))
// Dash carregando ou com erro: nada vence, senão um clique arquivaria tudo
assert.deepEqual(n(separarItens(base)), { aprovar: 2, aprovarVencidas: 0, fazer: 1, erros: 2, errosVencidos: 0, agente: 0 })
assert.deepEqual(n(separarItens({ ...base, vigentes: new Map(), analisados: new Map() })), { aprovar: 2, aprovarVencidas: 0, fazer: 1, erros: 2, errosVencidos: 0, agente: 0 })
assert.deepEqual(n(separarItens({ ...base, vigentes: new Map([['p|meta:escalar:viva', hoje]]), analisados: new Map([['p', 1]]) })), { aprovar: 1, aprovarVencidas: 1, fazer: 1, erros: 1, errosVencidos: 1, agente: 0 })
assert.equal(separarItens({ ...base, vigentes: new Map([['p|meta:escalar:viva', hoje]]) }).aprovar.find((i) => i.s.chave === hoje.chave).s.contexto, 'números de hoje')
const g = (projectId, prioridade) => ({ projectId, s: { prioridade } })
assert.deepEqual(agruparPorCliente([g('b', 'media'), g('a', 'media'), g('c', 'alta'), g('b', 'media')], (i) => i.projectId).map((x) => x.titulo + x.itens.length), ['c1', 'a1', 'b2'])
assert.equal(tipoDoErro('The operation was aborted due to timeout'), 'tempo')
assert.equal(tipoDoErro('outra coisa'), null)

// O que cada botão faz: [sim, nao]. Um erro aqui gravaria a decisão errada.
const ops = (grupo, chave = 'meta:escalar:1') => { const a = acoesDoItem({ grupo, s: { chave, titulo: '', caminho: { adsetId: '1', adId: '2' } } }); return a && [a.sim?.op, a.nao?.op, !!a.nao?.pedeMotivo] }
assert.deepEqual(ops('critica'), ['aprovar', 'reprovar', true])
assert.deepEqual(ops('sugestao'), ['aceitar', 'recusar', true])
assert.deepEqual(ops('sugestao', 'meta:ad_trocar:1'), ['novaTarefa', 'recusar', true])
assert.deepEqual(ops('proxima', 'meta:ad_sem_conv:1'), ['aceitar', 'recusar', true])
assert.deepEqual(ops('fila'), [undefined, 'reprovar', true])
assert.deepEqual(ops('erro'), ['criarTarefa', 'reabrir', false])
assert.equal(ops('feito'), null)
// Em massa: cada linha leva a operação do próprio grupo, mesmo quando o botão é um só
const linha = (grupo, chave = 'meta:escalar:1') => ({ grupo, s: { chave, titulo: '', caminho: { adsetId: '1', adId: '2' } } })
const massa = (...l) => acoesEmMassa(l).map((a) => [a.chave, a.pedeMotivo, a.itens.map((i) => i.op).join()])
assert.deepEqual(massa(linha('critica'), linha('sugestao')), [['aprovar', false, 'aprovar,aceitar'], ['reprovar', true, 'reprovar,recusar']])
assert.deepEqual(massa(linha('fila'), linha('erro'), linha('feito')), [['criarTarefa', false, 'criarTarefa'], ['naoExecutar', true, 'reprovar'], ['reabrir', false, 'reabrir']])
// Troca de Reel: aprovar é uma por vez; em andamento não tem caixa. Gravação divide o "Dispensar" com a sugestão, que pede motivo.
const troca = { ...linha('critica'), d: { payload: { substitutos: [{ id: '1' }] } } }
assert.deepEqual(massa(troca, linha('critica')), [['aprovar', false, 'aprovar'], ['reprovar', true, 'reprovar,reprovar']])
assert.equal(temDecisaoEmMassa({ ...linha('fila'), d: { status: 'aceita', execucao_status: 'pendente', execucao_log: { troca: { novo_ad_id: '9' } } } }), false)
assert.deepEqual(massa(linha('gravar')).at(-1), ['dispensar', false, 'dispensarGravacao'])
assert.equal(temDecisaoEmMassa(linha('fila')), true)
assert.equal(abaInicialDe({ aprovar: [], fazer: [1], erros: [1] }), 'fazer')
const feito = { project_id: 'p', chave: 'meta:ad_sem_conv:9', status: 'aceita', execucao_status: 'executada', executada_em: new Date().toISOString() }
const [f] = separarItens({ historico: [feito], vigentes: new Map(), analisados: new Set(['p']) }).agente
assert.deepEqual([f.grupo, !!f.vencida], ['feito', false])
assert.equal(linkSeguro('https://app.clickup.com/t/1'), 'https://app.clickup.com/t/1')
for (const u of ['javascript:alert(1)', ' javascript:alert(1)', 'JaVaScRiPt:alert(1)//https://x', 'data:text/html,x', '', null, undefined]) assert.equal(linkSeguro(u), null, String(u))
console.log('otimizacoes_tela: ok')
