import { json, sb } from './_http.js'
import { tokenDoEvento, verificarTokenGoogle } from './_gworkspace_auth.js'
import { idiomaDoLocale, montarCard, respostaChat, respostaDocs } from './_gworkspace_card.js'
import {
  ACAO_CRIAR, COMANDOS_TAREFA, COMANDO_NOVA_TAREFA, avisoRapido, comandoDoEvento, dialogoAviso, dialogoCriar, emailDoEvento,
  itensDeLista, lerFormulario, linkDaMensagem, pastaPeloNome, respostaCriada, rodapeDeOrigem, textos, tituloDaMensagem,
} from './_gworkspace_acao.js'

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
//
// Ação "Criar tarefa no VertaTask" no menu da mensagem (comando COMANDO_CRIAR_TAREFA, configurado
// em Chat API → Configuração → Comandos, tipo "Ação de mensagem", com "Abrir uma caixa de diálogo"):
// ver _gworkspace_acao.js. Quem clicou é achado pelo e-mail do evento (`chat.user.email`) entre os
// perfis ativos; a tarefa é gravada como essa pessoa pela RPC gworkspace_criar_tarefa (migration 151),
// e por isso segue para o ClickUp pela outbox. O comando de barra /tarefa (COMANDO_NOVA_TAREFA, tipo
// "Comando de barra", também com "Abrir uma caixa de diálogo") abre o mesmo formulário.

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
  return !espacoInterno(espacoDoEvento(evento))
}

// Espaço completo no evento e sem convidados de fora (ver cardResumido).
export function espacoInterno(espaco) {
  if (!espaco?.name || !(espaco.spaceType || espaco.type)) return false
  return espaco.externalUserAllowed !== true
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

// ─── Ação "Criar tarefa" ──────────────────────────────────────────────────────

// URL que o Google chama de volta no botão do formulário: a mesma do deploy (é a audience do token).
const endpointDe = (req) => process.env.GWORKSPACE_AUDIENCE || new URL(req.url).href

const linhas = async (path) => {
  const r = await sb(path, { prefer: null })
  if (!r.ok) throw new Error(`leitura falhou: ${path.split('?')[0]}`)
  return Array.isArray(r.data) ? r.data : []
}

async function usuarioPorEmail(email) {
  const r = await sb('/rpc/gworkspace_usuario', { method: 'POST', prefer: null, body: JSON.stringify({ p_email: email }) })
  if (!r.ok) throw new Error(`gworkspace_usuario ${r.status}`)
  return Array.isArray(r.data) ? r.data[0] || null : null
}

// Guarda o id do Google da pessoa (`chat.user.name` = users/<id>) no perfil: como app, a Chat API só
// acha a conversa direta pelo id, não pelo e-mail, e é por ela que as notificações chegam
// (api/_notificacoes_chat.js). Todo evento do Chat traz os dois.
async function lembrarIdDoChat(evento) {
  const email = emailDoEvento(evento)
  const id = String(evento?.chat?.user?.name || '').replace(/^users\//, '')
  if (!email || !/^\d+$/.test(id)) return
  const u = await usuarioPorEmail(email)
  if (!u?.id) return
  await sb(`/profiles?id=eq.${u.id}&or=(google_chat_id.is.null,google_chat_id.neq.${id})`, {
    method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ google_chat_id: id }),
  })
}

// Listas que a pessoa pode escolher (as do time + a pessoal dela) e a pasta sugerida para o espaço.
export async function opcoesDoDialogo({ usuarioId, espaco, espacoNome }) {
  const [pastas, listas, canais, pessoas, salvo] = await Promise.all([
    linhas('/tarefas_pastas?arquivada=eq.false&select=id,nome,project_id'),
    linhas(`/tarefas_listas?arquivada=eq.false&or=(dono_id.is.null,dono_id.eq.${usuarioId})&select=id,nome,pasta_id,dono_id,clickup_list_id`),
    linhas('/chat_channels?project_id=not.is.null&select=name,project_id'),
    linhas('/profiles?or=(disabled.is.null,disabled.eq.false)&select=id,name&order=name.asc'),
    espaco ? linhas(`/gworkspace_espacos?espaco=eq.${encodeURIComponent(espaco)}&select=pasta_id`) : [],
  ])
  const idsProjetos = [...new Set(pastas.map((p) => p.project_id).filter(Boolean))]
  const projetos = idsProjetos.length ? await linhas(`/projects_v2?id=in.(${idsProjetos.join(',')})&select=id,company_name`) : []
  const empresa = Object.fromEntries(projetos.map((p) => [p.id, p.company_name]))
  const pastaPorId = Object.fromEntries(pastas.map((p) => [p.id, p]))

  const opcoes = listas
    .filter((l) => (l.dono_id ? l.dono_id === usuarioId : pastaPorId[l.pasta_id]))
    .map((l) => {
      const pasta = pastaPorId[l.pasta_id]
      return { id: l.id, nome: l.nome || '—', pastaId: l.pasta_id || null, pessoal: !!l.dono_id, semClickup: !l.dono_id && !l.clickup_list_id, cliente: empresa[pasta?.project_id] || pasta?.nome || '—' }
    })

  let sugerida = salvo[0]?.pasta_id && pastaPorId[salvo[0].pasta_id] ? salvo[0].pasta_id : null
  if (!sugerida && espacoNome) {
    const candidatos = pastas.map((p) => ({
      pastaId: p.id,
      nomes: [p.nome, empresa[p.project_id], ...canais.filter((c) => c.project_id && c.project_id === p.project_id).map((c) => c.name)].filter(Boolean),
    }))
    sugerida = pastaPeloNome(espacoNome, candidatos)
  }
  if (sugerida && !opcoes.some((o) => o.pastaId === sugerida)) sugerida = null
  return { opcoes, sugerida, pessoas: pessoas.map((p) => ({ id: p.id, nome: p.name || '—' })) }
}

