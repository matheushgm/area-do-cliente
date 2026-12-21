// Cliente novo nasce no VertaTask (21/12/2026): pasta ligada ao projeto, lista "Geral" e as
// tarefas do template de onboarding, com as datas a partir do início do contrato. No lugar do
// create_client_folder do ClickUp. Pasta e lista vão ao ClickUp pela fila (migration 185) e as
// tarefas pela outbox de sempre, enquanto ele existir. Mesmo cálculo do "Aplicar template".
import { STATUSES_PADRAO, statusInicial, novoId } from './tarefas'
import { itensDoTemplate, planejarAplicacao, perfilDoUsuarioCliente } from './templates'

export const TEMPLATE_ONBOARDING = 'Onboarding do cliente (Geral) v2'

/** { pasta, lista, tarefas, error } — error só quando nada de útil foi criado. */
export async function criarClienteNoVertaTask(supabase, { projeto, squad, membros = [], dataInicio, user }) {
  const nome = String(projeto.company_name || projeto.companyName || '').trim()
  const { data: pasta, error: e1 } = await supabase.from('tarefas_pastas')
    .insert({ nome, project_id: projeto.id, posicao: Date.now(), espaco: 'Clientes' }).select().single()
  if (e1) return { error: e1.message }
  const { data: lista, error: e2 } = await supabase.from('tarefas_listas')
    .insert({ pasta_id: pasta.id, nome: 'Geral', statuses: STATUSES_PADRAO, posicao: 0 }).select().single()
  if (e2) return { pasta, error: e2.message }

  const { data: tpl, error: e3 } = await supabase.from('tarefas_modelos').select('*').eq('nome', TEMPLATE_ONBOARDING).maybeSingle()
  if (e3 || !tpl) return { pasta, lista, tarefas: 0, error: e3?.message || `template "${TEMPLATE_ONBOARDING}" não encontrado` }

  const plano = planejarAplicacao(itensDoTemplate(tpl), {
    dataInicio, squad, cliente: nome,
    usuarioClienteId: perfilDoUsuarioCliente(membros),
    ativos: new Set(membros.map((m) => m.id)),
  })
  const st = statusInicial(STATUSES_PADRAO)
  const mapa = new Map() // id do item do template → id da tarefa criada
  const base = Date.now()
  for (const [i, l] of plano.entries()) {
    const parent_id = l.paiId ? mapa.get(l.paiId) : null
    if (l.paiId && !parent_id) continue
    const it = l.item
    const { data, error } = await supabase.from('tarefas_itens').insert({
      lista_id: lista.id, parent_id, titulo: l.titulo, descricao: l.descricao, posicao: base + i,
      status: st.key, status_tipo: st.tipo,
      prioridade: it.prioridade || null, estimativa_min: it.estimativa_min || null, tipo_tarefa: it.tipo_tarefa || null,
      dificuldade: it.dificuldade || null, departamento: it.departamento || [], responsaveis: l.responsaveis,
      data_inicio: l.data_inicio, data_vencimento: l.data_vencimento,
      checklists: (it.checklists || []).map((c) => ({ ...c, id: novoId(), itens: (c.itens || []).map((x) => ({ ...x, id: novoId(), feito: false })) })),
      criado_por: user?.id || null, criador_nome: user?.name || null,
    }).select('id').single()
    if (error) return { pasta, lista, tarefas: mapa.size, error: error.message }
    mapa.set(it.id, data.id)
  }
  const relacoes = plano.flatMap((l) => (l.item.depende_de || []).filter((d) => mapa.has(d) && mapa.has(l.item.id))
    .map((d) => ({ tarefa_id: mapa.get(d), relacionada_id: mapa.get(l.item.id), tipo: 'bloqueia', criado_por: user?.id || null })))
  if (relacoes.length) {
    const { error } = await supabase.from('tarefas_relacoes').insert(relacoes)
    if (error) return { pasta, lista, tarefas: mapa.size, error: error.message }
  }
  return { pasta, lista, tarefas: mapa.size }
}
