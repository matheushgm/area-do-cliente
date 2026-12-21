// node scripts/gravar_lista.check.mjs
import assert from 'node:assert/strict'
import { mudancasDaLista } from '../src/lib/gravarLista.js'

const a = { id: 'a', nome: 'A', answers: { x: 1 } }
const b = { id: 'b', nome: 'B', answers: {} }
const c = { id: 'c', nome: 'C', answers: {} }

// item novo, item alterado, item intacto (não vai), item apagado por quem edita
const r = mudancasDaLista([{ ...a, nome: 'A2' }, b, c], [a, b, { id: 'd', nome: 'D' }])
assert.deepEqual(r.novos.map((x) => x.id), ['c'])
assert.deepEqual(r.alterados.map((x) => x.id), ['a'])
assert.deepEqual(r.apagar, ['d'])

// nada mudou: nada vai ao banco
assert.deepEqual(mudancasDaLista([a, b], [a, b]), { novos: [], alterados: [], apagar: [] })

// sem base conhecida: regrava tudo, não apaga nada
assert.deepEqual(mudancasDaLista([a], null), { novos: [], alterados: [a], apagar: [] })

// lista esvaziada: só apaga
assert.deepEqual(mudancasDaLista([], [a, b]), { novos: [], alterados: [], apagar: ['a', 'b'] })

// undefined some no JSON dos dois lados: não conta como mudança
assert.deepEqual(mudancasDaLista([{ id: 'a', nome: 'A', answers: { x: 1 }, summary: undefined }], [a]).alterados, [])

console.log('ok')
