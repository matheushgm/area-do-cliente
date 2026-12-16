// Confere o passo da ata como rascunho de tarefa: ida e volta dos campos, o que trava a aprovação e o que o cliente não vê.
// Uso: node scripts/atas_tarefas.check.mjs   (sem saída = tudo certo)
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { passosPublicos } from '../api/_ata_publica.js'

const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { tarefaDoPasso, editarPasso, camposFaltando } = await vite.ssrLoadModule('/src/lib/atasTarefas.js')
  const membros = new Map([['a', { name: 'Ana' }], ['b', { name: 'Bruno' }]])
  const padrao = { listaId: 'geral', clienteId: 'cli' }
  const passo = { id: '1', lado: 'agencia', title: 'Subir LP', owner: '', due_date: '', done: false }

  assert.deepEqual(camposFaltando(tarefaDoPasso(passo, padrao)), ['responsaveis', 'data_vencimento'])
  assert.deepEqual(camposFaltando(tarefaDoPasso({ ...passo, title: ' ', lado: 'cliente' }, padrao)), ['titulo', 'data_vencimento'], 'passo do cliente vai para o usuário Cliente')
  assert.deepEqual(camposFaltando(tarefaDoPasso({ ...passo, lado: 'cliente', due_date: '2026-12-20' }, { listaId: 'geral' })), ['responsaveis'], 'sem usuário Cliente também trava')

  const cheio = editarPasso(passo, { titulo: 'Subir LP nova', responsaveis: ['a', 'b'], data_vencimento: '2026-12-20T12:00:00', prioridade: 'high', descricao: 'interno' }, membros)
  assert.equal(cheio.title, 'Subir LP nova')
  assert.equal(cheio.owner, 'Ana, Bruno')
  assert.equal(cheio.due_date, '2026-12-20')
  assert.deepEqual(cheio.tarefa, { prioridade: 'high', descricao: 'interno' }, 'em `tarefa` só o que é interno')
  const t = tarefaDoPasso(cheio, padrao)
  assert.equal(t.lista_id, 'geral')
  assert.equal(t.prioridade, 'high')
  assert.deepEqual(camposFaltando(t), [])

  const doCliente = editarPasso({ ...passo, lado: 'cliente', owner: 'Joana' }, { responsaveis: ['a'] }, membros)
  assert.equal(doCliente.owner, 'Joana', 'o contato do cliente não vira o nome do responsável')
  assert.equal(editarPasso({ ...cheio, tarefa: { status: 'revisão' } }, { lista_id: 'x' }, membros).tarefa.status, null, 'trocar de lista volta o status')

  // Ata de vários projetos: a lista diz para qual vai a tarefa; a de um projeto tirado da ata volta para a padrão.
  const listas = new Map([['geral', 'p1'], ['geral2', 'p2']])
  const noOutro = editarPasso(cheio, { lista_id: 'geral2' }, membros)
  assert.equal(tarefaDoPasso(noOutro, { ...padrao, listas }).lista_id, 'geral2')
  const orfa = tarefaDoPasso({ ...cheio, tarefa: { lista_id: 'sumiu', status: 'revisão' } }, { ...padrao, listas })
  assert.deepEqual([orfa.lista_id, orfa.status], ['geral', null])

  const publico = JSON.parse(JSON.stringify(passosPublicos([cheio, 'texto antigo'])))
  assert.ok(!('tarefa' in publico[0]) && publico[0].title && publico[1] === 'texto antigo')
  assert.deepEqual(passosPublicos(null), [])
} finally {
  await vite.close()
}