async function abrirDialogo(evento, { idioma, endpoint, comando }) {
  const T = textos(idioma)
  const email = emailDoEvento(evento)
  if (!email) {
    console.warn('[gworkspace] comando sem e-mail; chaves do usuário:', Object.keys(evento?.chat?.user || {}).join(','))
    return dialogoAviso({ titulo: T.semUsuarioTitulo, texto: T.semEmail })
  }
  const usuario = await usuarioPorEmail(email)
  if (!usuario) return dialogoAviso({ titulo: T.semUsuarioTitulo, texto: T.semUsuario.replace('{email}', email) })
  if (usuario.restrito) return dialogoAviso({ titulo: T.semUsuarioTitulo, texto: T.restrito })

  const payload = evento.chat.appCommandPayload || {}
  const msg = payload.message || {}
  const espaco = payload.space || msg.space || evento.chat.space || {}
  const tipoEspaco = espaco.spaceType || espaco.type || ''
  // /tarefa: a mensagem do comando não é publicada (o comando abre o diálogo). Título = o texto
  // depois do comando; responde na thread só quando o comando foi digitado numa thread que já existe.
  const barra = comando === COMANDO_NOVA_TAREFA
  const { opcoes, sugerida, pessoas } = await opcoesDoDialogo({ usuarioId: usuario.id, espaco: espaco.name, espacoNome: espaco.displayName })
  const itensLista = itensDeLista(opcoes, { pastaSugerida: sugerida, idioma })
  console.log('[gworkspace] diálogo:', JSON.stringify({ tipo: tipoEspaco || null, sugerida: !!sugerida, listas: itensLista.length, pessoas: pessoas.length }))

  return dialogoCriar({
    idioma,
    endpoint,
    titulo: tituloDaMensagem(barra ? msg.argumentText : msg.text),
    descricao: barra ? '' : msg.text || '',
    itensLista,
    sugerida: !!sugerida,
    pessoas,
    usuarioId: usuario.id,
    parametros: {
      espaco: espaco.name,
      espacoNome: espaco.displayName,
      interno: espacoInterno(espaco) ? '1' : '',
      dm: /DIRECT_MESSAGE|^DM$/.test(tipoEspaco) ? '1' : '',
      ...(barra
        ? { barra: '1', pedido: crypto.randomUUID(), thread: msg.threadReply ? msg.thread?.name : undefined }
        : { mensagem: msg.name, thread: msg.thread?.name, autor: msg.sender?.displayName, quando: msg.createTime }),
    },
  })
}

const ERROS_RPC = { titulo_vazio: 'tituloVazio', lista_invalida: 'listaInvalida', usuario_restrito: 'restrito' }

