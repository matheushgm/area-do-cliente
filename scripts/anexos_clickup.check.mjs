// node scripts/anexos_clickup.check.mjs
// Volta do ClickUp com o VertaTask como fonte dos anexos: o que já está aqui (clickup_id) ou foi
// excluído aqui não volta; o resto do ClickUp entra como source 'clickup'.
import assert from 'node:assert/strict'
import { comAnexosDoClickup, mesmosAnexosDoClickup } from '../api/_tarefas_clickup_map.js'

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
console.log('anexos_clickup: ok')
