import { getUser, json, msg, sb } from './_http.js'
import { mapStatuses, STATUSES_PADRAO } from './_tarefas_clickup_map.js'
// Edge Function: criar e arquivar lista de uma pasta do VertaTask, já no ClickUp.
// POST /api/tarefas-lista   (Authorization: Bearer <JWT>)
//   { acao: 'criar', pasta_id, nome }  → cria a lista na pasta do ClickUp (e a pasta, se ela ainda
//                                         não existir lá) e grava a linha já ligada; devolve { data }
//   { acao: 'arquivar', lista_id }     → arquiva no ClickUp, confere lendo a lista de volta e só
//                                         então arquiva aqui; devolve { data }
// Por que direto no ClickUp (18/12/2026, pedido do Matheus): lista criada só aqui não ia para o
// ClickUp até a primeira tarefa (foi o motivo de tirar o "Nova lista" em 03/11), e a sincronização
// copia o `arquivada` de lá, então arquivar só aqui voltava na rodada seguinte.
// Usuário "só VertaTask" fica de fora (getUser sem { restrito }).

export const config = { runtime: 'edge' }

const CLICKUP_BASE = 'https://api.clickup.com/api/v2'
const SPACE_CLIENTES = '90090377342'
const UUID = /^[0-9a-f-]{36}$/i
const token = () => String(process.env.CLICKUP_API_TOKEN || '').replace(/\\n/g, '').replace(/[\s"']/g, '')

async function cu(method, path, body) {
  const r = await fetch(`${CLICKUP_BASE}${path}`, {
    method,
    headers: { Authorization: token(), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await r.text()
  let j = null
  try { j = text ? JSON.parse(text) : null } catch { j = null }
  if (!r.ok || j?.err) { const e = new Error(j?.err || `ClickUp ${method} ${path}: ${r.status}`); e.status = r.status; throw e }
  return j
}

const um = (r) => (Array.isArray(r.data) ? r.data[0] || null : null)

async function criar(req, body) {
  const nome = String(body.nome || '').trim().slice(0, 200)
  if (!nome || !UUID.test(body.pasta_id || '')) return json({ error: msg(req, { pt: 'Informe a pasta e o nome da lista.', en: 'Folder and list name are required.' }) }, 400)
  const pasta = um(await sb(`/tarefas_pastas?id=eq.${body.pasta_id}&select=id,nome,clickup_folder_id,clickup_space_id,espaco,arquivada`))
  if (!pasta || pasta.arquivada) return json({ error: msg(req, { pt: 'Pasta não encontrada.', en: 'Folder not found.' }) }, 404)
  const spaceId = String(pasta.clickup_space_id || SPACE_CLIENTES)
  let folderId = pasta.clickup_folder_id
  if (!folderId) {
    // pasta criada no VertaTask que ainda não foi para o ClickUp (o push só a cria na 1ª tarefa)
    const f = await cu('POST', `/space/${spaceId}/folder`, { name: pasta.nome })
    folderId = String(f.id)
    await sb(`/tarefas_pastas?id=eq.${pasta.id}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ clickup_folder_id: folderId, clickup_space_id: spaceId, espaco: pasta.espaco || 'Clientes' }) })
  }
  const nova = await cu('POST', `/folder/${folderId}/list`, { name: nome })
  const listId = String(nova.id)
  // a sincronização pode ter gravado a lista entre o POST e aqui: usa a linha dela
  const ja = um(await sb(`/tarefas_listas?clickup_list_id=eq.${listId}&select=*`))
  if (ja) return json({ ok: true, data: ja })
  const statuses = mapStatuses(nova.statuses)
  const r = await sb('/tarefas_listas?select=*', {
    method: 'POST',
    body: JSON.stringify({
      pasta_id: pasta.id, nome, clickup_list_id: listId, clickup_space_id: spaceId,
      statuses: statuses.length ? statuses : STATUSES_PADRAO, posicao: Number(nova.orderindex) || Date.now(),
    }),
  })
  if (!r.ok) throw new Error(r.data?.message || `tarefas_listas: ${r.status}`)
  return json({ ok: true, data: um(r) })
}

async function arquivar(req, body) {
  if (!UUID.test(body.lista_id || '')) return json({ error: msg(req, { pt: 'Informe a lista.', en: 'List is required.' }) }, 400)
  const lista = um(await sb(`/tarefas_listas?id=eq.${body.lista_id}&select=id,nome,clickup_list_id,dono_id`))
  // lista pessoal não é arquivada por aqui
  if (!lista || lista.dono_id) return json({ error: msg(req, { pt: 'Lista não encontrada.', en: 'List not found.' }) }, 404)
  if (lista.clickup_list_id) {
    const id = lista.clickup_list_id
    try {
      await cu('PUT', `/list/${id}`, { archived: true })
    } catch (e) {
      if (e.status !== 404) throw e // 404: a lista já não existe no ClickUp, arquiva só aqui
    }
    // confere: se o ClickUp não arquivou, a sincronização desfaria o arquivamento daqui
    const conf = await cu('GET', `/list/${id}`).catch((e) => (e.status === 404 ? { archived: true } : Promise.reject(e)))
    if (!conf?.archived) {
      return json({ error: msg(req, { pt: 'O ClickUp não arquivou a lista. Arquive por lá; a sincronização traz para cá.', en: 'ClickUp did not archive the list. Archive it there; the sync will bring it here.' }) }, 502)
    }
  }
  const r = await sb(`/tarefas_listas?id=eq.${lista.id}&select=*`, { method: 'PATCH', body: JSON.stringify({ arquivada: true }) })
  if (!r.ok) throw new Error(r.data?.message || `tarefas_listas: ${r.status}`)
  return json({ ok: true, data: um(r) })
}

export default async function handler(req) {
  if (req.method !== 'POST') return json({ error: msg(req, { pt: 'Método não permitido.', en: 'Method not allowed.' }) }, 405)
  const auth = await getUser(req)
  if (!auth.ok) return json({ error: auth.message }, 401)
  if (!token()) return json({ error: msg(req, { pt: 'Servidor não configurado.', en: 'Server not configured.' }) }, 500)
  const body = (await req.json().catch(() => null)) || {}
  try {
    if (body.acao === 'criar') return await criar(req, body)
    if (body.acao === 'arquivar') return await arquivar(req, body)
    return json({ error: msg(req, { pt: 'Ação inválida.', en: 'Invalid action.' }) }, 400)
  } catch (e) {
    console.warn('[tarefas-lista]', body.acao, e?.message)
    return json({ error: msg(req, { pt: `Não foi possível falar com o ClickUp: ${e.message}`, en: `Could not reach ClickUp: ${e.message}` }) }, 502)
  }
}
