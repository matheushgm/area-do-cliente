// Self-check do retrato dos números da ata (src/lib/retratoAta.js).
// Rodar: node scripts/retrato_ata.check.mjs   (sem saída = tudo certo)
import assert from 'node:assert/strict'
import { periodoDoRetrato, montarRetrato } from '../src/lib/retratoAta.js'

// Reunião no passado: termina na véspera, 30 dias inclusive.
assert.deepEqual(periodoDoRetrato('2026-12-10', '2026-12-14'), { de: '2026-11-10', ate: '2026-12-09' })
// Reunião hoje ou no futuro: termina ontem.
assert.deepEqual(periodoDoRetrato('2026-12-14', '2026-12-14'), { de: '2026-11-14', ate: '2026-12-13' })
assert.deepEqual(periodoDoRetrato('2026-12-20', '2026-12-14'), { de: '2026-11-14', ate: '2026-12-13' })
// Virada de mês e ano.
assert.deepEqual(periodoDoRetrato('2027-01-01', '2027-01-05'), { de: '2026-12-02', ate: '2026-12-31' })

const p = { de: '2026-11-10', ate: '2026-12-09' }
// Soma texto e número, ignora vazio, arredonda em centavos.
assert.deepEqual(
  montarRetrato([{ spend: '100.10', conv: 2 }, { spend: 50.2, conv: '1' }, { spend: null, conv: null }], p, '40'),
  { ...p, investimento: 150.3, conversoes: 3, cpl: 50.1, cplMeta: 40 },
)
// Sem conversão: sem custo por conversão. Meta zero ou vazia: sem meta.
assert.deepEqual(montarRetrato([{ spend: 80, conv: 0 }], p, 0), { ...p, investimento: 80, conversoes: 0, cpl: null, cplMeta: null })
assert.deepEqual(montarRetrato([], p, null), { ...p, investimento: 0, conversoes: 0, cpl: null, cplMeta: null })
