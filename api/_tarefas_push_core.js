// Mão de volta VertaTask → ClickUp. Esvazia a fila tarefas_outbox (preenchida
// por trigger a cada escrita de pessoa logada em tarefas_itens/comentarios)
// escrevendo no ClickUp: cria a tarefa (e, se preciso, a pasta e a lista),
// atualiza só os campos que mudaram, exclui, comenta. Depois grava de volta
// na linha clickup_task_id/url/clickup_updated_at com clickup_sync_at =
// updated_at = agora (chave de serviço: não re-enfileira e a sincronização
// diária não acha que foi editada na Área).
//
// Usado por api/tarefas-push.js (chamado pelo front logo após cada escrita,
// com debounce) e no começo de api/tarefas-sync.js (empurra antes de puxar).
//
// Duas proteções contra duplicar tarefa no ClickUp (bug de 23/10/2026):
//  * os itens são REIVINDICADOS (status 'processando', RPC da migration 110) antes de
//    processar: pushes em paralelo nunca pegam o mesmo item;
//  * logo após o POST o id do ClickUp vai para o item da fila e para a linha; se o
//    webhook taskCreated já tiver inserido uma cópia, ela é absorvida pela original.
// A criação manda os campos personalizados no próprio POST (1 chamada por tarefa) e
// `resumo.restantes` diz quanto ficou na fila, para o chamador continuar.
// Relações (migration 126): 'relacionar'/'desrelacionar' viram dependência ou link no ClickUp
// (ver api/_tarefas_relacoes.js); esperam a criação das duas tarefas.
// Anexos (migration 127; desde 21/12/2026 o arquivo fica no Storage): 'anexar' manda uma cópia do arquivo
// do bucket task-attachments ao ClickUp e grava o id de lá na entrada local (`clickup_id`), para a volta
// não duplicar. Excluir aqui não apaga no ClickUp (a API não tem esse endpoint).
// Estrutura (migration 185): 'pasta' e 'lista' (payload pasta_id/lista_id, campos criar/nome/arquivada)
// criam, renomeiam e arquivam no ClickUp a pasta/lista feita no VertaTask; vão sozinhas, na ordem.
import { AsyncLocalStorage } from 'node:async_hooks'
import { mapStatuses, mapChecklists, mapAnexos, comAnexosDoClickup } from './_tarefas_clickup_map.js'
import { chamadaRelacao, chavePar, vaiProClickup } from './_tarefas_relacoes.js'
import { imagensParaTexto } from '../src/lib/imagensTexto.js'
import { LIMITE_ANEXO_BYTES, LIMITE_ANEXO_MB } from '../src/lib/anexosLimite.js'
import { processarEventoTarefa } from './_tarefas_webhook_core.js'