async function criarDoDialogo(evento, { idioma, req, ctx }) {
  const T = textos(idioma)
  const p = evento.commonEventObject?.parameters || {}
  const form = lerFormulario(evento)
  if (!form.titulo) return avisoRapido(T.tituloVazio)
  if (!form.lista) return avisoRapido(T.listaVazia)
  const email = emailDoEvento(evento)
  if (!email) return avisoRapido(T.semEmail)

  const barra = p.barra === '1'
  const link = barra ? null : linkDaMensagem({ mensagem: p.mensagem, thread: p.thread, dm: p.dm === '1' })
  const descricao = [form.descricao, rodapeDeOrigem({ idioma, autor: p.autor, espaco: p.dm === '1' ? null : p.espacoNome, quando: p.quando, link, barra })]
    .filter(Boolean).join('\n\n')

  const r = await sb('/rpc/gworkspace_criar_tarefa', {
    method: 'POST',
    prefer: null,
    body: JSON.stringify({
      p_email: email,
      p_lista: form.lista,
      p_titulo: form.titulo,
      p_descricao: descricao,
      p_responsaveis: form.responsavel ? [form.responsavel] : [],
      p_vencimento: form.vencimento,
      // Reenvio do mesmo formulário pelo Google = mesma chave. No /tarefa não há mensagem: vale o
      // id gerado ao abrir o diálogo.
      p_chave: [barra ? `barra:${p.pedido}` : p.mensagem, email, form.lista, form.titulo].join('|'),
      p_espaco: p.espaco || null,
      p_espaco_nome: p.espacoNome || null,
      p_mensagem: p.mensagem || null,
    }),
  })
  if (!r.ok) {
    const codigo = String(r.data?.message || '')
    console.warn('[gworkspace] criar recusado:', codigo || r.status)
    if (codigo === 'usuario_nao_encontrado') return avisoRapido(T.semUsuario.replace('{email}', email))
    return avisoRapido(T[ERROS_RPC[codigo]] || T.erro)
  }
  const tarefaId = r.data

  // A tarefa está na outbox; o push leva ao ClickUp (como o debounce do front faz).
  const cron = String(process.env.CRON_SECRET || '').trim()
  if (cron) {
    const push = fetch(new URL('/api/tarefas-push', req.url), { method: 'POST', headers: { Authorization: `Bearer ${cron}` } })
      .catch((e) => console.warn('[gworkspace] push', e.message))
    if (ctx?.waitUntil) ctx.waitUntil(push)
  }

  const usuario = await usuarioPorEmail(email).catch(() => null)
  const url = `${new URL(endpointDe(req)).origin}/tarefas?tarefa=${tarefaId}`
  const dados = await dadosDaTarefa(tarefaId)
  const { card } = montarCard(dados, { url, idioma, resumido: p.interno !== '1' })
  return respostaCriada({ idioma, nome: usuario?.nome, card, tarefaId, thread: p.thread, barra })
}

export default async function handler(req, ctx) {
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
  const lembrar = lembrarIdDoChat(evento).catch((e) => console.warn('[gworkspace] id do Chat:', e.message))
  if (ctx?.waitUntil) ctx.waitUntil(lembrar)

  // Menu da mensagem ou /tarefa → abre o formulário; "Criar tarefa" do formulário → cria.
  const comando = comandoDoEvento(evento)
  if (comando) {
    console.log('[gworkspace] comando:', JSON.stringify({
      id: comando,
      tipo: evento.chat?.appCommandPayload?.appCommandMetadata?.appCommandType || null,
      dialogo: evento.chat?.appCommandPayload?.dialogEventType || null,
      usuario: Object.keys(evento.chat?.user || {}),
      email: !!emailDoEvento(evento),
      argumento: !!evento.chat?.appCommandPayload?.message?.argumentText,
      threadReply: evento.chat?.appCommandPayload?.message?.threadReply ?? null,
    }))
    if (!COMANDOS_TAREFA.includes(comando)) return json({})
    try { return json(await abrirDialogo(evento, { idioma, endpoint: endpointDe(req), comando })) } catch (e) {
      console.error('[gworkspace] diálogo', e)
      return json(avisoRapido(textos(idioma).erro))
    }
  }
  if (evento.commonEventObject?.parameters?.acao === ACAO_CRIAR) {
    console.log('[gworkspace] envio do formulário:', JSON.stringify({ campos: Object.keys(evento.commonEventObject?.formInputs || {}), email: !!emailDoEvento(evento) }))
    try { return json(await criarDoDialogo(evento, { idioma, req, ctx })) } catch (e) {
      console.error('[gworkspace] criar', e)
      return json(avisoRapido(textos(idioma).erro))
    }
  }

  const doChat = evento.chat?.messagePayload?.message
  const url = doChat?.matchedUrl?.url || evento.docs?.matchedUrl?.url
  // Diagnóstico: na 1ª vez num espaço sem o app, o Chat adiciona o app e mostra "erro no servidor"
  // (03/12/2026). Registra os eventos que não são preview, comando nem envio do formulário.
  if (!url) {
    console.log('[gworkspace] outro evento:', JSON.stringify({
      chat: Object.keys(evento.chat || {}),
      tipo: evento.chat?.messagePayload?.space?.spaceType || evento.chat?.addedToSpacePayload?.space?.spaceType || null,
      dialogo: evento.chat?.buttonClickedPayload?.dialogEventType || null,
      parametros: Object.keys(evento.commonEventObject?.parameters || {}),
    }))
  }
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
