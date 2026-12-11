// Self-check do motor da análise de calls (api/_calls_prompt.js).
// Rodar: node scripts/calls_prompt.check.mjs   (sem saída = tudo certo)
import assert from 'node:assert/strict'
import {
  inicioDoDiaSP, montarPrompt, normalizar, notaGeral, rotuloNota, schemaSaida,
} from '../api/_calls_prompt.js'

const sdr = [
  { nome: 'Abertura', peso: 1 }, { nome: 'Rapport', peso: 1 }, { nome: 'Investigação', peso: 1.5 },
  { nome: 'Qualificação', peso: 1.5 }, { nome: 'Condução', peso: 1 }, { nome: 'Próximos Passos', peso: 1 },
]
const nota = (criterio, n) => ({ criterio, nota: n, justificativa: 'x' })

// Média ponderada: exemplo do plano (Investigação e Qualificação valem 1,5).
const exemplo = [nota('Abertura', 8), nota('Rapport', 9), nota('Investigação', 4),
  nota('Qualificação', 5), nota('Condução', 7), nota('Próximos Passos', 6)]
assert.equal(notaGeral(exemplo, sdr), 62)
// Critério não pontuado fica fora; critério desconhecido é ignorado; nada pontuado = null.
assert.equal(notaGeral([nota('Abertura', 10), nota('Inventado', 0)], sdr), 100)
assert.equal(notaGeral([], sdr), null)

// Faixas.
assert.equal(rotuloNota(85), 'excellent')
assert.equal(rotuloNota(84), 'strong')
assert.equal(rotuloNota(70), 'strong')
assert.equal(rotuloNota(50), 'average')
assert.equal(rotuloNota(49), 'critical')

// Normalização: cerca ```, nota fora da faixa, critério repetido/desconhecido, feedback inválido.
const resposta = '```json\n' + JSON.stringify({
  resumo: ' Boa call. ',
  notas: [nota('Abertura', 14), nota('Abertura', 2), nota('Rapport', -3), nota('Outro', 9)],
  feedback: [{ tipo: 'strength', texto: 'Ok' }, { tipo: 'summary', texto: 'x' }, { tipo: 'next_step', texto: '  ' }],
}) + '\n```'
const r = normalizar(resposta, sdr)
assert.deepEqual(r.notas.map((n) => [n.criterio, n.nota]), [['Abertura', 10], ['Rapport', 0]])
assert.deepEqual(r.feedback, [{ tipo: 'strength', texto: 'Ok' }])
assert.equal(r.resumo, 'Boa call.')
assert.equal(r.overall, 50)
assert.equal(r.rotulo, 'average')
assert.throws(() => normalizar('não é json', sdr), /json_invalido/)
assert.throws(() => normalizar('{"resumo":"x","notas":[],"feedback":[]}', sdr), /sem_notas/)

// Schema: os critérios viram enum; nada de minimum/maximum (structured outputs recusa).
const schema = schemaSaida(sdr)
assert.deepEqual(schema.properties.notas.items.properties.criterio.enum, sdr.map((c) => c.nome))
assert.ok(!JSON.stringify(schema).includes('minimum'))

// Prompt: rubrica só quando existe; idioma de quem pediu.
const semRubrica = montarPrompt({ tipo: 'sdr', transcricao: 'T', criterios: sdr })
assert.ok(!semRubrica.user.includes('Rubrica'))
assert.ok(semRubrica.system.includes('português'))
const comRubrica = montarPrompt({
  tipo: 'closer', transcricao: 'T', idioma: 'en',
  criterios: [{ nome: 'Dor', peso: 2, rubrica: { band1_3: 'a', band4_6: 'b', band7_8: 'c', band9_10: 'd' } }],
})
assert.ok(comRubrica.user.includes('Nota 9–10 (excelente): d'))
assert.ok(comRubrica.user.includes('âncoras obrigatórias'))
assert.ok(comRubrica.system.includes('in English'))

// Dia de São Paulo: 02:30 UTC ainda é o dia anterior lá.
assert.equal(inicioDoDiaSP(new Date('2026-12-10T02:30:00Z')), '2026-12-09T03:00:00.000Z')
assert.equal(inicioDoDiaSP(new Date('2026-12-10T03:00:00Z')), '2026-12-10T03:00:00.000Z')

// ─── Metodologia (api/_calls_metodologia.js, Fase 3) ─────────────────────────
const { validarMetodologia, criteriosParaAnalise, serveParaTipo, pedidoRubricas, lerRubricas } =
  await import('../api/_calls_metodologia.js')

assert.equal(validarMetodologia({ tipo: 'sdr', criterios: [{ nome: 'A' }] }).codigo, 'nome')
assert.equal(validarMetodologia({ nome: 'M', tipo: 'outro', criterios: [{ nome: 'A' }] }).codigo, 'tipo')
assert.equal(validarMetodologia({ nome: 'M', tipo: 'sdr', criterios: [] }).codigo, 'sem_criterios')
assert.equal(validarMetodologia({ nome: 'M', tipo: 'sdr', criterios: [{ nome: 'Abertura' }, { nome: ' abertura ' }] }).codigo, 'criterio_repetido')
assert.equal(validarMetodologia({ nome: 'M', tipo: 'sdr', criterios: [{ nome: '' }] }).codigo, 'criterio_nome')
assert.equal(validarMetodologia({ nome: 'M', tipo: 'sdr', criterios: Array.from({ length: 31 }, (_, i) => ({ nome: `c${i}` })) }).codigo, 'demais')