const CLICKUP_BASE = 'https://api.clickup.com/api/v2'
const CLICKUP_V3 = 'https://api.clickup.com/api/v3'
const TEAM_ID = String(process.env.CLICKUP_TEAM_ID || '9009170774').replace(/[\s"']/g, '')
const SPACE_CLIENTES = '90090377342'
// Campos personalizados do space Clientes (mesmos ids de api/atividades.js)
const CF = {
  cliente:      '3ea9499a-17e0-4c72-b6fc-894b5c1517a1',
  tipoTarefa:   'f5414822-7ed6-48fc-98a2-8389a7828fdf',
  dificuldade:  'b800f04f-2787-4ac8-a5c1-bb8549db8b78',
  departamento: 'e60bebff-b035-49c2-879b-972777ed041e',
}
const PRIORIDADE = { urgent: 1, high: 2, normal: 3, low: 4 }
const MAX_TENTATIVAS = 5
// Tarefas enviadas ao mesmo tempo. O gargalo é a espera do ClickUp (~6 s por PUT/DELETE no teste
// de 29/10/2026 na Africa PET STORE), não o limite de chamadas: um por vez usava ~10 das 100/min.
// Três deixam folga para o webhook, a rodada e o Atividades, que dividem o mesmo token.
const PARALELO = 3
const TTL_PROCESSANDO_S = 300 // item 'processando' há mais que isso = rodada morreu; volta à fila
const BUCKET_ANEXOS = 'task-attachments'
const FOLGA_ENVIO_MS = 10_000 // o envio do arquivo pode passar do orçamento até aqui (a função tem 60 s; o orçamento é 45)
// Tempo que um anexo precisa ter pela frente para começar (senão espera uma invocação nova)
const tempoDoAnexo = (bytes) => 3000 + ((Number(bytes) || 0) / 1048576) * 500

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const ms = (iso) => (iso ? new Date(iso).getTime() : null)
const isoDe = (v) => (v ? new Date(Number(v)).toISOString() : null)

// Sem tempo na invocação (a função tem 60 s na Vercel): a chamada não começa, ou a espera
// do 429 passaria do prazo. O item volta à fila sem contar tentativa. Antes as esperas do
// 429 (até 84 s numa chamada) estouravam os 60 s, a Vercel matava a função, os itens
// ficavam 'processando' até o ttl e o front parava de chamar (28/10/2026).
function semTempo(msg) { const e = new Error(msg); e.semTempo = true; return e }
// .catch que engole erro do ClickUp mas deixa passar o "sem tempo"
const ignora = (fallback) => (e) => { if (e?.semTempo) throw e; return typeof fallback === 'function' ? fallback(e) : fallback }

function fazClickup(token, prazo = Infinity) {
  return async function cu(method, path, body) {
    for (let tent = 0; tent < 6; tent++) {
      if (Date.now() > prazo) throw semTempo(`ClickUp ${method} ${path}: sem tempo nesta invocação`)
      const res = await fetch(path.startsWith('http') ? path : `${CLICKUP_BASE}${path}`, {
        method, headers: { Authorization: token, 'Content-Type': 'application/json' },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        // Não deixa o ClickUp segurar a chamada além do prazo: a Vercel matava a função com a
        // tarefa já criada lá e sem id aqui, e a próxima rodada criava outra (migration 182
        // soma a tentativa do item morto, para `acharCriadaAntes` rodar).
        signal: Number.isFinite(prazo) ? AbortSignal.timeout(Math.max(1000, prazo - Date.now())) : undefined,
      })
      if (res.status === 429) {
        const espera = Math.max((Number(res.headers.get('retry-after')) || 0) * 1000, 4000 * (tent + 1))
        if (Date.now() + espera > prazo) throw semTempo(`ClickUp ${method} ${path}: limite de requisições e sem tempo para esperar`)
        await sleep(espera); continue
      }
      const txt = await res.text()
      let json = null; try { json = JSON.parse(txt) } catch { json = null }
      if (!res.ok) { const e = new Error(json?.err || `ClickUp ${method} ${path}: ${res.status}`); e.status = res.status; e.ecode = json?.ECODE; throw e }
      return json
    }
    throw new Error(`ClickUp ${method} ${path}: limite de requisições`)
  }
}

// Texto do comentário → blocos do ClickUp com as menções (`@Nome_Sobrenome`, o formato do
// composer, igual ao do chat) trocadas por `{ type: 'tag', user: { id } }`. Sem nenhuma
// menção de quem tem ClickUp, devolve null e o comentário vai como `comment_text`.
export function blocosComMencoes(texto, perfil) {
  const porSlug = new Map()
  for (const p of perfil.values()) if (p.clickup_user_id && p.name) porSlug.set(p.name.trim().replace(/\s+/g, '_'), p)
  const blocos = []
  let resto = 0
  let achou = false
  for (const m of String(texto || '').matchAll(/@([\p{L}\p{N}_.]+)/gu)) {
    let slug = m[1]
    while (slug && /[.,;:!?]$/.test(slug)) slug = slug.slice(0, -1)
    const p = porSlug.get(slug)
    if (!p) continue
    if (m.index > resto) blocos.push({ text: texto.slice(resto, m.index) })
    blocos.push({ type: 'tag', text: `@${p.name}`, user: { id: Number(p.clickup_user_id) } })
    resto = m.index + 1 + slug.length
    achou = true
  }
  if (!achou) return null
  if (resto < texto.length) blocos.push({ text: texto.slice(resto) })
  return blocos
}

function optionId(fields, fieldId, name) {
  const f = (fields || []).find((x) => x.id === fieldId)
  if (!f || !name) return null
  const opts = f?.type_config?.options || []
  const alvo = norm(name)
  const exato = opts.find((o) => norm(o.name || o.label) === alvo)
  if (exato) return exato.id
  const parcial = opts.find((o) => { const n = norm(o.name || o.label); return n && (alvo.includes(n) || n.includes(alvo)) })
  return parcial ? parcial.id : null
}

// Data sem hora no ClickUp = 04:00 de São Paulo. Quem edita no VertaTask usa
// <input type="date"> (meia-noite local), então mandamos a data do dia às 04:00
// no fuso de São Paulo e due_date_time=false, igual ao que o ClickUp faz.
function dataClickUp(iso, comHora) {
  if (!iso) return null
  if (comHora) return ms(iso)
  const d = new Date(iso)
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  return new Date(`${dia}T04:00:00-03:00`).getTime()
}

// Junta a fila reivindicada por tarefa (docs/plano-sincronizacao-clickup.md, item 1): numa edição
// em massa cada campo mexido vira um item, e em 28/10/2026 foram 427 itens para 99 tarefas (~900
// chamadas, 69 min para esvaziar). Os 'atualizar' da mesma tarefa viram UMA unidade com a união
// dos campos (um PUT, uma leitura de responsáveis), na posição do último deles; 'criar', 'excluir'
// e 'comentar' seguem um por unidade. 'atualizar' de tarefa que tem 'excluir' na mesma rodada é
// cancelado (a tarefa vai sumir do ClickUp), e o mesmo vale para 'relacionar'/'desrelacionar' que
// toca uma tarefa excluída (a exclusão leva a dependência junto). O push lê o estado ATUAL da
// linha, então a união dos campos manda o valor final de cada um. Pura, para testar com Node.
export const ehRelacao = (it) => it?.operacao === 'relacionar' || it?.operacao === 'desrelacionar'
export const ehEstrutura = (it) => it?.operacao === 'pasta' || it?.operacao === 'lista'
const chaveEstrutura = (it) => `${it.operacao}:${it.payload?.pasta_id || it.payload?.lista_id}`
export function agruparFila(fila) {
  const ordem = [...(fila || [])].sort((a, b) => a.id - b.id)
  const excluidas = new Set(ordem.filter((i) => i.operacao === 'excluir' && i.tarefa_id).map((i) => i.tarefa_id))
  const canceladas = []
  const grupos = new Map() // tarefa_id (ou pasta:/lista: id) → itens juntados
  const soltas = []
  for (const it of ordem) {
    if (ehRelacao(it) && (excluidas.has(it.payload?.tarefa_id) || excluidas.has(it.payload?.relacionada_id))) { canceladas.push(it); continue }
    if (it.operacao === 'anexar' && excluidas.has(it.tarefa_id)) { canceladas.push(it); continue }
    const chave = it.operacao === 'atualizar' && it.tarefa_id ? it.tarefa_id : ehEstrutura(it) ? chaveEstrutura(it) : null
    if (chave) {
      if (excluidas.has(it.tarefa_id)) { canceladas.push(it); continue }
      if (!grupos.has(chave)) grupos.set(chave, [])
      grupos.get(chave).push(it)
    } else soltas.push({ item: it, ids: [it.id], _pos: it.id })
  }
  const unidades = [...soltas]
  for (const itens of grupos.values()) {
    // criar + renomear da mesma lista vão juntos, na posição do primeiro (a lista antes das tarefas dela)
    const ultimo = ehEstrutura(itens[0]) ? itens[0] : itens[itens.length - 1]
    const campos = [...new Set(itens.flatMap((i) => i.campos || []))]
    const tentativas = Math.max(...itens.map((i) => i.tentativas || 0))
    unidades.push({ item: { ...ultimo, campos, tentativas }, ids: itens.map((i) => i.id), _pos: ultimo.id })
  }
  unidades.sort((a, b) => a._pos - b._pos)
  return { unidades: unidades.map(({ _pos, ...u }) => u), canceladas }
}

export async function empurrar({ sb, token, limite = 120, orcamentoMs = 45_000, log = () => {} }) {
  const inicio = Date.now()
  const cu = fazClickup(token, inicio + orcamentoMs)
  const estourou = () => Date.now() - inicio > orcamentoMs
  const prazoEnvio = inicio + orcamentoMs + FOLGA_ENVIO_MS
  const resumo = { processadas: 0, criadas: 0, atualizadas: 0, excluidas: 0, comentadas: 0, relacoes: 0, anexos: 0, erros: 0, devolvidas: 0, agrupadas: 0, canceladas: 0, copias_absorvidas: 0, pastas_criadas: 0, listas_criadas: 0, avisos: [] }
  // avisos do item em processamento vão também para tarefas_outbox.avisos (painel Sincronização);
  // com envios em paralelo, cada unidade tem os seus (AsyncLocalStorage segue a cadeia de awaits)
  const doItem = new AsyncLocalStorage()
  const aviso = (m) => {
    if (resumo.avisos.length < 50) resumo.avisos.push(m)
    const alvo = doItem.getStore()?.avisos
    if (alvo && alvo.length < 10) alvo.push(m)
    log('aviso: ' + m)
  }

  // Reivindica os itens (status 'processando'): cada item é de uma rodada só. Sem a RPC
  // (migration 110 ainda não aplicada) cai na leitura antiga, sem proteção, e avisa.
  let fila, reivindicada = true
  const reiv = await sb.rpc('tarefas_outbox_reivindicar', { p_limite: limite, p_ttl_s: TTL_PROCESSANDO_S })
  if (reiv.error) {
    reivindicada = false
    aviso(`outbox sem reivindicação (${reiv.error.message}); aplique a migration 110`)
    const { data, error } = await sb.from('tarefas_outbox').select('*').eq('status', 'pendente').order('id').limit(limite)
    if (error) throw new Error(`outbox: ${error.message}`)
    fila = data || []
  } else fila = (reiv.data || []).sort((a, b) => a.id - b.id)
  resumo.restantes = 0
  if (!fila.length) {
    const { count: aguardando } = await sb.from('tarefas_outbox').select('id', { count: 'exact', head: true }).eq('status', 'pendente').gt('tentativas', 0)
    resumo.aguardando = aguardando ?? 0
    return resumo
  }

  const [{ data: perfis }, { data: listas }, { data: pastas }, { data: projetos }] = await Promise.all([
    sb.from('profiles').select('id, name, clickup_user_id'),
    sb.from('tarefas_listas').select('id, nome, pasta_id, clickup_list_id, clickup_space_id, statuses, statuses_local, arquivada, dono_id'),
    sb.from('tarefas_pastas').select('id, nome, project_id, clickup_folder_id, clickup_space_id, espaco, arquivada'),
    sb.from('projects_v2').select('id, company_name, clickup_folder_id, clickup_list_id'),
  ])
  const perfil = new Map((perfis || []).map((p) => [p.id, p]))
  const lista = new Map((listas || []).map((l) => [l.id, l]))
  const pasta = new Map((pastas || []).map((p) => [p.id, p]))
  const projeto = new Map((projetos || []).map((p) => [p.id, p]))
  const camposPorLista = new Map()
  const camposDa = async (listId) => {
    // guarda a promessa: duas unidades em paralelo na mesma lista leem os campos uma vez só
    if (!camposPorLista.has(listId)) camposPorLista.set(listId, cu('GET', `/list/${listId}/field`).then((r) => r?.fields || [], ignora([])))
    return camposPorLista.get(listId)
  }
  const agora = () => new Date().toISOString()
  // Sem a coluna avisos (migration 121 ainda não aplicada) grava sem eles: o item nunca
  // pode ficar 'processando' por causa do rastro.
  // marca a unidade inteira (os itens juntados da mesma tarefa recebem o mesmo resultado)
  const marcar = async (ids, patch) => {
    const p = { ...patch, processed_at: agora() }
    const avisosItem = doItem.getStore()?.avisos
    if (avisosItem?.length) p.avisos = [...avisosItem]
    const r = await sb.from('tarefas_outbox').update(p).in('id', ids)
    if (r.error && p.avisos) { delete p.avisos; return sb.from('tarefas_outbox').update(p).in('id', ids) }
    return r
  }
  // devolve o item à fila sem contar tentativa (outra rodada está criando a mesma tarefa)
  const devolver = (ids) => sb.from('tarefas_outbox').update({ status: 'pendente', reivindicado_em: null }).in('id', [].concat(ids))
  // O webhook taskCreated pode chegar antes de o vínculo ser gravado na linha original e
  // inserir uma cópia com o mesmo clickup_task_id; a gravação então bate na unique. A cópia
  // é absorvida (filhos e comentários passam para a original) e apagada, e a gravação é
  // refeita. Apagar com a chave de serviço não enfileira 'excluir': a tarefa do ClickUp
  // continua, agora ligada à original.
  async function absorverCopia(tarefaId, cuId) {
    const { data: copia } = await sb.from('tarefas_itens').select('id').eq('clickup_task_id', cuId).neq('id', tarefaId).maybeSingle()
    if (!copia) return false
    await sb.from('tarefas_itens').update({ parent_id: tarefaId }).eq('parent_id', copia.id)
    await sb.from('tarefas_comentarios').update({ tarefa_id: tarefaId }).eq('tarefa_id', copia.id)
    const { error } = await sb.from('tarefas_itens').delete().eq('id', copia.id)
    if (error) throw new Error(`cópia ${copia.id} da tarefa ${cuId}: ${error.message}`)
    resumo.copias_absorvidas++
    aviso(`tarefa ${cuId}: o webhook criou uma cópia antes do vínculo; cópia absorvida pela original`)
    return true
  }
  // O webhook ignora os eventos de uma tarefa enquanto ela está sendo enviada e marca os itens
  // (payload.evento_ignorado). Uma mudança feita no ClickUp durante o envio só voltaria na rodada
  // periódica: o espelho guarda o date_updated do nosso PUT e a trata como a mesma versão. Então,
  // terminado o envio, relê a tarefa uma vez. Falha aqui não desfaz o envio.
  async function relerSeIgnorouEvento(u) {
    const cuId = u.item.clickup_task_id
    const { data: marcados } = await sb.from('tarefas_outbox').select('id, clickup_task_id, payload').in('id', u.ids).not('payload->evento_ignorado', 'is', null)
    const alvo = cuId || marcados?.find((m) => m.clickup_task_id)?.clickup_task_id
    if (!marcados?.length || !alvo) return
    try {
      // só o eco do próprio envio (todos os eventos são do dono do token): nada a reler
      const ev = marcados.map((m) => m.payload.evento_ignorado)
      if (!ev.some((x) => x === true || x?.desconhecido)) {
        const dono = await idDonoDoToken()
        if (dono && ev.every((x) => (x.autores || []).every((a) => a === dono))) return
      }
      await processarEventoTarefa({ sb, evento: 'taskUpdated', taskId: alvo, clickup: (path) => cu('GET', path) })
    } catch (e) { if (!e.semTempo) aviso(`tarefa ${alvo}: não consegui reler depois do envio (${e.message}); a rodada periódica traz`) }
  }
  const ehUnique = (e) => !!e && (e.code === '23505' || /duplicate key|unique/i.test(e.message || ''))
  async function gravarEspelho(tarefaId, task, extra = {}) {
    const patch = {
      clickup_task_id: String(task.id), clickup_url: task.url || `https://app.clickup.com/t/${task.id}`,
      clickup_updated_at: isoDe(task.date_updated) || agora(), clickup_sync_at: agora(), updated_at: agora(), ...extra,
    }
    const gravar = () => sb.from('tarefas_itens').update(patch).eq('id', tarefaId).select('id')
    let { data, error } = await gravar()
    if (ehUnique(error) && await absorverCopia(tarefaId, String(task.id))) ({ data, error } = await gravar())
    if (error) throw new Error(`gravar vínculo ${task.id} na tarefa ${tarefaId}: ${error.message}`)
    return !!data?.length // false = a linha foi apagada enquanto o push trabalhava
  }

  // Criação que já falhou antes e não tem o id do ClickUp: o ClickUp pode ter criado a tarefa e
  // devolvido erro (ou a resposta se perdeu). Teste de 29/10/2026 na Africa PET STORE: a nova
  // tentativa criou de novo e o webhook gravou uma cópia da primeira. Antes de criar, procura na
  // lista a tarefa que o próprio push criou (mesmo nome, criada pelo dono do token, depois do
  // pedido) e que nenhuma outra tarefa do VertaTask usa; a linha-cópia do webhook é absorvida no
  // gravarEspelho.
  let donoDoToken = null
  async function idDonoDoToken() {
    if (donoDoToken == null) donoDoToken = String((await cu('GET', '/user').catch(ignora(null)))?.user?.id || '')
    return donoDoToken
  }
  async function acharCriadaAntes(row, listId, desdeIso) {
    const desde = (ms(desdeIso) || Date.now()) - 60_000
    await idDonoDoToken()
    const r = await cu('GET', `/list/${listId}/task?include_closed=true&subtasks=true&date_created_gt=${desde}`).catch(ignora(null))
    const nome = row.titulo || '(sem título)'
    // só o que o próprio push cria: mesmo nome, criada pelo dono do token, depois do pedido
    const candidatas = (r?.tasks || []).filter((t) => (t.name || '') === nome && donoDoToken && String(t.creator?.id || '') === donoDoToken)
    if (!candidatas.length) return null
    // ocupada = ligada a uma linha que tem pedido de criação na fila (outra tarefa do VertaTask, ex.:
    // o mesmo template aplicado duas vezes). Linha sem pedido é a cópia que o webhook gravou.
    const { data: usadas } = await sb.from('tarefas_itens').select('id, clickup_task_id').in('clickup_task_id', candidatas.map((t) => String(t.id)))
    const ids = (usadas || []).map((x) => x.id)
    const { data: comPedido } = ids.length ? await sb.from('tarefas_outbox').select('tarefa_id').in('tarefa_id', ids).eq('operacao', 'criar') : { data: [] }
    const originais = new Set((comPedido || []).map((x) => x.tarefa_id))
    const ocupadas = new Set((usadas || []).filter((x) => originais.has(x.id) && x.id !== row.id).map((x) => x.clickup_task_id))
    return candidatas.sort((a, b) => Number(a.date_created) - Number(b.date_created)).find((t) => !ocupadas.has(String(t.id))) || null
  }

  // Pasta/lista criadas no VertaTask ainda não existem no ClickUp: cria lá.
  async function garantirPasta(p) {
    if (p.clickup_folder_id) return p.clickup_folder_id
    const f = await cu('POST', `/space/${p.clickup_space_id || SPACE_CLIENTES}/folder`, { name: p.nome })
    await sb.from('tarefas_pastas').update({ clickup_folder_id: String(f.id), clickup_space_id: String(p.clickup_space_id || SPACE_CLIENTES), espaco: p.espaco || 'Clientes' }).eq('id', p.id)
    p.clickup_folder_id = String(f.id); resumo.pastas_criadas++
    // cliente sem pasta no ClickUp ganha esta (Atividades, Otimizações e o cartão ClickUp leem daqui)
    const proj = p.project_id && projeto.get(p.project_id)
    if (proj && !proj.clickup_folder_id) { await sb.from('projects_v2').update({ clickup_folder_id: p.clickup_folder_id }).eq('id', proj.id).is('clickup_folder_id', null); proj.clickup_folder_id = p.clickup_folder_id }
    return p.clickup_folder_id
  }
  async function garantirLista(l) {
    if (l.clickup_list_id) return l.clickup_list_id
    let nova
    if (l.pasta_id && pasta.get(l.pasta_id)) nova = await cu('POST', `/folder/${await garantirPasta(pasta.get(l.pasta_id))}/list`, { name: l.nome })
    else nova = await cu('POST', `/space/${l.clickup_space_id || SPACE_CLIENTES}/list`, { name: l.nome })
    // status editados no VertaTask (statuses_local) ficam; senão a lista recebe os do ClickUp
    const statuses = l.statuses_local ? [] : mapStatuses(nova.statuses)
    await sb.from('tarefas_listas').update({ clickup_list_id: String(nova.id), clickup_space_id: String(l.clickup_space_id || SPACE_CLIENTES), ...(statuses.length ? { statuses } : {}) }).eq('id', l.id)
    l.clickup_list_id = String(nova.id); if (statuses.length) l.statuses = statuses; resumo.listas_criadas++
    const proj = l.pasta_id && projeto.get(pasta.get(l.pasta_id)?.project_id)
    if (proj && !proj.clickup_list_id && norm(l.nome) === 'geral' && String(proj.clickup_folder_id) === String(pasta.get(l.pasta_id).clickup_folder_id)) {
      await sb.from('projects_v2').update({ clickup_list_id: l.clickup_list_id, clickup_list_url: `https://app.clickup.com/${TEAM_ID}/v/li/${l.clickup_list_id}` }).eq('id', proj.id).is('clickup_list_id', null)
      proj.clickup_list_id = l.clickup_list_id
    }
    return l.clickup_list_id
  }
  // status criado no editor do VertaTask (local) não existe no ClickUp: não vai, e quem chama avisa
  const statusValido = (l, status) => { const s = (l?.statuses || []).find((x) => norm(x.key) === norm(status)); return s && !s.local ? s.key : null }

  // Pasta/lista criada, renomeada ou arquivada no VertaTask (migration 185).
  async function estrutura(item, u) {
    const campos = new Set(item.campos || [])
    if (item.operacao === 'pasta') {
      const p = pasta.get(item.payload?.pasta_id)
      if (!p) { await marcar(u.ids, { status: 'cancelado', erro: 'pasta não existe mais' }); return 'marcada' }
      if (p.arquivada) { await marcar(u.ids, { status: 'cancelado', erro: 'pasta arquivada antes do envio' }); return 'marcada' }
      const criou = !p.clickup_folder_id
      await garantirPasta(p) // nasce com o nome atual
      if (!criou && campos.has('nome')) await cu('PUT', `/folder/${p.clickup_folder_id}`, { name: p.nome })
    } else {
      const l = lista.get(item.payload?.lista_id)
      if (!l || l.dono_id) { await marcar(u.ids, { status: 'cancelado', erro: 'lista não existe mais' }); return 'marcada' }
      if (!l.clickup_list_id) {
        if (l.arquivada) { await marcar(u.ids, { status: 'cancelado', erro: 'lista arquivada antes de ir ao ClickUp' }); return 'marcada' }
        await garantirLista(l) // nasce com o nome atual
      } else {
        const body = {}
        if (campos.has('nome')) body.name = l.nome
        if (campos.has('arquivada')) body.archived = !!l.arquivada
        if (Object.keys(body).length) await cu('PUT', `/list/${l.clickup_list_id}`, body)
      }
    }
    await marcar(u.ids, { status: 'ok', erro: null })
    return 'marcada'
  }
  const assigneesDe = (row) => (row.responsaveis || []).map((id) => Number(perfil.get(id)?.clickup_user_id)).filter((n) => n > 0)
  const paiCu = async (row) => {
    if (!row.parent_id) return null
    const { data } = await sb.from('tarefas_itens').select('clickup_task_id').eq('id', row.parent_id).maybeSingle()
    return data?.clickup_task_id || null
  }
  const TODOS_OS_CAMPOS = new Set(['tipo_tarefa', 'dificuldade', 'departamento', 'cliente'])
  // campos personalizados vão no próprio POST: 1 chamada por tarefa (eram 6 ou 7, o
  // que não deixava um template inteiro caber numa rodada de 50 s)
  async function payloadCriar(row, l) {
    const cfs = (await valoresCampos(row, l, TODOS_OS_CAMPOS)).filter((c) => c.value != null)
    const payload = {
      name: row.titulo || '(sem título)',
      markdown_description: row.descricao || undefined,
      assignees: assigneesDe(row),
      priority: PRIORIDADE[row.prioridade] || undefined,
      due_date: dataClickUp(row.data_vencimento, row.vencimento_com_hora) ?? undefined, due_date_time: !!row.vencimento_com_hora,
      start_date: dataClickUp(row.data_inicio, row.inicio_com_hora) ?? undefined, start_date_time: !!row.inicio_com_hora,
      time_estimate: row.estimativa_min ? row.estimativa_min * 60000 : undefined,
      tags: row.tags?.length ? row.tags : undefined,
      parent: (await paiCu(row)) || undefined,
      custom_fields: cfs.length ? cfs : undefined,
    }
    const st = statusValido(l, row.status); if (st) payload.status = st
    return { payload, st }
  }
  // Subtarefa convertida em tarefa (21/12/2026): a API do ClickUp aceita `parent: null` com 200 e
  // mantém o pai (conferido com tarefas de teste), e o home_list da v3 só move tarefa de topo.
  // Então a tarefa é recriada lá: a nova recebe os campos e o checklist da linha, as subtarefas
  // passam para ela, os anexos são copiados, as relações voltam à fila e a antiga é apagada. Os
  // comentários e o histórico de lá ficam só no VertaTask. Devolve false se lá ela já é de topo.
  async function recriarComoTarefa(row, l, u) {
    const antiga = await cu('GET', `/task/${row.clickup_task_id}`).catch((e) => { if (e.status === 404) return null; throw e })
    if (antiga && !antiga.parent) return false
    // tentativa anterior criou a nova e parou antes do vínculo: reaproveita em vez de criar outra
    const jaCriada = u.item.clickup_task_id && u.item.clickup_task_id !== row.clickup_task_id
    let task = jaCriada ? await cu('GET', `/task/${u.item.clickup_task_id}`).catch(ignora(null)) : null
    if (!task) {
      task = await postarTarefa(l, (await payloadCriar(row, l)).payload, row)
      await sb.from('tarefas_outbox').update({ clickup_task_id: String(task.id) }).in('id', u.ids)
    }
    const { data: filhas } = await sb.from('tarefas_itens').select('clickup_task_id').eq('parent_id', row.id).not('clickup_task_id', 'is', null)
    for (const f of filhas || []) await cu('PUT', `/task/${f.clickup_task_id}`, { parent: String(task.id) })
    if (row.checklists?.length) await sincronizarChecklists(task.id, row.checklists, task.checklists, null)
    // anexos do ClickUp vão para a nova (os links de lá abrem sem login); sem isso a próxima
    // leitura os tiraria também do VertaTask
    // o excluído aqui não vai; o que é cópia de um anexo daqui ganha o id novo em `clickup_id`
    const excluidos = new Set((row.anexos || []).filter((a) => a.excluido && a.clickup_id).map((a) => String(a.clickup_id)))
    const idNovo = new Map()
    const temNome = new Set((task.attachments || []).map((a) => a.title))
    const copiar = (antiga?.attachments || []).filter((a) => !temNome.has(a.title) && !excluidos.has(String(a.id)))
    for (const a of copiar) {
      const nome = a.title || 'arquivo'
      if (Number(a.size) > LIMITE_ANEXO_BYTES) { aviso(`anexo "${nome}": passa de ${LIMITE_ANEXO_MB} MB e não foi copiado para a tarefa nova`); continue }
      const arquivo = await baixarAnexoClickup(a.url)
      if (!arquivo) { aviso(`anexo "${nome}": não consegui baixar do ClickUp para copiar (link externo, grande demais ou fora do ar)`); continue }
      const enviado = await enviarArquivo(task.id, arquivo, nome)
      if (enviado?.id) idNovo.set(String(a.id), String(enviado.id))
    }
    if (row.checklists?.length || copiar.length) task = await cu('GET', `/task/${task.id}`).catch(ignora(task))
    // relações primeiro na fila: a reconciliação não mexe em par com 'relacionar' pendente
    const { data: rels } = await sb.from('tarefas_relacoes').select('id, tarefa_id, relacionada_id, tipo').neq('tipo', 'duplica').or(`tarefa_id.eq.${row.id},relacionada_id.eq.${row.id}`)
    if (rels?.length) {
      await sb.from('tarefas_outbox').insert(rels.map((r) => ({
        tarefa_id: r.tarefa_id, operacao: 'relacionar',
        payload: { relacao_id: r.id, tarefa_id: r.tarefa_id, relacionada_id: r.relacionada_id, tipo: r.tipo },
      })))
    }
    await gravarEspelho(row.id, task, {
      anexos: comAnexosDoClickup((row.anexos || []).map((a) => (!a.excluido && idNovo.has(String(a.clickup_id)) ? { ...a, clickup_id: idNovo.get(String(a.clickup_id)) } : a)), mapAnexos(task.attachments)),
      ...(row.checklists?.length ? { checklists: mapChecklists(task.checklists) } : {}),
    })
    if (antiga) await cu('DELETE', `/task/${antiga.id}`).catch((e) => { if (e.status !== 404) throw e })
    aviso(`tarefa ${row.titulo}: virou tarefa; recriada no ClickUp (${task.id}) no lugar da subtarefa ${row.clickup_task_id}`)
    return true
  }
  // Só arquivo hospedado pelo ClickUp: anexo do tipo link pode apontar para qualquer endereço, e
  // o download sai do servidor. Sem seguir redirecionamento, com prazo e cortado no limite de tamanho.
  async function baixarAnexoClickup(url) {
    let u
    try { u = new URL(url) } catch { return null }
    if (u.protocol !== 'https:' || !u.hostname.endsWith('.clickup-attachments.com')) return null
    const r = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(30_000) }).catch(() => null)
    if (!r?.ok || !r.body || Number(r.headers.get('content-length')) > LIMITE_ANEXO_BYTES) return null
    const partes = []
    let total = 0
    try {
      for await (const parte of r.body) {
        total += parte.byteLength
        if (total > LIMITE_ANEXO_BYTES) return null
        partes.push(parte)
      }
    } catch { return null }
    return new Blob(partes, { type: r.headers.get('content-type') || 'application/octet-stream' })
  }
  async function postarTarefa(l, payload, row) {
    try { return await cu('POST', `/list/${l.clickup_list_id}/task`, payload) }
    catch (e) {
      if (e.ecode !== 'OAUTH_023' || !payload.assignees.length) throw e
      aviso(`tarefa ${row.titulo}: o ClickUp não deixou atribuir o responsável por este token`)
      return cu('POST', `/list/${l.clickup_list_id}/task`, { ...payload, assignees: [] })
    }
  }
  // Resolve os campos personalizados do space para o formato da API ({ id, value }).
  // value null = campo vazio: no update vira DELETE, na criação é só omitido.
  async function valoresCampos(row, l, quais) {
    const fields = await camposDa(l.clickup_list_id)
    const out = []
    const resolve = (fid, nome, valor, lista = false) => {
      if (valor == null || valor === '' || (Array.isArray(valor) && !valor.length)) { out.push({ id: fid, value: null }); return }
      const vals = (Array.isArray(valor) ? valor : [valor]).map((v) => optionId(fields, fid, v)).filter(Boolean)
      if (!vals.length) { aviso(`tarefa ${row.clickup_task_id || row.titulo}: opção "${valor}" não existe no campo ${nome} desta lista`); return }
      out.push({ id: fid, value: lista ? vals : vals[0] })
    }
    if (quais.has('tipo_tarefa')) resolve(CF.tipoTarefa, 'Tipo de tarefa', row.tipo_tarefa)
    if (quais.has('dificuldade')) resolve(CF.dificuldade, 'Dificuldade', row.dificuldade)
    if (quais.has('departamento')) resolve(CF.departamento, 'Departamento', row.departamento, true)
    if (quais.has('cliente')) { const p = pasta.get(l.pasta_id); const nome = p?.project_id ? projeto.get(p.project_id)?.company_name : null; if (nome) resolve(CF.cliente, 'Cliente', nome) }
    return out
  }
  async function camposPersonalizados(row, l, taskId, quais) {
    for (const c of await valoresCampos(row, l, quais)) {
      if (c.value == null) await cu('DELETE', `/task/${taskId}/field/${c.id}`).catch(ignora())
      else await cu('POST', `/task/${taskId}/field/${c.id}`, { value: c.value })
    }
  }

  // Checklists: compara o da linha com o do ClickUp e aplica a diferença. Os ids do ClickUp
  // são os que a linha guarda (vêm da sincronização); checklist ou item com id que o ClickUp
  // não conhece nasceu aqui e é criado lá. O que só existe no ClickUp é apagado, MAS só se já
  // existia na última sincronização (`desde`): o que foi criado lá depois ainda não chegou à
  // linha e não foi removido por ninguém, então fica. A ordem dos itens não é replicada.
  // Depois a linha recebe a versão do ClickUp (ids novos incluídos).
  async function sincronizarChecklists(taskId, locais, remotos, desde) {
    const limite = ms(desde) ?? 0
    const conhecido = (x) => Number(x?.date_created) > 0 && Number(x.date_created) <= limite
    const checarTempo = () => { if (estourou()) throw new Error('tempo esgotado no checklist; tento de novo na próxima rodada') }
    const remPorId = new Map((remotos || []).map((c) => [String(c.id), c]))
    const vistos = new Set()
    for (const c of locais || []) {
      const nome = String(c.nome || '').trim() || 'Checklist'
      let rc = remPorId.get(String(c.id))
      if (rc) {
        vistos.add(String(rc.id))
        if (rc.name !== nome) await cu('PUT', `/checklist/${rc.id}`, { name: nome })
      } else {
        rc = (await cu('POST', `/task/${taskId}/checklist`, { name: nome })).checklist
      }
      const itensRem = new Map((rc.items || []).map((i) => [String(i.id), i]))
      const itensVistos = new Set()
      for (const it of c.itens || []) {
        checarTempo()
        const nomeItem = String(it.nome || '').trim()
        if (!nomeItem) continue
        const ri = itensRem.get(String(it.id))
        if (ri) {
          itensVistos.add(String(ri.id))
          if (ri.name !== nomeItem || !!ri.resolved !== !!it.feito) await cu('PUT', `/checklist/${rc.id}/checklist_item/${ri.id}`, { name: nomeItem, resolved: !!it.feito })
        } else {
          const antes = new Set([...itensRem.keys(), ...itensVistos])
          const r = await cu('POST', `/checklist/${rc.id}/checklist_item`, { name: nomeItem })
          const novo = (r?.checklist?.items || []).find((x) => !antes.has(String(x.id)))
          if (novo) { itensVistos.add(String(novo.id)); itensRem.set(String(novo.id), novo); if (it.feito) await cu('PUT', `/checklist/${rc.id}/checklist_item/${novo.id}`, { resolved: true }) }
        }
      }
      for (const [id, ri] of itensRem) {
        if (itensVistos.has(id)) continue
        if (!conhecido(ri)) { aviso(`tarefa ${taskId}: item "${ri.name}" do checklist foi criado no ClickUp depois da última sincronização; mantido`); continue }
        await cu('DELETE', `/checklist/${rc.id}/checklist_item/${id}`).catch((e) => { if (e.status !== 404) throw e })
      }
    }
    for (const [id, rc] of remPorId) {
      if (vistos.has(id)) continue
      if (!conhecido(rc)) { aviso(`tarefa ${taskId}: checklist "${rc.name}" foi criado no ClickUp depois da última sincronização; mantido`); continue }
      await cu('DELETE', `/checklist/${id}`).catch((e) => { if (e.status !== 404) throw e })
    }
  }

  // Relação: as duas tarefas precisam existir no ClickUp. Sem o id de uma delas, com a criação
  // na fila, o item volta sem gastar tentativa; sem criação a caminho (lista que não existe no
  // ClickUp, criação que desistiu), não há o que mandar e o item é cancelado com o motivo.
  async function relacao(item, u) {
    const p = item.payload || {}
    if (!p.tarefa_id || !p.relacionada_id || !p.tipo) throw Object.assign(new Error('relação sem payload'), { status: 400 })
    const desfazer = item.operacao === 'desrelacionar'
    // 'duplica' fica só no VertaTask (o gatilho já não enfileira; isto cobre item antigo)
    if (!vaiProClickup(p.tipo)) { await marcar(u.ids, { status: 'cancelado', erro: `relação "${p.tipo}" fica só no VertaTask` }); return 'marcada' }
    const { data: rows } = await sb.from('tarefas_itens').select('id, titulo, clickup_task_id').in('id', [p.tarefa_id, p.relacionada_id])
    const de = (rows || []).find((r) => r.id === p.tarefa_id)
    const para = (rows || []).find((r) => r.id === p.relacionada_id)
    if (!de || !para) {
      // tarefa excluída: a exclusão no ClickUp leva a relação junto
      await marcar(u.ids, { status: desfazer ? 'ok' : 'cancelado', erro: desfazer ? null : 'tarefa não existe mais' }); return 'marcada'
    }
    if (!desfazer) {
      // a relação foi apagada enquanto este item esperava: o 'desrelacionar' vem atrás dele
      const { data: ainda } = await sb.from('tarefas_relacoes').select('id').eq('id', p.relacao_id).maybeSingle()
      if (!ainda) { aviso(`relação ${p.tipo} entre "${de.titulo}" e "${para.titulo}" foi apagada antes do envio; nada mandado`); await marcar(u.ids, { status: 'ok', erro: null }); return 'marcada' }
    }
    const semId = [de, para].filter((r) => !r.clickup_task_id)
    if (semId.length) {
      const { data: criando } = await sb.from('tarefas_outbox').select('id').in('tarefa_id', semId.map((r) => r.id))
        .eq('operacao', 'criar').in('status', ['pendente', 'processando']).limit(1)
      if (criando?.length) { await devolver(u.ids); resumo.devolvidas++; return 'devolvida' }
      await marcar(u.ids, { status: 'cancelado', erro: `tarefa "${semId[0].titulo}" não existe no ClickUp; a relação fica só no VertaTask` }); return 'marcada'
    }
    if (desfazer && p.tipo === 'relacionada') {
      // o link não tem direção: "A relacionada a B" e "B relacionada a A" são o mesmo link lá
      const { data: outras } = await sb.from('tarefas_relacoes').select('id')
        .in('tarefa_id', [de.id, para.id]).in('relacionada_id', [de.id, para.id]).eq('tipo', 'relacionada')
      if (outras?.length) { aviso(`o par "${de.titulo}" / "${para.titulo}" ainda é relacionado no sentido inverso; o link fica`); resumo.relacoes++; return }
    }
    const c = chamadaRelacao(p.tipo, de.clickup_task_id, para.clickup_task_id, desfazer)
    try { await cu(c.method, c.path, c.body) }
    catch (e) {
      if (e.semTempo) throw e
      // já existe (criar) ou já não existe (desfazer) = o ClickUp já está como queremos
      const jaEsta = desfazer ? (e.status === 404 || e.status === 401) : (e.ecode === 'DEPENDS_010' || /already exists/i.test(e.message))
      if (!jaEsta) { if (e.status === 401) e.status = 404; throw e } // 401 = tarefa sem acesso/apagada lá: não adianta tentar de novo
    }
    resumo.relacoes++
  }

  // POST multipart: não passa pelo cu, que manda JSON. Sem resposta até o prazo, o fetch é abortado
  // e o item conta uma tentativa (que confere antes de mandar de novo).
  async function enviarArquivo(taskId, arquivo, nome) {
    const fd = new FormData()
    fd.append('attachment', arquivo, nome)
    const res = await fetch(`${CLICKUP_BASE}/task/${taskId}/attachment`, {
      method: 'POST', headers: { Authorization: token }, body: fd, signal: AbortSignal.timeout(Math.max(prazoEnvio - Date.now(), 1000)),
    })
    if (res.status === 429) throw semTempo(`ClickUp anexo ${taskId}: limite de requisições`)
    const txt = await res.text()
    let json = null; try { json = JSON.parse(txt) } catch { json = null }
    if (!res.ok) { const e = new Error(json?.err || `ClickUp anexo ${taskId}: ${res.status}`); e.status = res.status; e.ecode = json?.ECODE; throw e }
    return json
  }

  // Anexo novo: sem a entrada na linha, o envio foi cancelado; sem o id da tarefa, espera a criação
  // (sem criação a caminho, a tarefa não existe no ClickUp e o anexo fica aqui). `enviado` no payload
  // evita mandar de novo se a rodada acabar depois do POST.
  async function anexar(item, u) {
    const p = item.payload || {}
    const { data: row } = await sb.from('tarefas_itens').select('id, titulo, clickup_task_id, anexos').eq('id', item.tarefa_id).maybeSingle()
    if (!row) { await marcar(u.ids, { status: 'cancelado', erro: 'tarefa não existe mais' }); return 'marcada' }
    const local = (row.anexos || []).find((a) => a.path === p.path)
    if (!local) { aviso(`anexo "${p.name}" de "${row.titulo}" saiu da tarefa antes do envio; nada mandado`); await marcar(u.ids, { status: 'ok', erro: null }); return 'marcada' }
    if (!row.clickup_task_id) {
      const { data: criando } = await sb.from('tarefas_outbox').select('id').eq('tarefa_id', row.id).eq('operacao', 'criar').in('status', ['pendente', 'processando']).limit(1)
      if (criando?.length) { await devolver(u.ids); resumo.devolvidas++; return 'devolvida' }
      await marcar(u.ids, { status: 'cancelado', erro: `tarefa "${row.titulo}" não existe no ClickUp; o anexo fica só no VertaTask` }); return 'marcada'
    }
    if (Number(local.size) > LIMITE_ANEXO_BYTES) throw Object.assign(new Error(`anexo "${local.name}" passa do limite de ${LIMITE_ANEXO_MB} MB; anexe direto no ClickUp`), { status: 400 })
    const taskId = row.clickup_task_id
    const nome = local.name || p.name || 'arquivo'
    if (!p.enviado) {
      // tentativa anterior pode ter chegado ao ClickUp sem a resposta voltar
      const jaFoi = (item.tentativas || 0) > 0 && ((await cu('GET', `/task/${taskId}`))?.attachments || [])
        .find((a) => (a.title || a.name) === nome && Number(a.date) >= (ms(item.created_at) || 0) - 60_000)
      if (jaFoi) { aviso(`anexo "${nome}": a tentativa anterior já tinha chegado ao ClickUp; não mandei de novo`); p.clickup_id = String(jaFoi.id) }
      else {
        if (Date.now() + tempoDoAnexo(local.size) > inicio + orcamentoMs) { await devolver(u.ids); resumo.devolvidas++; return 'devolvida' }
        const { data: arquivo, error } = await sb.storage.from(BUCKET_ANEXOS).download(local.path)
        if (error || !arquivo) {
          if (!/not.?found/i.test(error?.message || error?.name || '')) throw new Error(`Storage ${local.path}: ${error?.message || 'sem arquivo'}`)
          await sb.from('tarefas_itens').update({ anexos: row.anexos.filter((a) => a.path !== local.path), clickup_sync_at: agora(), updated_at: agora() }).eq('id', row.id)
          await marcar(u.ids, { status: 'cancelado', erro: `arquivo "${nome}" não está mais no Storage` }); return 'marcada'
        }
        const enviado = await enviarArquivo(taskId, arquivo, nome)
        if (enviado?.id) p.clickup_id = String(enviado.id)
      }
      await sb.from('tarefas_outbox').update({ payload: { ...p, enviado: true } }).in('id', u.ids)
    }
    const task = await fazClickup(token, prazoEnvio)('GET', `/task/${taskId}`)
    // sem o id (resposta perdida), acha a cópia pelo nome entre as que nenhuma entrada daqui cobre
    const doClickup = mapAnexos(task.attachments)
    const clickupId = p.clickup_id || comAnexosDoClickup(row.anexos, doClickup).filter((a) => a.source === 'clickup' && a.name === nome).pop()?.id
    // relê a linha: a pessoa pode ter anexado ou excluído um arquivo enquanto este subia
    const { data: atual } = await sb.from('tarefas_itens').select('anexos').eq('id', row.id).maybeSingle()
    const anexos = (atual?.anexos || []).map((a) => (a.path === local.path && clickupId ? { ...a, clickup_id: clickupId } : a))
    // excluído aqui enquanto subia: a cópia do ClickUp não volta
    if (clickupId && !anexos.some((a) => a.path === local.path)) anexos.push({ excluido: true, clickup_id: clickupId, name: nome })
    await gravarEspelho(row.id, task, { anexos: comAnexosDoClickup(anexos, doClickup) })
    resumo.anexos++
  }

  const { unidades, canceladas } = agruparFila(fila)
  if (canceladas.length) {
    await sb.from('tarefas_outbox').update({ status: 'cancelado', erro: 'tarefa excluída na mesma rodada', processed_at: agora() }).in('id', canceladas.map((i) => i.id))
    resumo.canceladas = canceladas.length
  }
  // Unidade a unidade. Devolve 'semTempo' quando a invocação acabou o prazo: ela (e o que não
  // começou) volta à fila sem contar tentativa.
  const feitas = new Set() // índices com destino resolvido (ok, erro, devolvida)
  let parar = false
  async function processar(idx) {
    const u = unidades[idx]
    const item = u.item
    resumo.processadas += u.ids.length
    resumo.agrupadas += u.ids.length - 1 // itens que foram juntos com outro (só do que foi processado)
    if ((item.tentativas || 0) > 0 && item.erro) aviso(`tentativa anterior falhou: ${item.erro}`)
    const corpo = async () => {
        if (ehRelacao(item)) return relacao(item, u)
        if (ehEstrutura(item)) return estrutura(item, u)
        if (item.operacao === 'anexar') return anexar(item, u)
        if (item.operacao === 'excluir') {
          await cu('DELETE', `/task/${item.clickup_task_id}`).catch((e) => { if (e.status !== 404) throw e })
          resumo.excluidas++
        } else if (item.operacao === 'comentar') {
          const { data: c } = await sb.from('tarefas_comentarios').select('id, texto, autor_id, clickup_comment_id').eq('id', item.comentario_id).maybeSingle()
          const { data: row } = await sb.from('tarefas_itens').select('clickup_task_id').eq('id', item.tarefa_id).maybeSingle()
          if (!c) throw new Error('comentário não existe mais')
          if (!c.clickup_comment_id) {
            if (!row?.clickup_task_id) {
              // criação ainda na fila: espera por ela sem gastar tentativa (antes as 5 iam embora
              // em segundos e o comentário ficava em erro)
              const { data: criando } = await sb.from('tarefas_outbox').select('id').eq('tarefa_id', item.tarefa_id).eq('operacao', 'criar').in('status', ['pendente', 'processando']).limit(1)
              if (criando?.length) { await devolver(u.ids); resumo.devolvidas++; return 'devolvida' }
              throw new Error('tarefa ainda não existe no ClickUp')
            }
            const autor = perfil.get(c.autor_id)?.name
            // imagem do texto vira "📎 nome" (o comentário do ClickUp é texto puro; o arquivo já vai como anexo)
            const corpo = imagensParaTexto(c.texto)
            const texto = autor ? `${corpo}\n\n(${autor}, via VertaTask)` : corpo
            // @Nome_Sobrenome vira menção de verdade no ClickUp (bloco `tag`), para a pessoa
            // ser avisada lá também. Se o ClickUp recusar os blocos, vai como texto.
            const blocos = blocosComMencoes(texto, perfil)
            const r = blocos
              ? await cu('POST', `/task/${row.clickup_task_id}/comment`, { comment: blocos, notify_all: false })
                .catch((e) => { if (e.status === 400) return cu('POST', `/task/${row.clickup_task_id}/comment`, { comment_text: texto, notify_all: false }); throw e })
              : await cu('POST', `/task/${row.clickup_task_id}/comment`, { comment_text: texto, notify_all: false })
            const cid = String(r.id)
            let { error } = await sb.from('tarefas_comentarios').update({ clickup_comment_id: cid }).eq('id', c.id)
            if (error?.code === '23505') {
              // o evento do nosso próprio POST chegou antes deste update e o webhook gravou uma cópia
              // (autor = dono do token): a cópia sai e o original fica com o id
              await sb.from('tarefas_comentarios').delete().eq('clickup_comment_id', cid).neq('id', c.id)
              ;({ error } = await sb.from('tarefas_comentarios').update({ clickup_comment_id: cid }).eq('id', c.id))
              aviso(`comentário ${c.id}: o webhook gravou uma cópia antes do vínculo; cópia apagada`)
            }
            if (error) throw new Error(`comentário ${c.id}: ${error.message}`)
          }
          resumo.comentadas++
        } else {
          const { data: row } = await sb.from('tarefas_itens').select('*').eq('id', item.tarefa_id).maybeSingle()
          if (!row) throw new Error('tarefa não existe mais')
          const l = lista.get(row.lista_id)
          if (!l) throw new Error('lista não encontrada')
          await garantirLista(l)
          if (item.operacao === 'criar' || !row.clickup_task_id) {
            if (row.clickup_task_id) { await marcar(u.ids, { status: 'ok' }); return 'marcada' } // já criada por outro item da fila
            // outra rodada está criando esta tarefa agora: este item espera a próxima rodada
            const { data: emCurso } = await sb.from('tarefas_outbox').select('id').eq('tarefa_id', row.id).eq('operacao', 'criar').eq('status', 'processando').neq('id', item.id).limit(1)
            if (emCurso?.length) { await devolver(u.ids); resumo.devolvidas++; return 'devolvida' }
            // tentativa anterior criou no ClickUp mas falhou antes de gravar o vínculo: reaproveita
            let task = item.clickup_task_id ? await cu('GET', `/task/${item.clickup_task_id}`).catch(ignora(null)) : null
            if (!task && (item.tentativas || 0) > 0) {
              task = await acharCriadaAntes(row, l.clickup_list_id, item.created_at)
              if (task) {
                aviso(`tarefa ${row.titulo}: a tentativa anterior já tinha criado no ClickUp (${task.id}); reaproveitada em vez de criar de novo`)
                await sb.from('tarefas_outbox').update({ clickup_task_id: String(task.id) }).in('id', u.ids)
              }
            }
            if (task) {
              await camposPersonalizados(row, l, task.id, TODOS_OS_CAMPOS)
              task = await cu('GET', `/task/${task.id}`).catch(ignora(task))
            } else {
              const { payload, st } = await payloadCriar(row, l)
              task = await postarTarefa(l, payload, row)
              // id do ClickUp no item da fila antes de tudo: o webhook taskCreated já casa a
              // tarefa (e não insere cópia), e uma nova tentativa não cria de novo
              await sb.from('tarefas_outbox').update({ clickup_task_id: String(task.id) }).eq('id', item.id)
              if (row.status_tipo === 'closed' && !st) aviso(`tarefa ${row.titulo}: status "${row.status}" não existe na lista do ClickUp`)
            }
            let existe
            if (row.checklists?.length) {
              await sincronizarChecklists(task.id, row.checklists, task.checklists, null)
              task = await cu('GET', `/task/${task.id}`).catch(ignora(task))
              existe = await gravarEspelho(row.id, task, { checklists: mapChecklists(task.checklists) })
            } else existe = await gravarEspelho(row.id, task)
            if (!existe) {
              // apagada aqui durante o POST (ex.: Desfazer de uma recorrente logo depois de concluir): o
              // gatilho só cancela pedido pendente, e sem a linha a tarefa ficaria solta no ClickUp e a
              // sincronização a traria de volta
              await cu('DELETE', `/task/${task.id}`).catch((e) => { if (e.status !== 404) throw e })
              aviso(`tarefa ${row.titulo}: apagada aqui enquanto era criada no ClickUp; apagada lá também`)
              resumo.excluidas++
            } else resumo.criadas++
          } else {
            const quais = new Set(item.campos || [])
            if (quais.has('parent_id') && !row.parent_id && await recriarComoTarefa(row, l, u)) { resumo.atualizadas++; return }
            const body = {}
            if (quais.has('titulo')) body.name = row.titulo
            if (quais.has('descricao')) body.markdown_description = row.descricao || ''
            if (quais.has('prioridade')) body.priority = PRIORIDADE[row.prioridade] || null
            if (quais.has('data_vencimento')) { body.due_date = dataClickUp(row.data_vencimento, row.vencimento_com_hora); body.due_date_time = !!row.vencimento_com_hora }
            if (quais.has('data_inicio')) { body.start_date = dataClickUp(row.data_inicio, row.inicio_com_hora); body.start_date_time = !!row.inicio_com_hora }
            if (quais.has('estimativa_min')) body.time_estimate = row.estimativa_min ? row.estimativa_min * 60000 : null
            if (quais.has('arquivada')) body.archived = !!row.arquivada
            if (quais.has('parent_id')) body.parent = (await paiCu(row)) || null
            if (quais.has('status')) { const st = statusValido(l, row.status); if (st) body.status = st; else aviso(`tarefa ${row.clickup_task_id}: status "${row.status}" não existe na lista do ClickUp`) }
            if (quais.has('responsaveis')) {
              const atual = await cu('GET', `/task/${row.clickup_task_id}`)
              const tem = new Set((atual.assignees || []).map((a) => Number(a.id)))
              const quer = new Set(assigneesDe(row))
              // quem está no ClickUp sem perfil ativo aqui (convidado, perfil desativado) fica em
              // responsaveis_extra e não em responsaveis: não é tirado da tarefa por isso
              const extras = new Set((row.responsaveis_extra || []).map((x) => Number(x?.clickup_id)).filter((n) => n > 0))
              body.assignees = { add: [...quer].filter((x) => !tem.has(x)), rem: [...tem].filter((x) => !quer.has(x) && !extras.has(x)) }
            }
            // Mover de lista (24/11/2026): a tarefa de topo vai pela API v3 (home_list) e as
            // subtarefas vão junto com ela no ClickUp (conferido com uma tarefa de teste). Lá a tarefa
            // movida cai no status padrão da lista nova, por isso o status daqui vai sempre em seguida.
            if (quais.has('lista_id')) {
              if (!row.parent_id) {
                await cu('PUT', `${CLICKUP_V3}/workspaces/${TEAM_ID}/tasks/${row.clickup_task_id}/home_list/${l.clickup_list_id}`, {})
              } else if (quais.has('parent_id')) {
                // subtarefa arrastada para uma mãe de outra lista: trocar o pai já a leva para a lista
                // da mãe no ClickUp (conferido em 24/11/2026). O pai vai sozinho antes, para o status
                // seguinte ser validado na lista nova.
                if ('parent' in body) { await cu('PUT', `/task/${row.clickup_task_id}`, { parent: body.parent }); delete body.parent }
              } else {
                const atual = await cu('GET', `/task/${row.clickup_task_id}`)
                if (String(atual?.list?.id) !== String(l.clickup_list_id)) {
                  // o pai ainda vai para a lista nova (está na fila): esta espera a próxima rodada
                  const { data: paiNaFila } = await sb.from('tarefas_outbox').select('id').eq('tarefa_id', row.parent_id).in('status', ['pendente', 'processando']).not('id', 'in', `(${u.ids.join(',')})`).limit(1)
                  if (paiNaFila?.length) { await devolver(u.ids); resumo.devolvidas++; return 'devolvida' }
                  aviso(`subtarefa ${row.clickup_task_id}: está numa lista diferente da do pai; no ClickUp ela segue o pai`)
                }
              }
              if (!('status' in body)) { const st = statusValido(l, row.status); if (st) body.status = st }
            }
            let task = null
            if (Object.keys(body).length) task = await cu('PUT', `/task/${row.clickup_task_id}`, body)
            if (quais.has('tags')) {
              const atual = task || await cu('GET', `/task/${row.clickup_task_id}`)
              const tem = new Set((atual.tags || []).map((t) => t.name))
              for (const t of row.tags || []) if (!tem.has(t)) await cu('POST', `/task/${row.clickup_task_id}/tag/${encodeURIComponent(t)}`).catch(ignora((e) => aviso(`tag ${t}: ${e.message}`)))
              for (const t of tem) if (!(row.tags || []).includes(t)) await cu('DELETE', `/task/${row.clickup_task_id}/tag/${encodeURIComponent(t)}`).catch(ignora())
            }
            const cfs = new Set([...quais].filter((k) => ['tipo_tarefa', 'dificuldade', 'departamento'].includes(k)))
            if (cfs.size) await camposPersonalizados(row, l, row.clickup_task_id, cfs)
            if (quais.has('checklists')) {
              const atual = await cu('GET', `/task/${row.clickup_task_id}`)
              await sincronizarChecklists(row.clickup_task_id, row.checklists, atual.checklists, row.clickup_sync_at)
            }
            // o PUT já devolve a tarefa com date_updated: só relê quando algo foi por outra chamada
            const reler = !task || quais.has('tags') || cfs.size > 0 || quais.has('checklists')
            const final = reler ? await cu('GET', `/task/${row.clickup_task_id}`).catch(ignora(task)) : task
            if (final) await gravarEspelho(row.id, final, quais.has('checklists') ? { checklists: mapChecklists(final.checklists) } : {})
            resumo.atualizadas++
          }
        }
    }
    try {
      const r = await corpo()
      if (r !== 'marcada' && r !== 'devolvida') {
        await marcar(u.ids, { status: 'ok', erro: null })
        await relerSeIgnorouEvento(u)
      }
      feitas.add(idx)
    } catch (e) {
      if (e.semTempo) {
        // não é erro do item: ele e o resto voltam à fila, sem contar tentativa
        if (!parar) aviso(`tempo esgotado (${e.message}); o resto fica para a próxima chamada`)
        parar = true
        resumo.processadas -= u.ids.length
        resumo.agrupadas -= u.ids.length - 1
        return
      }
      // Tarefa apagada no ClickUp enquanto a edição daqui esperava na fila (30/10/2026: o Victor
      // concluiu duas tarefas da ELEVE no mesmo minuto em que alguém as apagou lá). Não há o que
      // enviar: o item é cancelado em vez de ficar em erro, e a linha é arquivada como faz o
      // webhook no taskDeleted (com a chave de serviço, então não volta para a fila).
      if (e.status === 404 && /task not found/i.test(e.message || '') && item.tarefa_id && item.operacao !== 'criar') {
        await marcar(u.ids, { status: 'cancelado', erro: 'tarefa apagada no ClickUp', ...(reivindicada ? { reivindicado_em: null } : {}) })
        await sb.from('tarefas_itens').update({ arquivada: true, clickup_removida_at: agora(), clickup_sync_at: agora(), updated_at: agora() })
          .eq('id', item.tarefa_id).eq('arquivada', false)
        resumo.canceladas = (resumo.canceladas || 0) + u.ids.length
        feitas.add(idx)
        aviso(`${item.operacao} ${item.tarefa_id}: a tarefa foi apagada no ClickUp; item cancelado e tarefa arquivada aqui`)
        return
      }
      resumo.erros++
      const tentativas = (item.tentativas || 0) + 1
      const desiste = tentativas >= MAX_TENTATIVAS || e.status === 404 || e.status === 400
      // processed_at = agora (marcar): a reivindicação espera `tentativas` minutos antes de pegar o
      // item de novo (migration 154); sem isso, 30 s de 502 no ClickUp gastavam as 5 tentativas
      await marcar(u.ids, { status: desiste ? 'erro' : 'pendente', tentativas, erro: e.message, ...(reivindicada ? { reivindicado_em: null } : {}) })
      feitas.add(idx)
      aviso(`${item.operacao} ${item.tarefa_id || item.comentario_id || item.payload?.lista_id || item.payload?.pasta_id}: ${e.message}${desiste ? ' (desisti)' : ''}`)
    }
  }

  // Até PARALELO unidades ao mesmo tempo, nunca duas da mesma tarefa. Criação (inclusive atualizar
  // de tarefa que ainda não tem id do ClickUp, que vira criação) também vai em paralelo, menos em
  // dois casos que esperam tudo o que está em voo e rodam sozinhos: subtarefa cujo pai é criado
  // nesta mesma rodada (precisa do id dele; o template grava pais antes dos filhos, então o pai já
  // começou) e tarefa em lista que ainda não existe no ClickUp (a lista/pasta é criada uma vez só).
  // Relação de tarefa criada nesta rodada também espera (precisa do id das duas); duas relações do
  // mesmo par nunca vão juntas.
  const criaTarefa = (it) => it.operacao === 'criar' || (it.operacao === 'atualizar' && !it.clickup_task_id)
  const idsCriar = unidades.filter((u) => criaTarefa(u.item) && u.item.tarefa_id).map((u) => u.item.tarefa_id)
  const linhaCriar = new Map()
  for (let i = 0; i < idsCriar.length; i += 150) {
    const { data } = await sb.from('tarefas_itens').select('id, parent_id, lista_id').in('id', idsCriar.slice(i, i + 150))
    for (const r of data || []) linhaCriar.set(r.id, r)
  }
  const criandoAgora = new Set(idsCriar)
  const precisaSozinha = (it) => {
    if (ehEstrutura(it)) return true // pasta e lista são criadas uma vez só: nada em paralelo
    if (ehRelacao(it)) return criandoAgora.has(it.payload?.tarefa_id) || criandoAgora.has(it.payload?.relacionada_id)
    if (!criaTarefa(it)) return false
    const r = linhaCriar.get(it.tarefa_id)
    if (!r) return true // sem a linha, na dúvida, na ordem
    return (r.parent_id && criandoAgora.has(r.parent_id)) || !lista.get(r.lista_id)?.clickup_list_id
  }
  const emVoo = new Map() // promessa → chave (tarefa_id, ou o par da relação)
  const esperarVaga = () => Promise.race(emVoo.keys())
  for (let idx = 0; idx < unidades.length && !parar; idx++) {
    if (estourou()) { aviso('tempo esgotado; o resto fica para a próxima chamada'); break }
    const item = unidades[idx].item
    const chave = ehRelacao(item) ? `par:${chavePar(item.payload?.tarefa_id, item.payload?.relacionada_id)}` : item.tarefa_id || null
    const sozinha = precisaSozinha(item)
    if (sozinha) await Promise.all(emVoo.keys())
    while (emVoo.size >= PARALELO || (chave && [...emVoo.values()].includes(chave))) await esperarVaga()
    if (parar) break
    const p = doItem.run({ avisos: [] }, () => processar(idx)).finally(() => emVoo.delete(p))
    emVoo.set(p, chave)
    if (sozinha) await p
  }
  await Promise.all(emVoo.keys())
  // o que não chegou a ser resolvido (tempo esgotado) volta à fila sem esperar o ttl
  const sobra = unidades.flatMap((u, i) => (feitas.has(i) ? [] : u.ids))
  if (reivindicada && sobra.length) await devolver(sobra)
  resumo.duracao_s = Math.round((Date.now() - inicio) / 100) / 10
  // o que ficou na fila (tempo esgotado, devolvidos, enfileirado durante a rodada): quem
  // chamou continua enquanto houver, em vez de esperar a próxima escrita ou o cron
  // Item que já falhou espera alguns minutos (ver a reivindicação): entra em `aguardando`, não
  // em `restantes`, senão quem chamou ficaria chamando sem nada para fazer.
  const [{ count }, { count: aguardando }] = await Promise.all([
    sb.from('tarefas_outbox').select('id', { count: 'exact', head: true }).eq('status', 'pendente').eq('tentativas', 0),
    sb.from('tarefas_outbox').select('id', { count: 'exact', head: true }).eq('status', 'pendente').gt('tentativas', 0),
  ])
  resumo.restantes = count ?? 0
  resumo.aguardando = aguardando ?? 0
  log(`push: ${resumo.agrupadas} itens juntados, ${resumo.criadas} criadas, ${resumo.atualizadas} atualizadas, ${resumo.excluidas} excluídas, ${resumo.comentadas} comentários, ${resumo.relacoes} relações, ${resumo.anexos} anexos, ${resumo.erros} erros, ${resumo.devolvidas} devolvidas, ${resumo.copias_absorvidas} cópias absorvidas`)
  return resumo
}
