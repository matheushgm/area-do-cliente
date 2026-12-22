// Traz os anexos do ClickUp para o bucket task-attachments (o VertaTask passa a ser a fonte dos arquivos).
// Para cada tarefa ligada ao ClickUp (abertas, fechadas e arquivadas), lê GET /task/{id}: o link de cada
// anexo vale uma vez só e por poucos minutos (o guardado na coluna `anexos` já não abre), então o arquivo
// é baixado logo depois da leitura. Cada anexo vira uma entrada local { path, clickup_id } no lugar da de
// source 'clickup'; o que já tem entrada local com o mesmo clickup_id (ou foi excluído aqui) é pulado.
// Imagens coladas na descrição ou num comentário também são anexos da tarefa no ClickUp e vêm junto.
//
//   node scripts/migrar_anexos_clickup.mjs --dry            # mede: quantos anexos e quantos GB faltam
//   node scripts/migrar_anexos_clickup.mjs                  # migra (retoma de onde parou)
//   --limite=N  só N tarefas · --tarefa=<uuid>  uma tarefa · --por-minuto=50  leituras do ClickUp por minuto
//   --limite-mb=N  aceita arquivos até N MB (padrão 50, o do painel; suba antes o limite de upload do Supabase)
//   --abertas  só as tarefas abertas (não concluídas nem arquivadas)
//   --de-novo  relê também as tarefas já concluídas (para pegar o que entrou no ClickUp depois)
//
// Retomável: as tarefas terminadas ficam em .migrar-anexos.json (gitignored). Lê SUPABASE_URL,
// SUPABASE_SECRET_KEY (ou SERVICE_ROLE) e CLICKUP_API_TOKEN de .env e .env.local.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { mapAnexos, comAnexosDoClickup } from '../api/_tarefas_clickup_map.js'
import { migrarAnexo } from '../api/_anexos_migrar.js'

const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1]
const dry = process.argv.includes('--dry')
const deNovo = process.argv.includes('--de-novo')
const abertas = process.argv.includes('--abertas')
const limiteBytes = Number(arg('limite-mb')) * 1048576 || undefined
const limite = Number(arg('limite')) || Infinity
const porMinuto = Number(arg('por-minuto')) || 50
function lerEnv(f) {
  try { return Object.fromEntries(fs.readFileSync(f, 'utf8').split('\n').filter((l) => l && !l.startsWith('#') && l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, '')] })) } catch { return {} }
}
const env = { ...lerEnv('.env'), ...lerEnv('.env.local'), ...process.env }
const TOKEN = String(env.CLICKUP_API_TOKEN || '').replace(/\\n/g, '').trim()
const KEY = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY
if (!env.SUPABASE_URL || !KEY || !TOKEN) { console.error('SUPABASE_URL / SUPABASE_SECRET_KEY / CLICKUP_API_TOKEN ausentes'); process.exit(1) }
const sb = createClient(env.SUPABASE_URL, KEY, { auth: { persistSession: false } })
const ESTADO = '.migrar-anexos.json'
const feitas = new Set(deNovo || dry ? [] : (() => { try { return JSON.parse(fs.readFileSync(ESTADO, 'utf8')) } catch { return [] } })())
const salvarEstado = () => fs.writeFileSync(ESTADO, JSON.stringify([...feitas]))

const tarefas = []
for (let from = 0; ; from += 1000) {
  let q = sb.from('tarefas_itens').select('id, titulo, clickup_task_id, anexos, descricao').not('clickup_task_id', 'is', null).is('clickup_removida_at', null).order('id').range(from, from + 999)
  if (arg('tarefa')) q = q.eq('id', arg('tarefa'))
  if (abertas) q = q.eq('arquivada', false).neq('status_tipo', 'closed')
  const { data, error } = await q
  if (error) { console.error(error.message); process.exit(1) }
  tarefas.push(...data); if (data.length < 1000) break
}
const fila = tarefas.filter((t) => !feitas.has(t.id)).slice(0, limite)
console.log(`${tarefas.length} tarefas ligadas ao ClickUp, ${fila.length} a ler (${feitas.size} já feitas)${dry ? ' — --dry, nada gravado' : ''}`)

let ultimaLeitura = 0
async function lerTarefa(id) {
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const espera = ultimaLeitura + 60_000 / porMinuto - Date.now()
    if (espera > 0) await new Promise((r) => setTimeout(r, espera))
    ultimaLeitura = Date.now()
    const res = await fetch(`https://api.clickup.com/api/v2/task/${id}`, { headers: { Authorization: TOKEN } })
    if (res.status === 429) { const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000; await new Promise((r) => setTimeout(r, Math.max(reset - Date.now(), 5000))); continue }
    if (res.status === 404 || res.status === 401) return null // apagada lá ou sem acesso
    if (!res.ok) { await new Promise((r) => setTimeout(r, 5000 * (tentativa + 1))); continue }
    return res.json()
  }
  throw new Error(`ClickUp não respondeu para ${id}`)
}

const mb = (b) => (b / 1048576).toFixed(1)
const total = { anexos: 0, bytes: 0, migrados: 0, bytesMigrados: 0, erros: 0, semAcesso: 0, inlineFora: 0 }
const erros = []
let n = 0
for (const t of fila) {
  n++
  let task
  try { task = await lerTarefa(t.clickup_task_id) } catch (e) { erros.push(`${t.titulo}: ${e.message}`); total.erros++; continue }
  if (!task) { total.semAcesso++; if (!dry) feitas.add(t.id); continue }
  // link de imagem colada na descrição que não é anexo da tarefa (não vem pela migração)
  const ids = new Set((task.attachments || []).map((a) => String(a.url || '').split('/')[4]))
  for (const m of (t.descricao || '').matchAll(/clickup-attachments\.com\/t\d+\/([0-9a-f-]{36})\//g)) if (!ids.has(m[1])) total.inlineFora++
  const faltam = comAnexosDoClickup(t.anexos, mapAnexos(task.attachments)).filter((a) => a.source === 'clickup')
  total.anexos += faltam.length; total.bytes += faltam.reduce((s, a) => s + (a.size || 0), 0)
  let ok = true
  if (!dry) {
    for (const a of faltam) {
      try {
        const entrada = await migrarAnexo({ sb, tarefaId: t.id, a, limiteBytes })
        total.migrados++; total.bytesMigrados += entrada.size
      } catch (e) { ok = false; total.erros++; erros.push(`"${a.name}" (${mb(a.size || 0)} MB) em "${t.titulo}": ${e.message}`) }
    }
    if (ok) { feitas.add(t.id); if (n % 20 === 0) salvarEstado() }
  }
  if (n % 100 === 0 || n === fila.length) console.log(`  ${n}/${fila.length}: ${total.anexos} anexos a trazer (${mb(total.bytes)} MB)${dry ? '' : `, ${total.migrados} trazidos (${mb(total.bytesMigrados)} MB), ${total.erros} erros`}`)
}
if (!dry) salvarEstado()
console.log(`\n${dry ? 'Faltam' : 'Encontrados'} ${total.anexos} anexos, ${(total.bytes / 1e9).toFixed(2)} GB. ${total.semAcesso} tarefas apagadas ou sem acesso no ClickUp. ${total.inlineFora} imagens coladas na descrição que não são anexo da tarefa (ficam só no ClickUp).`)
if (!dry) console.log(`Trazidos ${total.migrados} (${(total.bytesMigrados / 1e9).toFixed(2)} GB), ${total.erros} erros.`)
if (erros.length) { console.log('\nErros (rode de novo para tentar):'); for (const e of erros) console.log(`  ${e}`) }
