// Card de tarefa do VertaTask no Google Chat: dados do banco (dadosDaTarefa, também do preview de link)
// e o card "X criou uma tarefa" que acompanha a tarefa (migration 159).
//
// A resposta do "Criar tarefa" / `/tarefa` é publicada pela Chat API (publicarCardCriado) para termos o
// nome da mensagem; createMessageAction não o devolve. Mudou a tarefa ou uma subtarefa, o gatilho
// marca `card_pendente` e atualizarCardsChat (chamado junto das notificações: /api/tarefas-push,
// webhook do ClickUp e rodada de /api/tarefas-sync) edita só os cards da mensagem.
import { sb } from './_http.js'
import { montarCard } from './_gworkspace_card.js'
import { credencialChat, tokenChat, publicarMensagem, editarCards } from './_gchat.js'

const CAMPOS = 'id,titulo,status,status_tipo,prioridade,data_vencimento,vencimento_com_hora,data_conclusao,responsaveis,responsaveis_extra,arquivada,privada_de,lista_id'
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()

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

export const cardIdCriada = (tarefaId) => `vertatask-criada-${tarefaId}`
const origem = () => { try { return new URL(process.env.GWORKSPACE_AUDIENCE).origin } catch { return 'https://app.revenuelab.com.br' } }

export async function cardsDaTarefa(tarefaId, { idioma = 'pt', resumido = true } = {}) {
  const { card } = montarCard(await dadosDaTarefa(tarefaId), { url: `${origem()}/tarefas?tarefa=${tarefaId}`, idioma, resumido })
  return [{ cardId: cardIdCriada(tarefaId), card }]
}

/**
 * Publica a resposta do "Criar tarefa" no espaço e guarda o nome da mensagem. true = publicada (ou já
 * estava: o Google reenvia o formulário); false = quem chama responde com createMessageAction (card parado).
 */
export async function publicarCardCriado({ tarefaId, espaco, thread, mensagem, idioma, resumido }) {
  const cred = credencialChat()
  if (!cred || !espaco) return false
  try {
    const ja = await primeira(`/gworkspace_tarefas?tarefa_id=eq.${tarefaId}&card_mensagem=not.is.null&select=card_mensagem`)
    if (ja) return true
    const criada = await publicarMensagem(await tokenChat(cred), espaco, mensagem, thread || null)
    if (!criada?.name) return false
    const r = await sb(`/gworkspace_tarefas?tarefa_id=eq.${tarefaId}`, {
      method: 'PATCH', prefer: 'return=minimal',
      body: JSON.stringify({ card_mensagem: criada.name, card_resumido: !!resumido, card_idioma: idioma, card_pendente: false }),
    })
    if (!r.ok) console.warn('[gworkspace] card publicado, nome não gravado:', r.status)
    return true
  } catch (e) {
    console.warn('[gworkspace] publicar card:', e.message)
    return false
  }
}

/** Edita os cards marcados pelo gatilho da migration 159. */
export async function atualizarCardsChat() {
  const cred = credencialChat()
  if (!cred) return { pulado: 'GCHAT_SA_KEY não configurada' }
  // reivindica desmarcando: duas chamadas ao mesmo tempo não pegam a mesma linha
  const r = await sb('/gworkspace_tarefas?card_pendente=eq.true&card_mensagem=not.is.null&select=tarefa_id,card_mensagem,card_resumido,card_idioma', {
    method: 'PATCH', body: JSON.stringify({ card_pendente: false }),
  })
  if (!r.ok) return { erro: `gworkspace_tarefas ${r.status}` }
  const fila = Array.isArray(r.data) ? r.data : []
  if (!fila.length) return { editados: 0 }

  const resumo = { editados: 0, erros: 0 }
  let token
  try { token = await tokenChat(cred) } catch (e) {
    await sb(`/gworkspace_tarefas?tarefa_id=in.(${fila.map((c) => c.tarefa_id).join(',')})`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ card_pendente: true }) })
    return { erro: e.message }
  }
  for (const c of fila) {
    try {
      await editarCards(token, c.card_mensagem, await cardsDaTarefa(c.tarefa_id, { idioma: c.card_idioma || 'pt', resumido: c.card_resumido }))
      resumo.editados++
    } catch (e) {
      resumo.erros++
      console.warn('[gworkspace] editar card:', c.tarefa_id, e.message)
      // mensagem apagada: para de tentar; limite ou Google fora: tenta na próxima chamada; o resto (400, 403) só registra
      const mudar = e.status === 404 ? { card_mensagem: null } : (!e.status || e.status === 429 || e.status >= 500) ? { card_pendente: true } : null
      if (mudar) await sb(`/gworkspace_tarefas?tarefa_id=eq.${c.tarefa_id}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify(mudar) })
    }
  }
  return resumo
}
