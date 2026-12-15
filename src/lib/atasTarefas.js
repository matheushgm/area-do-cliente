// Próximos passos da ata → tarefas do VertaTask na lista "Geral" do cliente (ou a primeira da pasta).
// Grava com o token de quem clicou, então cada tarefa entra na outbox e vai ao ClickUp como qualquer
// tarefa criada na tela. Passo da agência vai para os responsáveis escolhidos; passo do cliente, para o
// perfil "Cliente" do ClickUp (o mesmo dos templates). Cada passo guarda o `tarefa_id`.
import { statusDaLista, statusInicial, deInputDate } from './tarefas'
import { perfilDoUsuarioCliente } from './templates'
import { fmtDate } from './utils'
import { apiFetch } from './api'
import { t } from '../i18n'

export const passosSemTarefa = (minute) => (minute?.next_actions || []).filter((a) => !a.tarefa_id && String(a.title || '').trim())

/** Cria as tarefas dos passos `ids` (sem `ids`, de todos os que faltam). Devolve { minute, criadas, falhas }. */
export async function criarTarefasDaAta({ supabase, minute, projectId, user, membros, ids }) {
  const pendentes = passosSemTarefa(minute).filter((a) => !ids || ids.includes(a.id))
  if (!pendentes.length) return { minute, criadas: 0, falhas: 0 }

  const { data: pastas, error: e1 } = await supabase.from('tarefas_pastas').select('id').eq('project_id', projectId).eq('arquivada', false)
  if (e1) throw e1
  const { data: listas, error: e2 } = pastas?.length
    ? await supabase.from('tarefas_listas').select('id,nome,statuses').in('pasta_id', pastas.map((p) => p.id)).eq('arquivada', false).is('dono_id', null).order('posicao')
    : { data: [] }
  if (e2) throw e2
  const lista = (listas || []).find((l) => /^geral$/i.test(String(l.nome || '').trim())) || listas?.[0]
  if (!lista) throw new Error(t('atas.tarefas.semLista'))

  const st = statusInicial(statusDaLista(lista))
  const cliente = perfilDoUsuarioCliente(membros)
  const link = `${window.location.origin}/cliente/${projectId}/atas?ata=${minute.id}`
  const origem = t('atas.tarefas.descricao', { ata: minute.title, data: fmtDate(minute.meeting_date) })

  const criadas = await Promise.all(pendentes.map(async (a, i) => {
    const doCliente = a.lado === 'cliente'
    const descricao = [
      origem,
      doCliente && a.owner ? t('atas.tarefas.responsavelCliente', { nome: a.owner }) : null,
      `[${t('atas.tarefas.abrirAta')}](${link})`,
    ].filter(Boolean).join('\n\n')
    const { data, error } = await supabase.from('tarefas_itens').insert({
      lista_id: lista.id,
      titulo: a.title.trim(),
      descricao,
      status: st.key,
      status_tipo: st.tipo || 'open',
      responsaveis: doCliente ? (cliente ? [cliente] : []) : (a.responsaveis || []),
      data_vencimento: a.due_date ? deInputDate(a.due_date) : null,
      posicao: Date.now() + i,
      criado_por: user?.id || null,
      criador_nome: user?.name || null,
    }).select('id').single()
    return { passo: a.id, tarefa: error ? null : data.id, erro: error?.message }
  }))

  const porPasso = new Map(criadas.filter((c) => c.tarefa).map((c) => [c.passo, c.tarefa]))
  const next_actions = (minute.next_actions || []).map((a) => (porPasso.has(a.id) ? { ...a, tarefa_id: porPasso.get(a.id) } : a))
  const { data: salva, error: e3 } = await supabase.from('meeting_minutes').update({ next_actions }).eq('id', minute.id).select().single()
  if (e3) throw e3
  apiFetch('/api/tarefas-push', { body: {} }).catch(() => {}) // o cron e a próxima edição também empurram
  const falhas = criadas.filter((c) => !c.tarefa)
  if (falhas.length) console.warn('[atas] tarefas que falharam:', falhas)
  return { minute: salva, criadas: porPasso.size, falhas: falhas.length }
}
