// Chaves do Planejador/Capacidade (21/12/2026): pessoa = id do perfil, capacidade da config
// pelo perfil e, enquanto houver, pela chave antiga (clickup_user_id); relatório pelo perfil e pelo projeto.
import assert from 'node:assert/strict'
import { capacidadeDe, planejarParaPessoa, resumirConcluida } from '../api/_atividades_engine.js'
import { tarefaParaClickUp } from '../api/_atividades_fonte.js'

const P = '11111111-1111-4111-8111-111111111111'
const cfg = { capacidade_padrao_horas_dia: 6, capacidade_por_pessoa: { [P]: 4, 123: 8 } }
assert.equal(capacidadeDe([P, 123], cfg), 4)                       // perfil vence a chave antiga
assert.equal(capacidadeDe(['22222222-2222-4222-8222-222222222222', 123], cfg), 8) // só a antiga
assert.equal(capacidadeDe([null, undefined], cfg), 6)              // padrão

const r = planejarParaPessoa({ chave: P, capacidadeChaves: [P, 123], tasks: [], config: cfg, hoje: '2026-12-21' })
assert.equal(r.chave, P)
assert.equal(r.capacidadeDia, 4)

const mapas = {
  listas: new Map([['L', { id: 'L', nome: 'Geral', pasta_id: 'F' }]]),
  pastas: new Map([['F', { id: 'F', nome: 'Cliente X', project_id: 'PRJ' }]]),
  projetos: new Map([['PRJ', { id: 'PRJ', company_name: 'Cliente X' }]]),
  perfis: new Map([[P, { id: P, name: 'Ana', clickup_user_id: null }]]),
}
const row = { id: 'T1', lista_id: 'L', titulo: 'x', status: 'feito', status_tipo: 'closed', responsaveis: [P], data_conclusao: '2026-12-20T15:00:00Z', created_at: '2026-12-19T15:00:00Z' }
const t = tarefaParaClickUp(row, mapas)
assert.equal(t.id, 'T1')
const c = resumirConcluida(t)
assert.deepEqual(c.assignees.map((a) => a.id), [P])                // quem não tem ClickUp aparece pelo perfil
assert.equal(c.projetoId, 'PRJ')
console.log('atividades_chaves: ok')