const met = validarMetodologia({
  nome: '  SPIN  ', tipo: 'universal', duracao_ideal_min: '30',
  etapas: [{ id: 'e1', nome: 'Situação', roteiro: ['Apresentar', ' ', 'Agenda'], perguntas: ['Como é hoje?'] }, { nome: '' }],
  criterios: [
    { id: 'c1', etapa_id: 'e1', nome: 'Perguntas de situação', peso: '1.55', critico: 1, rubrica: { band1_3: 'ruim', band4_6: '', band7_8: '', band9_10: '' } },
    { id: 'x y', etapa_id: 'inexistente', nome: 'Fechamento', peso: -2, rubrica: { band1_3: '' } },
  ],
})
assert.ok(met.ok)
assert.equal(met.valor.nome, 'SPIN')
assert.equal(met.valor.duracao_ideal_min, 30)
assert.equal(met.valor.etapas.length, 1)                       // etapa sem nome sai
assert.deepEqual(met.valor.etapas[0].roteiro, ['Apresentar', 'Agenda'])
const [c1, c2] = met.valor.criterios
assert.equal(c1.peso, 1.6)
assert.equal(c1.critico, true)
assert.equal(c1.rubrica.band1_3, 'ruim')
assert.notEqual(c2.id, 'x y')                                  // id inválido ganha um novo
assert.equal(c2.etapa_id, null)                                // etapa inexistente cai
assert.equal(c2.peso, 1)
assert.equal(c2.rubrica, null)                                 // rubrica vazia = sem rubrica
assert.ok(serveParaTipo(met.valor, 'closer') && serveParaTipo({ tipo: 'sdr' }, 'sdr') && !serveParaTipo({ tipo: 'sdr' }, 'closer'))

// Critérios da metodologia no prompt: descrição e "crítico" aparecem; os padrão continuam iguais.
const crits = criteriosParaAnalise({ criterios: [{ ...c1, descricao: 'Mapeia o cenário', sinais: 'Pergunta como é hoje', erros: 'Pula para a solução' }] })
const pm = montarPrompt({ tipo: 'sdr', transcricao: 'x', criterios: crits, metodologia: 'SPIN' })
assert.match(pm.user, /Perguntas de situação \(peso: 1\.6, critério crítico\)\n   O que avalia: Mapeia o cenário\n   Sinais esperados: Pergunta como é hoje\n   Erros comuns: Pula para a solução/)
assert.match(pm.user, /Metodologia: SPIN/)
assert.doesNotMatch(montarPrompt({ tipo: 'sdr', transcricao: 'x', criterios: sdr }).user, /O que avalia|crítico/)

// Rubricas: o enum limita aos ids pedidos; a leitura descarta rubrica vazia e id inválido.
const pr = pedidoRubricas(met.valor, { ids: [c1.id] })
assert.deepEqual(pr.schema.properties.rubricas.items.properties.id.enum, [c1.id])
assert.match(pr.user, /ID c1: Perguntas de situação/)
assert.match(pr.user, /Etapa: Situação/)
const lidas = lerRubricas(JSON.stringify({ rubricas: [
  { id: 'c1', band1_3: 'a', band4_6: 'b', band7_8: 'c', band9_10: 'd' },
  { id: 'c2', band1_3: '', band4_6: '', band7_8: '', band9_10: '' },
  { id: 'com espaço', band1_3: 'a', band4_6: 'b', band7_8: 'c', band9_10: 'd' },
] }))
assert.deepEqual(Object.keys(lidas), ['c1'])
assert.throws(() => lerRubricas('nada'), /json_invalido/)
assert.throws(() => lerRubricas('{"rubricas":[]}'), /sem_rubricas/)

// Metodologias padrão (src/lib/callsMetodologiasPadrao.js): válidas e sem citar a Revenue Lab.
import { METODOLOGIAS_PADRAO } from '../src/lib/callsMetodologiasPadrao.js'
for (const m of METODOLOGIAS_PADRAO) {
  const v = validarMetodologia(m)
  assert.ok(v.ok, `${m.id}: ${v.codigo}`)
  assert.equal(v.valor.criterios.length, m.criterios.length, `${m.id}: critério perdido na validação`)
  assert.ok(m.criterios.every((c) => c.rubrica && c.sinais && c.erros && c.etapa_id && m.etapas.some((e) => e.id === c.etapa_id)), `${m.id}: critério sem rubrica, sinais, erros ou etapa`)
  assert.ok(v.valor.criterios.every((c, i) => c.sinais === m.criterios[i].sinais && c.erros === m.criterios[i].erros), `${m.id}: sinais ou erros cortados`)
  assert.doesNotMatch(JSON.stringify(m), /\brev\b|revenue/i, `${m.id} cita a Rev`)
}
