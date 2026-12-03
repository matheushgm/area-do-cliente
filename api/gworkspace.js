import { json, sb } from './_http.js'
import { tokenDoEvento, verificarTokenGoogle } from './_gworkspace_auth.js'
import { idiomaDoLocale, montarCard, respostaChat, respostaDocs } from './_gworkspace_card.js'

// Add-on do Google Workspace (runtime HTTP) do VertaTask, v1: preview de link de tarefa.
// Quem cola `https://<área>/tarefas?tarefa=<uuid>` no Google Chat vê um card com status,
// responsáveis, vencimento, prioridade e subtarefas; no Google Docs o link vira smart chip.
//
// Configuração (Google Cloud): Chat API marcada como "Workspace add-on", com este URL como
// endpoint e o padrão de link host `app.revenuelab.com.br` + prefixo `tarefas`; deploy HTTP no
// Marketplace SDK com o manifesto `docs/gworkspace-addon.json` (smart chip do Docs).
// Env: GWORKSPACE_AUDIENCE (este URL, como no deploy) e GWORKSPACE_SA_EMAIL (conta de serviço do
// deploy). Ver _gworkspace_auth.js.
//
// Lê com a chave de serviço: a tarefa da lista pessoal (`privada_de`) nunca sai, porque o card
// aparece para o espaço inteiro. Card completo só em espaço do Chat sem convidados de fora
// (`cardResumido`); no Docs e em evento sem o espaço, só título e status.
// Ainda não confere QUEM colou o link (exige o escopo userinfo.email, fase 2): a proteção da v1 é
// o add-on instalado só no domínio, o id da tarefa ser um uuid e o card resumido fora do time.

export const config = { runtime: 'edge', regions: ['iad1'] }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CAMPOS = 'id,titulo,status,status_tipo,prioridade,data_vencimento,vencimento_com_hora,data_conclusao,responsaveis,responsaveis_extra,arquivada,privada_de,lista_id'

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()

// id da tarefa no link; null = link do VertaTask que não é de uma tarefa (sem preview)
export function tarefaDoLink(url) {
  try {
    const u = new URL(url)
    if (!/^\/tarefas\/?$/.test(u.pathname)) return null
    const id = u.searchParams.get('tarefa') || ''
    return UUID_RE.test(id) ? id : null
  } catch { return null }
}

function espacoDoEvento(evento) {
  return evento?.chat?.messagePayload?.space || evento?.chat?.messagePayload?.message?.space || null
}

// Card completo só no Chat, num espaço que veio no evento e não aceita gente de fora. O Google manda o
// evento no JSON do proto3, que OMITE booleano falso: `externalUserAllowed` só aparece quando é true
// (conferido em 03/12/2026 numa DM com o app: o card saía resumido com a regra `=== false`). Então:
// espaço presente e sem `externalUserAllowed: true` = só gente do domínio. O espaço precisa vir inteiro
// (com `spaceType`, que o log de 03/12 mostrou chegar): um espaço só com o nome não diz nada sobre quem
// está lá, e a falta do campo não pode valer como "interno". Sem o espaço completo no evento e no Docs (o
// arquivo pode estar compartilhado fora) = só título, status e botão.
export function cardResumido(evento) {
  if (!evento?.chat?.messagePayload?.message) return true
  const espaco = espacoDoEvento(evento)
  if (!espaco?.name || !(espaco.spaceType || espaco.type)) return true
  return espaco.externalUserAllowed === true
}

async function primeira(path) {
  const { data, ok } = await sb(path, { prefer: null })
  if (!ok) throw new Error(`leitura falhou: ${path.split('?')[0]}`)
  return Array.isArray(data) ? data[0] || null : null
}

// Monta os dados do card a partir do banco.
export async function dadosDaTarefa(id) {
  const t = await primeira(`/tarefas_itens?id=eq.${id}&select=${CAMPOS}`)
  if (!t) return { tipo: 'nao_encontrada' }
  if (t.privada_de) return { tipo: 'privada' }

  const lista = t.lista_id ? await primeira(`/tarefas_listas?id=eq.${t.lista_id}&select=nome,statuses,pasta_id`) : null
  const [pasta, filhas, perfis] = await Promise.all([
    lista?.pasta_id ? primeira(`/tarefas_pastas?id=eq.${lista.pasta_id}&select=nome,project_id`) : null,
    sb(`/tarefas_itens?parent_id=eq.${id}&arquivada=eq.false&select=status_tipo`, { prefer: null }).then((r) => (Array.isArray(r.data) ? r.data : [])),
    (t.responsaveis || []).length
      ? sb(`/profiles?id=in.(${t.responsaveis.join(',')})&select=id,name`, { prefer: null }).then((r) => (Array.isArray(r.data) ? r.data : []))
      : [],
  ])

  let cliente = pasta?.nome || null
  if (pasta?.project_id) {
    const p = await primeira(`/projects_v2?id=eq.${pasta.project_id}&select=company_name`).catch(() => null)
    if (p?.company_name) cliente = p.company_name
  }

  const statuses = Array.isArray(lista?.statuses) ? lista.statuses : []
  const st = statuses.find((s) => s.key === t.status) || statuses.find((s) => norm(s.label) === norm(t.status))
  const nomePorId = Object.fromEntries(perfis.map((p) => [p.id, p.name]))
  const pessoas = [
    ...(t.responsaveis || []).map((uid) => nomePorId[uid]).filter(Boolean),
    ...(t.responsaveis_extra || []).map((e) => e?.nome).filter(Boolean),
  ]

  return {
    tipo: 'tarefa',
    tarefa: t,
    status: st ? { label: st.label, cor: st.cor } : null,
    cliente,
    lista: lista?.nome || null,
    pessoas,
    subtarefas: { total: filhas.length, concluidas: filhas.filter((f) => f.status_tipo === 'closed').length },
  }
}

export default async function handler(req) {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)
  const evento = await req.json().catch(() => null)
  if (!evento) return json({ error: 'invalid body' }, 400)

  const auth = await verificarTokenGoogle(tokenDoEvento(req, evento), {
    audience: process.env.GWORKSPACE_AUDIENCE,
    email: process.env.GWORKSPACE_SA_EMAIL,
  }).catch((e) => ({ ok: false, motivo: e.message }))
  if (!auth.ok) {
    console.warn('[gworkspace] recusado:', auth.motivo)
    return json({ error: 'unauthorized' }, 401)
  }

  const idioma = idiomaDoLocale(evento.commonEventObject?.userLocale)
  const doChat = evento.chat?.messagePayload?.message
  const url = doChat?.matchedUrl?.url || evento.docs?.matchedUrl?.url
  const id = url ? tarefaDoLink(url) : null
  // Evento sem link de tarefa (app adicionado ao espaço, link de outra tela): nada a mostrar.
  if (!id) return json({})
  // Mensagem de outro app: o preview só se anexa a mensagem de pessoa.
  if (doChat && doChat.sender?.type === 'BOT') return json({})

  try {
    const dados = await dadosDaTarefa(id)
    const espaco = espacoDoEvento(evento)
    if (doChat) console.log('[gworkspace] chat:', JSON.stringify({ tipo: espaco?.spaceType || espaco?.type || null, externo: espaco?.externalUserAllowed ?? null }))
    const pronto = montarCard(dados, { url, idioma, resumido: cardResumido(evento) })
    return json(doChat ? respostaChat(pronto, id) : respostaDocs(pronto))
  } catch (e) {
    console.error('[gworkspace]', e)
    return json({})
  }
}
