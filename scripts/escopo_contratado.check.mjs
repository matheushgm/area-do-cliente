// Self-check das regras de Dados do cliente: node scripts/escopo_contratado.check.mjs
import assert from 'node:assert/strict'
import { idsDosServicos, escopoDoProjeto, contasPorCanal, pendenciasDoCadastro, periodoDe } from '../src/lib/escopoContratado.js'

const CFG = [
  { id: 'meta_ads', label: 'Gestão de Meta Ads' },
  { id: 'google_ads', label: 'Gestão de Google Ads' },
  { id: 'criacao_roteiros', label: 'Criação de Roteiros de Criativos', sub: [{ key: 'imagemQty' }, { key: 'videoQty' }] },
  { id: 'edicao_criativos', label: 'Edição de Criativos', sub: [{ key: 'estaticosQty' }, { key: 'videoQty' }] },
  { id: 'consultoria', label: 'Consultoria' },
  { id: 'landing_page', label: 'Criação de Landing Page', sub: [{ key: 'qty' }] },
]

const p = {
  id: 'p1',
  services: ['Gestão de Meta Ads', 'Gestão de Google Ads', 'Edição de Criativos', 'Consultoria', 'Serviço apagado'],
  servicesData: { criacao_roteiros: { imagemQty: '6', videoQty: '0' }, edicao_criativos: { estaticosQty: '' }, landing_page: { qty: '2' } },
  contractModel: 'assessoria', contractValue: 3000, hasSalesTeam: false,
}

// Rótulo e id juntos, na ordem do config; rótulo desconhecido some.
assert.deepEqual(idsDosServicos(p, CFG), ['meta_ads', 'google_ads', 'criacao_roteiros', 'edicao_criativos', 'consultoria', 'landing_page'])

const esc = escopoDoProjeto(p, CFG)
assert.deepEqual(esc.map((g) => g.id), ['midia', 'producao', 'outros'])
const roteiros = esc[1].servicos.find((s) => s.id === 'criacao_roteiros')
assert.deepEqual(roteiros.itens.map((i) => i.key), ['imagemQty']) // zero não conta
assert.equal(esc[1].servicos.find((s) => s.id === 'edicao_criativos').itens.length, 0)
assert.equal(esc[0].servicos[0].canal, 'meta')

assert.equal(periodoDe('landing_page', {}), 'contrato')
assert.equal(periodoDe('criacao_roteiros', undefined), 'mes')
assert.equal(periodoDe('landing_page', { periodo: 'mes' }), 'mes')

const contas = contasPorCanal(
  { A: { projectId: 'p1' }, B: { projectId: 'p1', hidden: true }, C: { projectId: 'p2' }, D: { projectId: 'p1' } },
  { A: ['meta'], B: ['google'], C: ['google'], D: [] }, 'p1')
assert.deepEqual(contas, { meta: ['A', 'D'], google: ['D'] }) // D sem dado: entra nos dois
const soMeta = contasPorCanal({ A: { projectId: 'p1' } }, { A: ['meta'] }, 'p1')

const pend = pendenciasDoCadastro(p, CFG, soMeta)
const chaves = pend.faltando.map((f) => f.servico ? `${f.chave}:${f.servico}` : f.chave)
assert.ok(chaves.includes('conta:google_ads'))
assert.ok(!chaves.includes('conta:meta_ads'))
assert.ok(chaves.includes('quantidade:edicao_criativos'))
assert.ok(!chaves.includes('timeVendas')) // "não" é resposta
assert.ok(chaves.includes('cnpj'))
// Sem contas lidas, as pendências de conta não entram.
assert.equal(pendenciasDoCadastro(p, CFG, null).faltando.filter((f) => f.chave === 'conta').length, 0)
assert.equal(pend.total - pend.faltando.length, pend.feitos)

console.log('escopo_contratado: ok')
