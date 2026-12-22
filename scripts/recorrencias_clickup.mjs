// Liga no VertaTask (tarefas_itens.recorrencia, migration 152) as tarefas recorrentes que viviam no ClickUp.
// A sincronização nunca leu a regra de recorrência do ClickUp; ela vem de uma consulta CQL do conector
// do ClickUp (cu.core.task), salva em JSON, com as colunas na ordem de COLUNAS:
//   SELECT id, home_list_id, parent_task_id, name, recurrence_rule, is_recurring_on_schedule,
//     is_recurring_as_new_task, recurrence_interval_day_count, recurrence_timezone, recurrence_next_at,
//     recurrence_ends_at, recurrence_until_count, recurrence_count, due_date, start_date, has_due_time
//   FROM cu.core.task WHERE home_space_id = 90090377342 AND is_recurring AND status_type <> 'closed' AND NOT is_archived
//
//   node --env-file=.env scripts/recorrencias_clickup.mjs <dump.json>            mostra o plano
//   node --env-file=.env scripts/recorrencias_clickup.mjs <dump.json> --aplicar  grava
//
// Só depois de desligar o ClickUp (migration 188): com a sincronização ligada, cada conclusão geraria a próxima
// lá e aqui. Pula tarefa sem espelho, em lista ou pasta arquivada, concluída aqui ou que já tem regra.
// Testes: node scripts/recorrencias_clickup.check.mjs
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { regraPadrao } from '../src/lib/recorrencia.js'

export const COLUNAS = ['id', 'lista', 'pai', 'nome', 'rrule', 'agendado', 'nova', 'diasDepois', 'tz', 'proxima', 'fimEm', 'fimVezes', 'feitas', 'venc', 'inicio', 'comHora']
const DIAS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 }
const diaSp = (ms) => (ms ? new Date(Number(ms)).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) : null)

/** Linha do ClickUp ({ COLUNAS }) → { regra } no formato do VertaTask, ou { problema }. `aviso` = traduziu, mas confira. */
export function regraDoClickup(c) {
  const venc = diaSp(c.venc)
  if (!venc) return { problema: 'sem vencimento' }
  const base = {
    ...regraPadrao(venc),
    gatilho: c.agendado ? 'agendado' : 'concluir',
    criar_nova: c.nova !== false && c.nova !== null,
    feitas: Number(c.feitas) || 0,
    fim: c.fimVezes ? { tipo: 'vezes', vezes: Number(c.fimVezes), data: null }
      : c.fimEm ? { tipo: 'data', vezes: 5, data: diaSp(c.fimEm) } : { tipo: 'nunca', vezes: 5, data: null },
  }
  if (c.diasDepois) return { regra: { ...base, freq: 'dias_depois', intervalo: Number(c.diasDepois), unidade: 'dia', dias_semana: [] } }
  const r = Object.fromEntries(String(c.rrule || '').split(';').filter(Boolean).map((p) => p.split('=')))
  const n = Number(r.INTERVAL) || 1
  const dow = new Date(`${venc}T12:00:00Z`).getUTCDay()
  const dia = Number(venc.slice(8))
  const dias = r.BYDAY && !r.BYSETPOS ? r.BYDAY.split(',').map((d) => DIAS[d]).filter((d) => d != null) : []
  const soUteis = dias.length === 5 && [1, 2, 3, 4, 5].every((d) => dias.includes(d))
  const sem = { dias_semana: [], mensal: 'mesmo_dia' }

  if (r.FREQ === 'DAILY') return { regra: { ...base, ...sem, freq: n === 1 ? 'diaria' : 'personalizada', intervalo: n, unidade: 'dia', pular_fds: soUteis } }
  if (r.FREQ === 'WEEKLY') {
    if (n === 1 && (!dias.length || (dias.length === 1 && dias[0] === dow))) return { regra: { ...base, freq: 'semanal', intervalo: 1, unidade: 'semana', dias_semana: [dow], mensal: 'mesmo_dia' } }
    const regra = { ...base, freq: 'personalizada', intervalo: n, unidade: 'semana', dias_semana: dias.length ? dias : [dow], mensal: 'mesmo_dia' }
    return { regra, aviso: dias.length && !dias.includes(dow) ? 'o vencimento cai num dia da semana fora da regra' : null }
  }
  if (r.FREQ === 'MONTHLY') {
    let mensal = 'mesmo_dia'
    let aviso = null
    if (r.BYMONTHDAY === '1') mensal = 'primeiro_dia'
    else if (r.BYMONTHDAY === '-1') mensal = 'ultimo_dia'
    // o VertaTask repete o dia do vencimento: vale o vencimento (decisão de 22/12/2026, Óticas Brasil)
    else if (r.BYMONTHDAY && Number(r.BYMONTHDAY) !== dia) aviso = `no ClickUp era dia ${r.BYMONTHDAY}; fica dia ${dia}, o do vencimento`
    else if (r.BYSETPOS) {
      mensal = 'dia_semana'
      const ord = Math.floor((dia - 1) / 7) + 1
      const pos = Number(r.BYSETPOS)
      if (DIAS[r.BYDAY] !== dow) aviso = 'o vencimento cai em outro dia da semana'
      else if (pos === -1 && dia < 29) aviso = `"último do mês" vira o ${ord}º do mês`
      else if (pos > 0 && pos !== ord) aviso = `no ClickUp era o ${pos}º do mês; fica o ${ord}º, o do vencimento`
    }
    if (n === 1) return { regra: { ...base, freq: 'mensal', intervalo: 1, unidade: 'mes', dias_semana: [], mensal }, aviso }
    return { regra: { ...base, freq: 'personalizada', intervalo: n, unidade: 'mes', dias_semana: [], mensal: 'mesmo_dia' }, aviso: aviso || (mensal !== 'mesmo_dia' ? `a cada ${n} meses vira o mesmo dia do mês` : null) }
  }
  if (r.FREQ === 'YEARLY') return { regra: { ...base, ...sem, freq: n === 1 ? 'anual' : 'personalizada', intervalo: n, unidade: 'ano' } }
  return { problema: `regra não reconhecida: ${c.rrule}` }
}

