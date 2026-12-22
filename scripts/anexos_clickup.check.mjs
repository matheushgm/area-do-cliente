// node scripts/anexos_clickup.check.mjs
// Volta do ClickUp com o VertaTask como fonte dos anexos: o que já está aqui (clickup_id) ou foi
// excluído aqui não volta; o resto do ClickUp entra como source 'clickup'.
import assert from 'node:assert/strict'
import { comAnexosDoClickup, mesmosAnexosDoClickup } from '../api/_tarefas_clickup_map.js'
import { anexosComMigrado, caminhoMigrado, migrarAnexo } from '../api/_anexos_migrar.js'

const cu = (id) => ({ source: 'clickup', id, name: `${id}.png` })
const local = { path: 't/1-a.png', name: 'a.png', clickup_id: 'A' }
const semId = { path: 't/2-b.png', name: 'b.png' }
const excluido = { excluido: true, clickup_id: 'B', name: 'b.png' }

// A coberto pelo local, B excluído aqui, C novo do ClickUp
const r = comAnexosDoClickup([local, semId, excluido], [cu('A'), cu('B'), cu('C')])
assert.deepEqual(r, [local, semId, excluido, cu('C')])
assert.ok(mesmosAnexosDoClickup(r, [cu('A'), cu('B'), cu('C')]))
assert.ok(!mesmosAnexosDoClickup([local, semId, excluido], [cu('A'), cu('B'), cu('C')]))

// C sumiu do ClickUp: sai daqui; o local e a exclusão ficam
assert.deepEqual(comAnexosDoClickup(r, [cu('A')]), [local, semId, excluido])

// formato antigo (só entradas do ClickUp) continua igual
assert.deepEqual(comAnexosDoClickup([cu('X')], [cu('Y')]), [cu('Y')])
assert.ok(mesmosAnexosDoClickup([cu('X')], [cu('X')]))
// migração de um anexo (script em lote e clique no painel): a entrada do ClickUp vira a local
const migrado = { path: 't/cu-C-C.png', name: 'C.png', clickup_id: 'C' }
assert.deepEqual(anexosComMigrado([local, semId, cu('A'), cu('C'), cu('D')], migrado), [local, semId, cu('D'), migrado])
assert.deepEqual(anexosComMigrado([migrado], migrado), [migrado]) // de novo: não duplica
assert.deepEqual(comAnexosDoClickup(anexosComMigrado([cu('C')], migrado), [cu('C')]), [migrado]) // a volta não traz de novo
assert.equal(caminhoMigrado('t', { id: 'ab/c', name: 'meu arquivo (1).pdf' }), 't/cu-ab_c-meu_arquivo__1_.pdf')
// recusa sem baixar: acima do limite e link fora do ClickUp
await assert.rejects(migrarAnexo({ sb: null, tarefaId: 't', a: { ...cu('G'), size: 60 * 1048576, url: 'https://t1.clickup-attachments.com/x' } }), { codigo: 'grande' })
await assert.rejects(migrarAnexo({ sb: null, tarefaId: 't', a: { ...cu('L'), url: 'https://evil.example/x' } }), { codigo: 'link' })
for (const url of ['https://evil.example\\@x.clickup-attachments.com/a', 'https://u:p@x.clickup-attachments.com/a', 'http://x.clickup-attachments.com/a', 'nao-e-url'])
  await assert.rejects(migrarAnexo({ sb: null, tarefaId: 't', a: { ...cu('L'), url } }), { codigo: 'link' }, url)
console.log('anexos_clickup: ok')
