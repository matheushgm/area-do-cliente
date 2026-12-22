// node scripts/recorrencias_clickup.check.mjs — tradução da regra de recorrência do ClickUp para o VertaTask
import assert from 'node:assert/strict'
import { regraDoClickup } from './recorrencias_clickup.mjs'
import { proximaData } from '../src/lib/recorrencia.js'

// vencimento ao meio-dia de São Paulo (15:00 UTC)
const venc = (ymd) => String(Date.parse(`${ymd}T15:00:00Z`))
const linha = (rrule, ymd, extra = {}) => ({ id: 'x', rrule, venc: venc(ymd), nova: true, agendado: false, ...extra })
const regra = (...a) => { const r = regraDoClickup(linha(...a)); assert.ok(r.regra, JSON.stringify(r)); return r }

// semanal simples (2026-12-21 é segunda)
let r = regra('FREQ=WEEKLY;INTERVAL=1;DTSTART=20251010T000000Z', '2026-12-21')
assert.equal(r.regra.freq, 'semanal'); assert.deepEqual(r.regra.dias_semana, [1]); assert.equal(r.regra.ancora, '2026-12-21')
assert.equal(r.regra.gatilho, 'concluir'); assert.equal(r.regra.criar_nova, true); assert.equal(r.aviso, undefined)
assert.equal(proximaData(r.regra, '2026-12-21', '2026-12-21', '2026-12-21'), '2026-12-28')

// quinzenal e dias escolhidos
r = regra('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO', '2026-12-21')
assert.equal(r.regra.freq, 'personalizada'); assert.equal(r.regra.intervalo, 2); assert.equal(r.regra.unidade, 'semana')
r = regra('FREQ=WEEKLY;INTERVAL=1;BYDAY=TU,TH', '2026-12-22')
assert.deepEqual(r.regra.dias_semana, [2, 4]); assert.equal(r.aviso, null)

// mensal: mesmo dia, primeiro dia, "Nº quinta", e o dia do ClickUp diferente do vencimento (vale o vencimento)
assert.equal(regra('FREQ=MONTHLY;INTERVAL=1', '2026-12-10').regra.mensal, 'mesmo_dia')
assert.equal(regra('FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=1', '2027-01-01').regra.mensal, 'primeiro_dia')
r = regra('FREQ=MONTHLY;INTERVAL=1;BYSETPOS=1;BYDAY=TH', '2026-12-03')
assert.equal(r.regra.mensal, 'dia_semana'); assert.equal(r.aviso, null)
r = regra('FREQ=MONTHLY;INTERVAL=1;BYSETPOS=-1;BYDAY=TH', '2026-12-31')
assert.equal(r.regra.mensal, 'dia_semana'); assert.equal(r.aviso, null)
r = regra('FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=5', '2026-12-04')
assert.equal(r.regra.mensal, 'mesmo_dia'); assert.match(r.aviso, /dia 4/)
assert.equal(proximaData(r.regra, '2026-12-04', '2026-12-04', '2026-12-04'), '2027-01-04')

// diária só dias úteis, a cada N dias, N dias depois de concluir
r = regra('FREQ=DAILY;INTERVAL=1;BYDAY=MO,TU,WE,TH,FR', '2026-12-21')
assert.equal(r.regra.freq, 'diaria'); assert.equal(r.regra.pular_fds, true)
r = regra('FREQ=DAILY;INTERVAL=15', '2026-12-21')
assert.equal(r.regra.freq, 'personalizada'); assert.equal(r.regra.intervalo, 15); assert.equal(r.regra.unidade, 'dia')
r = regraDoClickup(linha(null, '2026-12-21', { diasDepois: 3 }))
assert.equal(r.regra.freq, 'dias_depois'); assert.equal(r.regra.intervalo, 3)

// reabrir a mesma, no cronograma, fim por vezes e por data
r = regraDoClickup(linha('FREQ=WEEKLY;INTERVAL=1', '2026-12-21', { nova: false, agendado: true, fimVezes: 4, feitas: 2 }))
assert.equal(r.regra.criar_nova, false); assert.equal(r.regra.gatilho, 'agendado')
assert.deepEqual(r.regra.fim, { tipo: 'vezes', vezes: 4, data: null }); assert.equal(r.regra.feitas, 2)
r = regraDoClickup(linha('FREQ=WEEKLY;INTERVAL=1', '2026-12-21', { nova: null, fimEm: String(Date.parse('2027-03-01T15:00:00Z')) }))
assert.equal(r.regra.criar_nova, false); assert.deepEqual(r.regra.fim, { tipo: 'data', vezes: 5, data: '2027-03-01' })

// o que não traduz
assert.equal(regraDoClickup({ rrule: 'FREQ=WEEKLY', venc: null }).problema, 'sem vencimento')
assert.match(regraDoClickup(linha('FREQ=HOURLY', '2026-12-21')).problema, /não reconhecida/)

console.log('recorrencias_clickup: ok')
