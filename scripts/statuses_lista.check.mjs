// node scripts/statuses_lista.check.mjs — editor de status da lista do VertaTask
import assert from 'node:assert/strict'
import { prepararStatuses, chaveNova } from '../src/lib/statusesLista.js'

const orig = [
  { key: 'a fazer', label: 'A fazer', cor: '#4466ff', tipo: 'open', ordem: 0 },
  { key: 'em revisão', label: 'Em revisão', cor: '#aa8d80', tipo: 'custom', ordem: 1 },
  { key: 'complete', label: 'Concluído', cor: '#008844', tipo: 'closed', ordem: 2 },
]

// renomear muda só o rótulo; status novo ganha chave e `local`; ordem segue a tela
let r = prepararStatuses(orig, [
  { ...orig[0], label: 'Para fazer' },
  { label: 'Aguardando cliente', cor: '#cccccc', tipo: 'custom' },
  orig[1], orig[2],
])
assert.deepEqual(r.erros, [])
assert.equal(r.statuses[0].key, 'a fazer')
assert.equal(r.statuses[0].label, 'Para fazer')
assert.equal(r.statuses[0].local, undefined)
assert.deepEqual([r.statuses[1].key, r.statuses[1].local, r.statuses[1].ordem], ['aguardando cliente', true, 1])

// remover status com tarefas exige destino, e o destino vira troca
r = prepararStatuses(orig, [orig[0], orig[2]], { 'em revisão': 4 })
assert.deepEqual(r.erros, ['semDestino'])
r = prepararStatuses(orig, [orig[0], orig[2]], { 'em revisão': 4 }, { 'em revisão': 'a fazer' })
assert.deepEqual(r.trocas, { 'em revisão': 'a fazer' })
// status removido sem tarefas não precisa de destino
assert.deepEqual(prepararStatuses(orig, [orig[0], orig[2]], {}).erros, [])

// precisa de um aberto e um concluído; nome vazio e repetido barram
assert.ok(prepararStatuses(orig, [orig[0]]).erros.includes('semFechado'))
assert.ok(prepararStatuses(orig, [orig[2]]).erros.includes('semAberto'))
assert.ok(prepararStatuses(orig, [orig[0], { ...orig[1], label: ' a FAZER ' }, orig[2]]).erros.includes('nomeRepetido'))
assert.ok(prepararStatuses(orig, [{ ...orig[0], label: '' }, orig[2]]).erros.includes('semNome'))

// chave nova não repete (sem acento e maiúscula contam como iguais)
assert.equal(chaveNova('Em Revisao', ['em revisão']), 'em revisao 2')
console.log('ok')
