// Self-check da troca de vídeo de topo: node scripts/topo_substituto.check.mjs
import assert from 'node:assert/strict'
import { acoesDoItem, separarItens } from '../src/lib/otimizacoesTela.js'
import { alertasDe, codigoDoLink, datasDaLegenda, filtrarReels, nomeDoAnuncio, opcaoMarcada, ordenarReels, patchEscolha, vencido } from '../src/lib/topoSubstituto.js'

const hoje = '2026-12-23', pub = '2026-12-10T12:00:00+0000'
assert.equal(codigoDoLink('https://www.instagram.com/reel/DaXqqhpxeCy/'), 'DaXqqhpxeCy')
assert.equal(codigoDoLink('https://www.instagram.com/universopark/p/Ab-1_x/?a=1'), 'Ab-1_x')

const dia = (iso) => Date.parse(iso)
assert.deepEqual(datasDaLegenda('Sábado, 14/12, às 18h', pub), [dia('2026-12-14')])
assert.deepEqual(datasDaLegenda('Até 05/01!', pub), [dia('2027-01-05')]) // virada do ano
assert.deepEqual(datasDaLegenda('dia 3 de março de 2026', pub), [dia('2026-03-03')])
assert.deepEqual(datasDaLegenda('Atendimento 24/7, 1/2 kg, 10/10/10/10', pub), [])
assert.equal(vencido('Só até 15/12', pub, hoje), 'data')
assert.equal(vencido('Só até 23/12', pub, hoje), null) // vale hoje
assert.equal(vencido('De 15/12 a 05/01', pub, hoje), null)
assert.equal(vencido('É neste sábado, vem!', pub, hoje), 'prazo')
assert.equal(vencido('Conheça o parque', pub, hoje), null)
assert.equal(vencido('A OPERAÇÃO BLACK chegou', '2026-11-13T00:00:00Z', hoje), 'epoca')
assert.equal(vencido('Especial de Natal', pub, hoje), null) // ainda dá tempo
assert.equal(vencido('Especial de Natal', pub, '2026-12-26'), 'epoca')
assert.equal(vencido('Moto na cor black', pub, hoje), null)
assert.deepEqual(alertasDe('Casal em 12x de R$ 83,25, clima de Natal', pub), ['cita oferta, preço ou condição: confira se ainda vale', 'cita época do ano: natal'])

const texto = 'Já imaginou entrar em uma arena de verdade, com obstáculos e adrenalina?'
const m = (id, extra = {}) => ({ id, media_product_type: 'REELS', timestamp: pub, caption: '', permalink: `https://www.instagram.com/reel/COD${id}/`, ...extra })
const anuncios = [
  { name: 'AD01', creative: { source_instagram_media_id: '1' } },
  { name: 'AD02 - tour - COD2', creative: {} },
  { name: 'AD03', creative: { instagram_permalink_url: 'https://www.instagram.com/p/COD3/' } },
  { name: 'AD04', creative: { body: `${texto} 🤩 outro final` } },
]
const f = filtrarReels({
  hoje, anuncios, jaPropostos: ['5'],
  midias: [m('1'), m('2'), m('3'), m('4', { caption: texto.toUpperCase() }), m('5'), m('6', { timestamp: '2026-08-01T00:00:00+0000' }),
    m('7', { boost_eligibility_info: { eligible_to_boost: false } }), m('8', { caption: 'Até 15/12' }), m('9', { media_product_type: 'FEED' }), m('10')],
})
assert.deepEqual(f.livres.map((x) => x.id), ['10'])
assert.deepEqual(f.descartados, { ja_anunciado: 4, ja_proposto: 1, antigo: 1, instagram_nao_deixa_anunciar: 1, data_vencida: 1 })

const r = (id, gancho, views = 1000) => ({ id, gancho, views })
const o = ordenarReels([r('a', 40), r('b', 60), r('c', 90, 50), r('d', 55), r('e', null)], [40, 60, 90, 55, 30])
assert.equal(o.corte, 55)
assert.deepEqual(o.bons.map((x) => x.id), ['b', 'd'])
assert.equal(nomeDoAnuncio({ hoje, angulo: 'família no parque', permalink: 'https://www.instagram.com/reel/AbC/' }), '2026-12-23_Reels_FamiliaNoParque_AbC')

// ── Cartão ──
const payload = { substitutos: [{ id: 'x' }, { id: 'y' }], topo: true }
const pedido = { id: 1, project_id: 'p', chave: 'meta:topo_gancho:9', status: 'critica', payload }
assert.equal(opcaoMarcada(pedido).id, 'x')
assert.equal(opcaoMarcada(pedido, 'sumiu').id, 'x')
assert.deepEqual(patchEscolha(pedido, 'y'), { payload: { ...payload, substituto_escolhido: 'y' } })
assert.deepEqual(patchEscolha({ payload: {} }, 'y'), {}) // os outros pedidos não mudam

const sep = (d) => separarItens({ historico: [d] })
const naFila = { ...pedido, status: 'aceita', execucao_status: 'pendente' }
assert.equal(acoesDoItem(sep(naFila).agente[0]).nao.op, 'reprovar')
const trocando = { ...naFila, execucao_log: { troca: { novo_ad_id: '77' } } }
assert.deepEqual(acoesDoItem(sep(trocando).agente[0]), { dica: 'trocando' }) // cancelar agora deixaria os dois no ar
const gravar = { ...pedido, status: 'aceita', execucao_status: 'executada', executada_em: '2026-12-20T00:00:00Z', execucao_log: { gravar: { motivo: 'nada serviu', titulo: 'Gravar vídeo de topo', acao: 'Gravar' } } }
const g = sep(gravar).fazer
assert.deepEqual([g.length, g[0].grupo, g[0].s.titulo, g[0].s.tipo], [1, 'gravar', 'Gravar vídeo de topo', 'Subir Criativo'])
assert.deepEqual([acoesDoItem(g[0]).sim.op, acoesDoItem(g[0]).nao.op], ['criarTarefa', 'dispensarGravacao'])
assert.equal(sep({ ...gravar, clickup_task_url: 'https://x' }).fazer.length, 0)
assert.equal(sep({ ...gravar, execucao_log: { gravar: { dispensado: true } } }).fazer.length, 0)
console.log('topo_substituto: ok')
