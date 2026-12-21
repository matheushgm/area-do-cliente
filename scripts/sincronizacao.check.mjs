// node scripts/sincronizacao.check.mjs — regras puras da sincronização com o ClickUp
import assert from 'node:assert/strict'
import { comHora, ms } from '../api/_tarefas_clickup_map.js'
import { agruparFila } from '../api/_tarefas_push_core.js'

// Regra das 04:00: data sem hora no ClickUp fica às 04:00 de São Paulo (07:00 UTC)
assert.equal(comHora(Date.UTC(2026, 0, 10, 7, 0, 0)), false)
assert.equal(comHora(Date.UTC(2026, 0, 10, 15, 30, 0)), true)
assert.equal(comHora(null), false)
assert.equal(ms('1767999600000'), '2026-01-09T23:00:00.000Z')

// Fila: 'atualizar' da mesma tarefa viram uma unidade (união dos campos, posição do último);
// 'atualizar' e relação de tarefa com 'excluir' na rodada são cancelados
const fila = [
  { id: 1, operacao: 'atualizar', tarefa_id: 'A', campos: ['titulo'], tentativas: 0 },
  { id: 2, operacao: 'criar', tarefa_id: 'B' },
  { id: 3, operacao: 'atualizar', tarefa_id: 'A', campos: ['status'], tentativas: 2 },
  { id: 4, operacao: 'excluir', tarefa_id: 'C' },
  { id: 5, operacao: 'atualizar', tarefa_id: 'C', campos: ['titulo'] },
  { id: 6, operacao: 'relacionar', tarefa_id: 'D', payload: { tarefa_id: 'D', relacionada_id: 'C' } },
]
const { unidades, canceladas } = agruparFila(fila)
assert.deepEqual(canceladas.map((c) => c.id), [5, 6])
assert.deepEqual(unidades.map((u) => u.ids), [[2], [1, 3], [4]])
const a = unidades.find((u) => u.item.tarefa_id === 'A')
assert.deepEqual(a.item.campos.sort(), ['status', 'titulo'])
assert.equal(a.item.tentativas, 2)

// Estrutura (migration 184): criar + renomear da mesma lista viram uma unidade, na posição do criar
const est = agruparFila([
  { id: 10, operacao: 'pasta', campos: ['criar'], payload: { pasta_id: 'P' } },
  { id: 11, operacao: 'lista', campos: ['criar'], payload: { lista_id: 'L' } },
  { id: 12, operacao: 'criar', tarefa_id: 'T' },
  { id: 13, operacao: 'lista', campos: ['nome'], payload: { lista_id: 'L' } },
])
assert.deepEqual(est.unidades.map((u) => u.ids), [[10], [11, 13], [12]])
assert.deepEqual(est.unidades[1].item.campos, ['criar', 'nome'])
console.log('ok')
