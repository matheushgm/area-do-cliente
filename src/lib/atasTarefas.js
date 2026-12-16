// Próximos passos da ata = rascunhos de tarefa. O passo guarda o que o cliente lê (title, owner, due_date,
// lado) e, em `tarefa`, o resto dos campos do VertaTask (descrição, prioridade, lista, checklists…), que é
// interno: o link público e o portal tiram essa chave (api/_ata_publica.js). Campo novo da tarefa entra nela.
// Aprovar cria a tarefa com o token de quem clicou, então ela vai ao ClickUp como qualquer tarefa da tela.
import { deInputDate, paraInputDate } from './tarefas'
import { linhaRelacao } from '../components/Tarefas/TarefaExtras'
import { fmtDate } from './utils'
import { apiFetch } from './api'
import { t } from '../i18n'

const VAZIO = {
  descricao: '', status: null, prioridade: null, data_inicio: null, estimativa_min: null, tipo_tarefa: null, dificuldade: null,
  departamento: [], recorrencia: null, subtarefas: [], relacoes: [], checklists: [],
}

/**
 * Passo → tarefa no formato do VertaTask. Passo do cliente sem responsável vai para o usuário Cliente.
 * `listas` = Map lista → projeto, com as listas dos projetos da ata: a lista escolhida é o que diz para qual projeto a
 * tarefa vai, e a que não é de nenhum deles (projeto tirado da ata) volta para a padrão, `listaId`.
 */
export function tarefaDoPasso(passo, { listaId = null, clienteId = null, listas = null } = {}) {
  const proprios = passo.responsaveis || []
  const escolhida = passo.tarefa?.lista_id
  const valida = escolhida && (!listas || listas.has(escolhida))
  return {
    ...VAZIO,
    ...passo.tarefa,
    lista_id: valida ? escolhida : listaId,
    ...(escolhida && !valida && { status: null }),
    titulo: passo.title || '',
    responsaveis: !proprios.length && passo.lado === 'cliente' && clienteId ? [clienteId] : proprios,
    data_vencimento: passo.due_date ? deInputDate(passo.due_date) : null,
  }
}

/** Aplica no passo uma edição feita na tarefa. `owner` acompanha os responsáveis (é o nome que o cliente lê). */
export function editarPasso(passo, patch, membrosMap) {
  const { titulo, responsaveis, data_vencimento, ...tarefa } = patch
  const novo = { ...passo }
  if ('titulo' in patch) novo.title = titulo
  if ('data_vencimento' in patch) novo.due_date = data_vencimento ? paraInputDate(data_vencimento) : ''
  if ('responsaveis' in patch) {
    novo.responsaveis = responsaveis
    if (passo.lado !== 'cliente') novo.owner = responsaveis.map((id) => membrosMap.get(id)?.name).filter(Boolean).join(', ')
  }
  if ('lista_id' in patch) tarefa.status = null // cada lista tem os seus status
  if (tarefa.relacoes) tarefa.relacoes = tarefa.relacoes.map((r) => ({ ...r, alvo: { id: r.alvo.id, titulo: r.alvo.titulo, status_tipo: r.alvo.status_tipo } }))
  if (Object.keys(tarefa).length) novo.tarefa = { ...passo.tarefa, ...tarefa }
  return novo
}

/** Campos sem os quais o passo não vira tarefa. */
export const camposFaltando = (tarefa) => [
  !tarefa.titulo.trim() && 'titulo',
  !tarefa.responsaveis.length && 'responsaveis',
  !tarefa.data_vencimento && 'data_vencimento',
].filter(Boolean)

/**
 * Cria no VertaTask as tarefas dos passos `ids`, com subtarefas e relações, e guarda o `tarefa_id` em cada um.
 * `criarTarefa` é a do useTarefas. Devolve { minute, criadas, falhas, incompletas } (incompleta = a tarefa
 * nasceu, mas alguma subtarefa ou relação não).
 */
export async function criarTarefasDaAta({ supabase, minute, projectId, user, ids, criarTarefa, listaId, listas, clienteId }) {
  const pendentes = (minute.next_actions || []).filter((a) => !a.tarefa_id && ids.includes(a.id))
  if (!pendentes.length) return { minute, criadas: 0, falhas: 0, incompletas: 0 }
  const padrao = { listaId, listas, clienteId }
  if (pendentes.some((a) => !tarefaDoPasso(a, padrao).lista_id)) throw new Error(t('atas.tarefas.semLista'))

  const origem = t('atas.tarefas.descricao', { ata: minute.title, data: fmtDate(minute.meeting_date) })

  let incompletas = 0
  const feitas = await Promise.all(pendentes.map(async (a, i) => {
    const { subtarefas, relacoes, ...tarefa } = tarefaDoPasso(a, padrao)
    const link = `${window.location.origin}/cliente/${listas.get(tarefa.lista_id) || projectId}/atas?ata=${minute.id}`
    const descricao = [
      tarefa.descricao?.trim(),
      origem,
      a.lado === 'cliente' && a.owner ? t('atas.tarefas.responsavelCliente', { nome: a.owner }) : null,
      `[${t('atas.tarefas.abrirAta')}](${link})`,
    ].filter(Boolean).join('\n\n')
    const { data, error } = await criarTarefa({ ...tarefa, descricao, posicao: Date.now() + i })
    if (error) { console.warn('[atas] tarefa que falhou:', a.title, error); return null }
    let ok = true
    for (const s of subtarefas) {
      const r = await criarTarefa({ lista_id: data.lista_id, parent_id: data.id, titulo: s.titulo, responsaveis: tarefa.responsaveis })
      if (r.error) ok = false
    }
    if (relacoes.length) {
      const r = await supabase.from('tarefas_relacoes').insert(relacoes.map((x) => ({ ...linhaRelacao(data.id, x.tipo, x.alvo.id), criado_por: user?.id || null })))
      if (r.error) ok = false
    }
    if (!ok) incompletas++
    return [a.id, data.id]
  }))

  const porPasso = new Map(feitas.filter(Boolean))
  const next_actions = minute.next_actions.map((a) => (porPasso.has(a.id) ? { ...a, tarefa_id: porPasso.get(a.id) } : a))
  const { data: salva, error } = await supabase.from('meeting_minutes').update({ next_actions }).eq('id', minute.id).select().single()
  if (error) throw error
  apiFetch('/api/tarefas-push', { body: {} }).catch(() => {}) // a ata nova remonta a tela e cancelaria o envio do useTarefas
  return { minute: salva, criadas: porPasso.size, falhas: pendentes.length - porPasso.size, incompletas }
}
