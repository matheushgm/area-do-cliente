// Confere periodoConclusao: o período lido do banco tem que conter toda concluída que passa no filtro.
// Uso: node scripts/filtros_conclusao.check.mjs
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { periodoConclusao, passaFiltros } = await vite.ssrLoadModule('/src/lib/filtrosTarefas.js')
  const r = (operador, valor = null, campo = 'concluida') => ({ campo, operador, valor })
  const f = (op, ...grupos) => ({ op, grupos: grupos.map(([o, ...regras]) => ({ op: o, regras })) })
  const nome = r('contem', 'x', 'nome')
  const dia = (n) => new Date(new Date().setHours(12, 0, 0, 0) - n * 86400000)
  const iso = (n) => dia(n).toLocaleDateString('sv-SE')

  assert.equal(periodoConclusao(null), null)
  assert.equal(periodoConclusao(f('e', ['e', nome])), null)
  assert.equal(periodoConclusao(f('e', ['e', r('e', '')])), null, 'regra incompleta é ignorada')
  assert.equal(periodoConclusao(f('e', ['ou', r('e', 'hoje'), nome])), null, 'OU com outro campo não limita')
  assert.deepEqual(periodoConclusao(f('e', ['e', r('definido')])), [-Infinity, Infinity])

  const filtros = [
    ...['hoje', 'ontem', 'esta_semana', 'semana_passada', 'ultimos_7', 'este_mes'].map((p) => f('e', ['e', r('e', p)])),
    f('e', ['e', r('antes', iso(10))]), f('e', ['e', r('depois', iso(10))]),
    f('e', ['e', r('depois', iso(20)), r('antes', iso(5))]),
    f('ou', ['e', r('e', 'hoje')], ['e', r('e', 'semana_passada')]),
    f('e', ['ou', r('e', 'hoje'), r('e', 'ontem')], ['e', nome]),
  ]
  for (const filtro of filtros) {
    const [de, ate] = periodoConclusao(filtro)
    let passaram = 0
    for (let n = 0; n < 60; n++) {
      const it = { titulo: 'x', status_tipo: 'closed', data_conclusao: dia(n).toISOString() }
      if (!passaFiltros(it, filtro)) continue
      passaram++
      assert.ok(+dia(n) >= de && +dia(n) < ate, `${JSON.stringify(filtro)} perdeu o dia -${n}`)
    }
    if (!JSON.stringify(filtro).includes('esta_semana')) assert.ok(passaram > 0, JSON.stringify(filtro))
  }

  // Subtarefa concluída ontem com a mãe em aberto: o filtro separa, seja qual for o modo da view
  const { subtarefasEmVigor } = await vite.ssrLoadModule('/src/lib/viewsTarefas.js')
  for (const subtarefas of ['recolhidas', 'expandidas', 'separar']) {
    assert.equal(subtarefasEmVigor({ subtarefas, filtros: f('e', ['e', r('e', 'ontem')]) }), 'separar')
    assert.equal(subtarefasEmVigor({ subtarefas, filtros: f('e', ['e', nome]) }), subtarefas, 'sem filtro de conclusão vale a view')
    assert.equal(subtarefasEmVigor({ subtarefas, filtros: f('e', ['e', r('vazio')]) }), subtarefas, '"não definida" não separa')
  }
  console.log('ok')
} finally { await vite.close() }
