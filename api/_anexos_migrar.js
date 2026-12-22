// Traz um anexo do ClickUp para o bucket task-attachments: usado pelo script de migração em lote
// (scripts/migrar_anexos_clickup.mjs) e pelo clique num anexo antigo no painel da tarefa
// (acao=migrar-anexo em api/tarefas-push.js). Só Node (Buffer).
// O link vem de GET /task/{id} lido agora: vale uma vez só e por poucos minutos (o guardado na coluna
// `anexos` já não abre). O anexo vira uma entrada local { path, clickup_id } no lugar da de source
// 'clickup'; a volta do ClickUp (comAnexosDoClickup) não o traz de novo.
import { LIMITE_MIGRAR_BYTES } from '../src/lib/anexosLimite.js'

export const BUCKET_ANEXOS = 'task-attachments'

export const caminhoMigrado = (tarefaId, a) =>
  `${tarefaId}/cu-${String(a.id).replace(/[^a-zA-Z0-9.-]/g, '_')}-${String(a.name || 'arquivo').replace(/[^a-zA-Z0-9._-]/g, '_')}`.slice(0, 900)

// Lista nova da coluna `anexos`: tira a entrada do ClickUp que a migrada cobre (e as cópias do ClickUp
// de anexos que já são daqui, que o webhook antigo punha de volta) e põe a migrada no fim.
export function anexosComMigrado(atuais, entrada) {
  const cobertos = new Set([entrada.clickup_id, ...(atuais || []).filter((x) => x.clickup_id).map((x) => x.clickup_id)])
  return [...(atuais || []).filter((x) => !(x.source === 'clickup' && cobertos.has(x.id)) && x.path !== entrada.path), entrada]
}

const erro = (codigo, message) => Object.assign(new Error(message), { codigo })

// `a` = anexo no formato de mapAnexos (id, name, url, type, size, created_at), lido agora do ClickUp.
// Devolve a entrada gravada. Erros com `codigo`: grande | link | download | storage | gravar.
export async function migrarAnexo({ sb, tarefaId, a, limiteBytes = LIMITE_MIGRAR_BYTES }) {
  if (a.size && a.size > limiteBytes) throw erro('grande', `arquivo de ${(a.size / 1048576).toFixed(1)} MB, acima do limite do Storage`)
  // pelo parser de URL (regex aceitaria "https://outro.com\\@x.clickup-attachments.com/", que vai a outro.com)
  let u = null
  try { u = new URL(a.url) } catch { /* cai na recusa abaixo */ }
  if (!u || u.protocol !== 'https:' || u.username || u.password || !u.hostname.endsWith('.clickup-attachments.com')) throw erro('link', `link fora do ClickUp: ${a.url}`)
  const res = await fetch(u.href, { redirect: 'error' })
  const buf = Buffer.from(await res.arrayBuffer())
  const tipo = res.headers.get('content-type') || ''
  // link vencido devolve a página do app (HTML) com 200; menor que o tamanho do ClickUp = download cortado
  // (maior acontece: um MP4 de 22/12/2026 veio com 18 KB a mais que o `size` registrado lá)
  if (!res.ok || (a.size && buf.length < a.size) || (tipo.startsWith('text/html') && !/\.html?$/i.test(a.name))) throw erro('download', `download ${res.status} ${tipo} ${buf.length}/${a.size} bytes`)
  if (buf.length > limiteBytes) throw erro('grande', `arquivo de ${(buf.length / 1048576).toFixed(1)} MB, acima do limite do Storage`)
  const path = caminhoMigrado(tarefaId, a)
  const { error } = await sb.storage.from(BUCKET_ANEXOS).upload(path, buf, { contentType: a.type || tipo || 'application/octet-stream', upsert: true })
  if (error) throw erro('storage', `Storage: ${error.message}`)
  // relê: o webhook pode ter mexido na lista enquanto o arquivo descia
  const { data: atual, error: e1 } = await sb.from('tarefas_itens').select('anexos').eq('id', tarefaId).single()
  if (e1) throw erro('gravar', `tarefas_itens: ${e1.message}`)
  const entrada = { path, name: a.name, type: a.type || tipo || null, size: buf.length, clickup_id: a.id, created_at: a.created_at }
  const agora = new Date().toISOString()
  // clickup_sync_at junto: é escrita da sincronização, não edição de pessoa (não volta ao ClickUp)
  const { error: e2 } = await sb.from('tarefas_itens').update({ anexos: anexosComMigrado(atual.anexos, entrada), clickup_sync_at: agora, updated_at: agora }).eq('id', tarefaId)
  if (e2) throw erro('gravar', `tarefas_itens: ${e2.message}`)
  return entrada
}
