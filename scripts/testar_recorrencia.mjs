// Confere que as duas cópias da regra de datas das tarefas recorrentes dão o mesmo dia: a do
// banco (tarefas_rec_proxima, migration 152), que cria a tarefa, e a da tela
// (proximaData em src/lib/recorrencia.js), que mostra a prévia. Mudou uma, rode isto.
//
//   node scripts/testar_recorrencia.mjs
//
// Lê SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY do .env. Só chama uma função pura do banco.
import fs from 'node:fs'
import { proximaData } from '../src/lib/recorrencia.js'

const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split('\n')
  .filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '').replace(/\\n/g, '')] }))
const url = env.SUPABASE_URL, chave = env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !chave) { console.error('faltam SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env'); process.exit(1) }

const regras = [
  { freq: 'diaria' }, { freq: 'semanal' }, { freq: 'semanal', pular_fds: true }, { freq: 'anual' },
  ...['mesmo_dia', 'primeiro_dia', 'ultimo_dia', 'dia_semana'].flatMap((mensal) => [{ freq: 'mensal', mensal }, { freq: 'mensal', mensal, pular_fds: true }]),
  { freq: 'dias_depois', intervalo: 3 }, { freq: 'dias_depois', intervalo: 2, pular_fds: true },
  { freq: 'personalizada', unidade: 'dia', intervalo: 10 },
  { freq: 'personalizada', unidade: 'semana', intervalo: 2 },
  { freq: 'personalizada', unidade: 'semana', intervalo: 1, dias_semana: [1, 3, 5] },
  { freq: 'personalizada', unidade: 'semana', intervalo: 3, dias_semana: [5, 0, 5] },
  { freq: 'personalizada', unidade: 'mes', intervalo: 3 }, { freq: 'personalizada', unidade: 'ano', intervalo: 2 },
]
// fim de mês, 29/02, 5ª semana do mês, fim de semana e virada de ano
const datas = ['2026-01-31', '2026-02-28', '2028-02-29', '2026-03-30', '2026-04-29', '2026-05-16', '2026-05-17', '2026-12-31', '2026-10-07']

const casos = []
for (const base of regras) {
  for (const venc of datas) {
    const regra = { ...base, ancora: venc }
    casos.push({ regra, venc, concluida: venc, hoje: venc })
    casos.push({ regra, venc, concluida: '2027-03-10', hoje: '2027-03-10' }) // concluída com atraso
    casos.push({ regra, venc: null, concluida: venc, hoje: venc }) // sem vencimento
  }
}

async function noBanco(c) {
  const r = await fetch(`${url}/rest/v1/rpc/tarefas_rec_proxima`, {
    method: 'POST',
    headers: { apikey: chave, Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ regra: c.regra, venc: c.venc, concluida: c.concluida, hoje: c.hoje }),
  })
  if (!r.ok) throw new Error(`banco ${r.status}: ${await r.text()}`)
  return r.json()
}

let erros = 0
for (let i = 0; i < casos.length; i += 20) {
  const lote = casos.slice(i, i + 20)
  const banco = await Promise.all(lote.map(noBanco))
  lote.forEach((c, k) => {
    const tela = proximaData(c.regra, c.venc, c.concluida, c.hoje)
    if (tela !== banco[k]) { erros++; console.log('DIFERENTE', JSON.stringify(c), { tela, banco: banco[k] }) }
  })
}
console.log(`${casos.length} casos, ${erros} diferentes`)
process.exit(erros ? 1 : 0)