async function main() {
  const [arquivo] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  const aplicar = process.argv.includes('--aplicar')
  const SU = process.env.SUPABASE_URL
  const SK = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!arquivo || !SU || !SK) throw new Error('uso: node --env-file=.env scripts/recorrencias_clickup.mjs <dump.json> [--aplicar]')
  const H = { apikey: SK, Authorization: `Bearer ${SK}`, 'Content-Type': 'application/json' }
  const ler = async (p) => { const r = await fetch(`${SU}/rest/v1/${p}`, { headers: H }); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json() }

  const cu = JSON.parse(fs.readFileSync(arquivo, 'utf8')).map((l) => Object.fromEntries(COLUNAS.map((c, i) => [c, l[i]])))
  const itens = []
  for (let i = 0; i < cu.length; i += 100) {
    itens.push(...await ler(`tarefas_itens?clickup_task_id=in.(${cu.slice(i, i + 100).map((c) => c.id).join(',')})&select=id,clickup_task_id,lista_id,recorrencia,status_tipo,arquivada`))
  }
  const listas = new Map((await ler('tarefas_listas?select=id,nome,arquivada,pasta_id')).map((l) => [l.id, l]))
  const pastas = new Map((await ler('tarefas_pastas?select=id,nome,arquivada')).map((p) => [p.id, p]))
  const espelho = new Map(itens.map((t) => [t.clickup_task_id, t]))

  const fora = {}
  const conta = (k) => { fora[k] = (fora[k] || 0) + 1 }
  const plano = []
  for (const c of cu) {
    const t = espelho.get(c.id)
    const l = t && listas.get(t.lista_id)
    const p = l && pastas.get(l.pasta_id)
    if (!t) conta('sem espelho')
    else if (!l || l.arquivada || p?.arquivada) conta('lista ou pasta arquivada')
    else if (t.recorrencia) conta('já tem regra')
    else if (t.status_tipo === 'closed' || t.arquivada) conta('concluída ou arquivada aqui')
    else plano.push({ tarefa: t.id, nome: c.nome, cliente: p?.nome || '(sem pasta)', ...regraDoClickup(c) })
  }
  console.log(`ClickUp: ${cu.length} · fora: ${JSON.stringify(fora)} · no plano: ${plano.length}`)
  for (const p of plano.filter((x) => x.aviso || x.problema)) console.log(` ! ${p.cliente} | ${p.nome} | ${p.aviso || p.problema}`)
  const ok = plano.filter((p) => p.regra)
  if (!aplicar) return console.log(`${ok.length} a gravar. Rode com --aplicar para gravar.`)

  let gravadas = 0
  for (const p of ok) {
    // só grava se continuar sem regra (outra pessoa pode ter ligado pela tela)
    const r = await fetch(`${SU}/rest/v1/tarefas_itens?id=eq.${p.tarefa}&recorrencia=is.null`, { method: 'PATCH', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ recorrencia: p.regra }) })
    if (!r.ok) console.log(` x ${p.nome}: ${r.status} ${await r.text()}`)
    else gravadas++
  }
  console.log(`${gravadas} de ${ok.length} gravadas.`)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e.message); process.exit(1) })
