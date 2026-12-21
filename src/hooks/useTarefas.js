// Camada de dados do módulo Tarefas: pastas → listas → tarefas → comentários,
// direto no Supabase (RLS: todo o time). Atualizações otimistas + realtime
// para que duas pessoas na mesma lista vejam as mudanças uma da outra.
import { useState, useEffect, useCallback, useRef, useMemo, startTransition } from 'react'
import { apiFetch } from '../lib/api'
import { supabase } from '../lib/supabase'
import { STATUSES_PADRAO, statusDaLista, statusInicial, statusAoMover, datasCoerentes, tarefaEntraNaCarga } from '../lib/tarefas'
import { t as tr } from '../i18n'

const PAGINA = 1000
const TODAS_CONCLUIDAS = `${-Infinity}|${Infinity}` // chave de carregarConcluidas sem período
// Recuperação depois de uma queda do realtime: folga para relógio do navegador adiantado e
// para escrita em andamento; intervalo mínimo entre conferências ao voltar para a aba; e a
// partir de que intervalo vale conferir também pastas e listas.
const RECUPERA_FOLGA_MS = 5 * 60_000
const RECUPERA_INTERVALO_MS = 30_000
const RECUPERA_ESTRUTURA_MS = 2 * 60_000

async function selectPaginado(query) {
  const out = []
  for (let de = 0; de < 100000; de += PAGINA) {
    const { data, error } = await query.range(de, de + PAGINA - 1)
    if (error) throw error
    out.push(...(data || []))
    if (!data || data.length < PAGINA) break
  }
  return out
}

/**
 * Como o selectPaginado, mas a 1ª página traz a contagem e as demais saem juntas (2 idas ao
 * servidor em vez de uma por página). `montar(comContagem)` devolve uma query NOVA a cada
 * chamada, com ordem total (desempate por id), senão as páginas repetem ou pulam linhas.
 */
async function selectParalelo(montar) {
  const { data, count, error } = await montar(true).range(0, PAGINA - 1)
  if (error) throw error
  const resto = Math.max(0, Math.ceil((count ?? 0) / PAGINA) - 1)
  const paginas = await Promise.all(Array.from({ length: resto }, (_, k) => montar(false).range((k + 1) * PAGINA, (k + 2) * PAGINA - 1)))
  const out = [...(data || [])]
  for (const pg of paginas) { if (pg.error) throw pg.error; out.push(...(pg.data || [])) }
  return out
}

export function useTarefas(user) {
  const [pastas, setPastas] = useState([])
  const [listas, setListas] = useState([])
  const [loadingEstrutura, setLoadingEstrutura] = useState(true)
  const [itens, setItens] = useState({})            // id → tarefa
  const [comentarios, setComentarios] = useState({}) // tarefaId → [comentário]
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState(null)
  const carregadas = useRef(new Set())               // lista_id já carregada
  const minhasCarregadas = useRef(false)

  const listasMap = useMemo(() => new Map(listas.map((l) => [l.id, l])), [listas])
  const pastasMap = useMemo(() => new Map(pastas.map((p) => [p.id, p])), [pastas])

  // ── Estrutura ──────────────────────────────────────────────────────────────
  const carregarEstrutura = useCallback(async ({ silencioso = false } = {}) => {
    if (!silencioso) setLoadingEstrutura(true)
    try {
      const [{ data: p, error: e1 }, { data: l, error: e2 }] = await Promise.all([
        supabase.from('tarefas_pastas').select('*').eq('arquivada', false).order('posicao').order('nome'),
        supabase.from('tarefas_listas').select('*').eq('arquivada', false).order('posicao').order('nome'),
      ])
      if (e1) throw e1
      if (e2) throw e2
      setPastas(p || [])
      setListas(l || [])
    } catch (e) {
      console.error('Erro ao carregar estrutura de tarefas:', e)
      if (!silencioso) setErro(e.message)
    } finally {
      if (!silencioso) setLoadingEstrutura(false)
    }
  }, [])

  useEffect(() => { carregarEstrutura() }, [carregarEstrutura])

  // ── Tarefas ────────────────────────────────────────────────────────────────
  // Excluir/arquivar com "Desfazer" (AreaTarefas): a tarefa some da tela na hora e só é gravada
  // depois do prazo. Enquanto isso nenhuma carga, recuperação ou evento a traz de volta.
  const ocultas = useRef(new Set())
  // Arquivadas que a tela pediu de propósito (link da tarefa ou "Arquivadas" da barra). As cargas
  // e o realtime descartam toda arquivada; estas continuam na memória e recebem as atualizações.
  const fixadas = useRef(new Set())
  const mesclar = useCallback((rows) => {
    if (!rows?.length) return
    setItens((prev) => {
      const next = { ...prev }
      for (const r of rows) if (!ocultas.current.has(r.id)) next[r.id] = r
      return next
    })
  }, [])

  const carregarListas = useCallback(async (listaIds, { force = false } = {}) => {
    const faltam = (listaIds || []).filter((id) => force || !carregadas.current.has(id))
    if (!faltam.length) return
    setCarregando(true)
    try {
      const rows = await selectPaginado(
        supabase.from('tarefas_itens').select('*').in('lista_id', faltam).eq('arquivada', false).order('posicao').order('created_at'),
      )
      faltam.forEach((id) => carregadas.current.add(id))
      mesclar(rows)
    } catch (e) {
      console.error('Erro ao carregar tarefas:', e)
      setErro(e.message)
    } finally {
      setCarregando(false)
    }
  }, [mesclar])

  /** Tarefas por id, de qualquer lista e em qualquer status. */
  const carregarPorIds = useCallback(async (ids) => {
    if (!supabase || !ids?.length) return
    try {
      for (let i = 0; i < ids.length; i += 150) {
        const { data, error } = await supabase.from('tarefas_itens').select('*').in('id', ids.slice(i, i + 150))
        if (error) throw error
        if (data?.length) mesclar(data)
      }
    } catch (e) {
      console.error('Erro ao carregar tarefas por id:', e)
      setErro(e.message)
    }
  }, [mesclar])

  const carregarMinhas = useCallback(async ({ force = false } = {}) => {
    if (!supabase || !user?.id || (minhasCarregadas.current && !force)) return
    setCarregando(true)
    try {
      const rows = await selectPaginado(
        supabase.from('tarefas_itens').select('*').contains('responsaveis', [user.id]).eq('arquivada', false).order('data_vencimento', { ascending: true, nullsFirst: false }),
      )
      minhasCarregadas.current = true
      mesclar(rows)
    } catch (e) {
      console.error('Erro ao carregar minhas tarefas:', e)
      setErro(e.message)
    } finally {
      setCarregando(false)
    }
  }, [user?.id, mesclar])

  /** VertaTask, "Todas as tarefas": tudo que está aberto (as concluídas vêm à parte, carregarConcluidas). */
  const abertasCarregadas = useRef(false)
  const carregarAbertas = useCallback(async ({ force = false } = {}) => {
    if (!supabase || (abertasCarregadas.current && !force)) return
    setCarregando(true)
    try {
      const rows = await selectParalelo((comContagem) => supabase.from('tarefas_itens')
        .select('*', comContagem ? { count: 'exact' } : undefined).neq('status_tipo', 'closed').eq('arquivada', false)
        .order('data_vencimento', { ascending: true, nullsFirst: false }).order('id'))
      abertasCarregadas.current = true
      mesclar(rows)
    } catch (e) {
      console.error('Erro ao carregar tarefas abertas:', e)
      setErro(e.message)
    } finally {
      setCarregando(false)
    }
  }, [mesclar])

  /** VertaTask, "Todas as tarefas": concluídas com conclusão em [de, ate) (ms; ±Infinity = sem limite). */
  const concluidasCarregadas = useRef(new Set())
  const carregarConcluidas = useCallback(async ([de, ate], { force = false } = {}) => {
    const chave = `${de}|${ate}`
    const lida = concluidasCarregadas.current.has(chave) || concluidasCarregadas.current.has(TODAS_CONCLUIDAS)
    if (!supabase || de >= ate || (lida && !force)) return {}
    try {
      const rows = await selectParalelo((comContagem) => {
        let q = supabase.from('tarefas_itens')
          .select('*', comContagem ? { count: 'exact' } : undefined).eq('status_tipo', 'closed').eq('arquivada', false)
        if (Number.isFinite(de)) q = q.gte('data_conclusao', new Date(de).toISOString())
        if (Number.isFinite(ate)) q = q.lt('data_conclusao', new Date(ate).toISOString())
        // só por id (índice): por data, cada página ordenaria ~14 mil linhas em disco
        return q.order('id')
      })
      concluidasCarregadas.current.add(chave)
      startTransition(() => mesclar(rows)) // milhares de linhas: a barra segue respondendo enquanto entram
      return {}
    } catch (e) {
      console.error('Erro ao carregar tarefas concluídas:', e)
      return { error: e.message || String(e) }
    }
  }, [mesclar])

  /** Uma tarefa por id (deep-link) + suas subtarefas + o pai, se houver. */
  const carregarTarefa = useCallback(async (id) => {
    if (!supabase || !id) return null
    const { data, error } = await supabase.from('tarefas_itens').select('*').eq('id', id).maybeSingle()
    if (error || !data) return null
    if (data.arquivada) fixadas.current.add(data.id)
    const extras = [data]
    const { data: subs } = await supabase.from('tarefas_itens').select('*').eq('parent_id', id).eq('arquivada', false)
    if (subs) extras.push(...subs)
    // Subtarefa: a cadeia de pais até a raiz e as irmãs, para o painel mostrar onde ela fica.
    if (data.parent_id) {
      const { data: irmas } = await supabase.from('tarefas_itens').select('*').eq('parent_id', data.parent_id).eq('arquivada', false)
      if (irmas) extras.push(...irmas.filter((s) => s.id !== id))
      const vistos = new Set([id])
      let paiId = data.parent_id
      while (paiId && !vistos.has(paiId) && vistos.size < 8) {
        vistos.add(paiId)
        const { data: pai } = await supabase.from('tarefas_itens').select('*').eq('id', paiId).maybeSingle()
        if (!pai) break
        extras.push(pai)
        paiId = pai.parent_id
      }
    }
    mesclar(extras)
    return data
  }, [mesclar])

  // Mão de volta para o ClickUp: a escrita entrou na fila (trigger); um pouco
  // depois pedimos ao servidor para esvaziá-la. Falha aqui não atrapalha a UI:
  // o cron diário também empurra a fila.
  const pushTimer = useRef(null)
  const pushFalhas = useRef(0)
  const agendarPush = useCallback((atraso = 1500) => {
    clearTimeout(pushTimer.current)
    pushTimer.current = setTimeout(async () => {
      try {
        const r = await apiFetch('/api/tarefas-push', { body: {} })
        pushFalhas.current = 0
        // ficou fila (uma invocação não deu conta): chama de novo até esvaziar, em vez de
        // esperar a próxima escrita, o botão "ClickUp há X min" ou o cron
        // item devolvido (comentário de tarefa cuja criação espera a próxima tentativa) não
        // sai na próxima chamada: 60 s, senão eram 60 invocações por minuto por aba
        if (r?.restantes > 0) agendarPush(r?.devolvidas > 0 ? 60_000 : 1000)
        // item que falhou espera alguns minutos no servidor antes da nova tentativa
        else if (r?.aguardando > 0) agendarPush(60_000)
      } catch {
        // falha (504, rede): tenta de novo com espera crescente em vez de largar a fila
        // parada até a próxima escrita; depois de 5 seguidas, o cron e o botão assumem
        pushFalhas.current += 1
        if (pushFalhas.current <= 5) agendarPush(15_000 * pushFalhas.current)
      }
    }, atraso)
  }, [])
  useEffect(() => () => clearTimeout(pushTimer.current), [])
  // tarefas recorrentes "no cronograma" (migration 152): o cron diário cuida delas, mas ao abrir o
  // VertaTask (no máximo a cada 30 min por aba) a que venceu ontem às 23h já recorre
  useEffect(() => {
    if (!supabase) return
    const k = 'tarefas.recorrenciaAgendada'
    const ultima = Number(sessionStorage.getItem(k)) || 0
    if (Date.now() - ultima < 30 * 60_000) return
    sessionStorage.setItem(k, String(Date.now()))
    supabase.rpc('tarefas_recorrencia_agendada').then(({ data, error }) => {
      if (error) console.warn('[VertaTask] recorrência agendada:', error.message)
      else if (data > 0) agendarPush()
    })
  }, [agendarPush])

  const criarTarefa = useCallback(async (payload) => {
    const lista = listasMap.get(payload.lista_id)
    const statuses = lista ? statusDaLista(lista) : STATUSES_PADRAO
    const st = payload.status ? statuses.find((s) => s.key === payload.status) : statusInicial(statuses)
    const row = {
      lista_id: payload.lista_id,
      parent_id: payload.parent_id || null,
      titulo: String(payload.titulo || '').trim() || 'Nova tarefa',
      descricao: payload.descricao || null,
      status: st?.key || 'a fazer',
      status_tipo: st?.tipo || 'open',
      // tarefa que já nasce concluída (o trigger da migration 136 garante o mesmo no banco)
      data_conclusao: st?.tipo === 'closed' ? new Date().toISOString() : null,
      prioridade: payload.prioridade || null,
      responsaveis: payload.responsaveis || [],
      data_inicio: payload.data_inicio || null,
      data_vencimento: payload.data_vencimento || null,
      estimativa_min: payload.estimativa_min || null,
      tipo_tarefa: payload.tipo_tarefa || null,
      dificuldade: payload.dificuldade || null,
      departamento: payload.departamento || [],
      tags: payload.tags || [],
      checklists: payload.checklists || [],
      // tarefa recorrente (migration 152): a regra; quem recorre é o banco ao concluir
      recorrencia: payload.recorrencia || null,
      posicao: payload.posicao ?? Date.now(),
      criado_por: user?.id || null,
      criador_nome: user?.name || null,
    }
    // início depois do vencimento trava no ClickUp; aqui o vencimento manda e o início acompanha
    Object.assign(row, datasCoerentes({}, row))
    const { data, error } = await supabase.from('tarefas_itens').insert(row).select().single()
    if (!error) agendarPush()
    if (error) return { error: error.message }
    mesclar([data])
    return { data }
  }, [listasMap, user, mesclar, agendarPush])

  const atualizarTarefa = useCallback(async (id, patchPedido) => {
    const anterior = itens[id]
    // mexer numa data pode deixar o início depois do vencimento (o ClickUp recusa): a outra acompanha
    const patch = anterior ? datasCoerentes(anterior, patchPedido) : patchPedido
    const ajustou = patch !== patchPedido
    // otimista
    setItens((prev) => prev[id] ? { ...prev, [id]: { ...prev[id], ...patch, updated_at: new Date().toISOString() } } : prev)
    const { data, error } = await supabase.from('tarefas_itens').update(patch).eq('id', id).select().single()
    if (!error) agendarPush()
    if (error) {
      if (anterior) setItens((prev) => ({ ...prev, [id]: anterior }))
      return { error: error.message }
    }
    mesclar([data])
    return { data, ajustou }
  }, [itens, mesclar, agendarPush])

  /** Troca o status calculando status_tipo e data_conclusao. */
  const mudarStatus = useCallback((item, statusObj) => {
    const fechando = statusObj.tipo === 'closed'
    return atualizarTarefa(item.id, {
      status: statusObj.key,
      status_tipo: statusObj.tipo || 'custom',
      data_conclusao: fechando ? new Date().toISOString() : null,
    })
  }, [atualizarTarefa])

  /** Tira da tela as tarefas e todas as subtarefas, sem gravar nada; devolve as linhas para `reexibirLocal`. */
  const ocultarLocal = useCallback((ids) => {
    const fora = new Set(ids)
    for (let mudou = true; mudou;) {
      mudou = false
      for (const it of Object.values(itens)) if (it.parent_id && fora.has(it.parent_id) && !fora.has(it.id)) { fora.add(it.id); mudou = true }
    }
    const linhas = [...fora].map((id) => itens[id]).filter(Boolean)
    for (const id of fora) ocultas.current.add(id)
    setItens((prev) => {
      const next = { ...prev }
      for (const id of fora) delete next[id]
      return next
    })
    return { ids: [...fora], linhas }
  }, [itens])
  /** Desfazer: as tarefas ocultadas voltam como estavam. */
  const reexibirLocal = useCallback(({ ids, linhas }) => {
    for (const id of ids) ocultas.current.delete(id)
    mesclar(linhas)
  }, [mesclar])
  /** Prazo acabou e a gravação terminou: a trava das ocultadas sai (excluída/arquivada não volta pelos filtros de carga). */
  const soltarOcultas = useCallback(({ ids }) => { for (const id of ids) ocultas.current.delete(id) }, [])

  const excluirTarefa = useCallback(async (id) => {
    const { error } = await supabase.from('tarefas_itens').delete().eq('id', id)
    if (!error) agendarPush()
    if (error) return { error: error.message }
    setItens((prev) => {
      const next = { ...prev }
      delete next[id]
      for (const k of Object.keys(next)) if (next[k].parent_id === id) delete next[k]
      return next
    })
    return {}
  }, [agendarPush])

  // Arquivar tira a tarefa e as subtarefas (todos os níveis) de todas as telas sem apagar;
  // cada linha segue para o ClickUp como `archived` pela outbox.
  const arquivarTarefa = useCallback(async (id) => {
    const ids = [id]
    for (let frente = [id]; frente.length;) {
      const { data, error } = await supabase.from('tarefas_itens').select('id').in('parent_id', frente).eq('arquivada', false)
      if (error) return { error: error.message }
      frente = (data || []).map((r) => r.id).filter((x) => !ids.includes(x))
      ids.push(...frente)
    }
    const { error } = await supabase.from('tarefas_itens').update({ arquivada: true }).in('id', ids)
    if (!error) agendarPush()
    if (error) return { error: error.message }
    for (const x of ids) fixadas.current.delete(x)
    setItens((prev) => {
      const next = { ...prev }
      for (const x of ids) delete next[x]
      return next
    })
    return { n: ids.length }
  }, [agendarPush])

  // Desarquivar: a tarefa e as subtarefas que estavam arquivadas (todos os níveis) voltam às
  // listas; cada linha segue para o ClickUp como `archived: false` pela outbox.
  const desarquivarTarefa = useCallback(async (id) => {
    const ids = [id]
    for (let frente = [id]; frente.length;) {
      const { data, error } = await supabase.from('tarefas_itens').select('id').in('parent_id', frente).eq('arquivada', true)
      if (error) return { error: error.message }
      frente = (data || []).map((r) => r.id).filter((x) => !ids.includes(x))
      ids.push(...frente)
    }
    const { data, error } = await supabase.from('tarefas_itens').update({ arquivada: false }).in('id', ids).select('*')
    if (error) return { error: error.message }
    agendarPush()
    mesclar(data || [])
    return { n: ids.length }
  }, [agendarPush, mesclar])

  /** Arquivadas das listas (pasta/lista aberta) ou da pessoa ("Minhas"), para o "Arquivadas" da barra. */
  const carregarArquivadas = useCallback(async ({ listaIds = null, responsavel = null } = {}) => {
    if (!supabase || (!listaIds?.length && !responsavel)) return { n: 0 }
    try {
      let q = supabase.from('tarefas_itens').select('*').eq('arquivada', true)
      q = listaIds?.length ? q.in('lista_id', listaIds) : q.contains('responsaveis', [responsavel])
      const rows = await selectPaginado(q.order('updated_at', { ascending: false }).order('id'))
      for (const r of rows) fixadas.current.add(r.id)
      mesclar(rows)
      return { n: rows.length }
    } catch (e) {
      return { error: e.message || String(e) }
    }
  }, [mesclar])

  // Mover de lista (tarefa criada no lugar errado) e trocar o pai de uma subtarefa (arrastar na
  // Lista). A tarefa e todas as subtarefas vão para a lista nova, cada uma com um status que exista
  // lá (statusAoMover); com `parentId`, a tarefa passa a ser subtarefa dele (e vai para a lista dele).
  // No ClickUp o push move a tarefa de topo (as subtarefas vão junto) ou troca o pai, e acerta o status.
  const moverTarefa = useCallback(async (id, listaId, { parentId } = {}) => {
    const lista = listasMap.get(listaId)
    if (!lista) return { error: 'lista não encontrada' }
    const ids = [id]
    for (let frente = [id]; frente.length;) {
      const { data, error } = await supabase.from('tarefas_itens').select('id').in('parent_id', frente)
      if (error) return { error: error.message }
      frente = (data || []).map((r) => r.id).filter((x) => !ids.includes(x))
      ids.push(...frente)
    }
    // uma subtarefa dela (em qualquer nível) não pode virar a mãe dela
    if (parentId && ids.includes(parentId)) return { error: tr('tarefas.area.maeDescendente') }
    const { data: linhas, error: errLer } = await supabase.from('tarefas_itens').select('id, lista_id, parent_id, posicao, status, status_tipo, data_conclusao, clickup_task_id').in('id', ids)
    if (errLer) return { error: errLer.message }
    // lista pessoal não vai para o ClickUp: tarefa que já existe lá ficaria nas duas listas
    // (a sincronização a traria de volta para a lista do cliente)
    if (lista.dono_id && (linhas || []).some((r) => r.clickup_task_id)) return { error: tr('horas.pessoal.naoMoverClickup') }
    // Subtarefa trocando de mãe para outra lista: no ClickUp só a tarefa raiz muda de lista com
    // mapeamento de status; a subtarefa vai junto com a mãe nova mantendo o status, e se ele não
    // existe na lista nova ela fica sem status válido lá (nenhum é aceito depois; conferido em
    // 24/11/2026). Por isso só vai quando todas mantêm o status; senão nada é gravado.
    if (parentId !== undefined && (linhas || []).some((r) => r.lista_id !== listaId)) {
      const keys = new Set(statusDaLista(lista).map((x) => x.key))
      const faltam = [...new Set((linhas || []).filter((r) => r.lista_id !== listaId && !keys.has(r.status)).map((r) => r.status))]
      if (faltam.length) return { error: 'status_incompativel', statusFaltando: faltam, lista }
    }
    // pai primeiro: a outbox enfileira nessa ordem e o push move o pai antes de mexer nas filhas
    const ordem = new Map(ids.map((x, i) => [x, i]))
    const gravadas = []
    const antes = [] // para desfazer: o que cada linha era, na mesma ordem (pai primeiro)
    for (const row of [...(linhas || [])].sort((a, b) => ordem.get(a.id) - ordem.get(b.id))) {
      const patch = {}
      const desfazer = {}
      if (row.lista_id !== listaId) {
        patch.lista_id = listaId
        Object.assign(desfazer, { lista_id: row.lista_id, status: row.status, status_tipo: row.status_tipo, data_conclusao: row.data_conclusao })
        const st = statusAoMover(row, lista)
        if (st.key !== row.status) {
          patch.status = st.key
          patch.status_tipo = st.tipo || 'custom'
          if ((st.tipo === 'closed') !== (row.status_tipo === 'closed')) patch.data_conclusao = st.tipo === 'closed' ? new Date().toISOString() : null
        }
      }
      if (row.id === id && parentId !== undefined && parentId !== row.parent_id) {
        // entra no fim das novas irmãs: a posição antiga só valia entre as da outra mãe
        Object.assign(patch, { parent_id: parentId, posicao: Date.now() })
        Object.assign(desfazer, { parent_id: row.parent_id, posicao: row.posicao })
      }
      if (!Object.keys(patch).length) continue
      const { data, error } = await supabase.from('tarefas_itens').update(patch).eq('id', row.id).select().single()
      if (error) { if (gravadas.length) { mesclar(gravadas); agendarPush() } return { error: error.message } }
      gravadas.push(data)
      antes.push({ id: row.id, patch: desfazer })
    }
    mesclar(gravadas)
    if (gravadas.length) agendarPush()
    return { n: gravadas.length, lista, antes }
  }, [listasMap, mesclar, agendarPush])

  // ── Pastas e listas ────────────────────────────────────────────────────────
  const criarPasta = useCallback(async ({ nome, project_id = null }) => {
    const { data, error } = await supabase.from('tarefas_pastas').insert({ nome: nome.trim(), project_id, posicao: Date.now() }).select().single()
    if (error) return { error: error.message }
    setPastas((prev) => [...prev, data])
    // toda pasta nasce com uma lista "Geral", como no ClickUp
    const { data: lista } = await supabase.from('tarefas_listas').insert({ pasta_id: data.id, nome: 'Geral', statuses: STATUSES_PADRAO, posicao: 0 }).select().single()
    if (lista) setListas((prev) => [...prev, lista])
    agendarPush() // pasta e lista vão ao ClickUp pela fila (migration 185)
    return { data, lista }
  }, [agendarPush])

  const atualizarPasta = useCallback(async (id, patch) => {
    const { data, error } = await supabase.from('tarefas_pastas').update(patch).eq('id', id).select().single()
    if (error) return { error: error.message }
    setPastas((prev) => prev.map((p) => (p.id === id ? data : p)).filter((p) => !p.arquivada))
    agendarPush()
    return { data }
  }, [agendarPush])

  const criarLista = useCallback(async ({ pastaId, nome }) => {
    const irmas = listas.filter((l) => l.pasta_id === pastaId)
    const posicao = irmas.reduce((m, l) => Math.max(m, Number(l.posicao) || 0), 0) + 1
    const { data, error } = await supabase.from('tarefas_listas').insert({ pasta_id: pastaId, nome: nome.trim(), statuses: STATUSES_PADRAO, posicao }).select().single()
    if (error) return { error: error.message }
    setListas((prev) => [...prev, data])
    agendarPush()
    return { data }
  }, [listas, agendarPush])

  // Lista pessoal (migration 145): uma por pessoa, sem pasta e sem ClickUp; a RLS só devolve a do
  // próprio usuário. Nasce no primeiro clique em "Lista pessoal".
  const listaPessoal = useMemo(() => (user?.id ? listas.find((l) => l.dono_id === user.id) || null : null), [listas, user?.id])
  const garantirListaPessoal = useCallback(async () => {
    if (!supabase || !user?.id) return { error: 'sem usuário' }
    const ler = () => supabase.from('tarefas_listas').select('*').eq('dono_id', user.id).maybeSingle()
    let { data, error } = await ler()
    if (error) return { error: error.message }
    if (!data) {
      const r = await supabase.from('tarefas_listas').insert({ nome: 'Lista pessoal', dono_id: user.id, pasta_id: null, statuses: STATUSES_PADRAO, posicao: 0 }).select().single()
      if (r.error && r.error.code === '23505') ({ data, error } = await ler()) // outra aba criou junto
      else ({ data, error } = r)
      if (error) return { error: error.message }
    }
    if (data.arquivada) {
      const r = await supabase.from('tarefas_listas').update({ arquivada: false }).eq('id', data.id).select().single()
      if (r.error) return { error: r.error.message }
      data = r.data
    }
    setListas((prev) => (prev.some((l) => l.id === data.id) ? prev : [...prev, data]))
    return { data }
  }, [user?.id])

  const atualizarLista = useCallback(async (id, patch) => {
    const { data, error } = await supabase.from('tarefas_listas').update(patch).eq('id', id).select().single()
    if (error) return { error: error.message }
    setListas((prev) => prev.map((l) => (l.id === id ? data : l)).filter((l) => !l.arquivada))
    agendarPush()
    return { data }
  }, [agendarPush])

  // Status da lista editados no VertaTask (statuses_local: a sincronização não os regrava). As
  // tarefas num status removido vão para o escolhido em `trocas` ({ chave removida: chave nova }),
  // pelo caminho de sempre (outbox), então o ClickUp acompanha quando o status existe lá.
  const salvarStatuses = useCallback(async (listaId, statuses, trocas = {}) => {
    const porChave = new Map(statuses.map((s) => [s.key, s]))
    for (const [de, para] of Object.entries(trocas)) {
      const st = porChave.get(para)
      if (!st) return { error: `status "${para}" não existe` }
      const { error } = await supabase.from('tarefas_itens')
        .update({ status: st.key, status_tipo: st.tipo }) // data_conclusao: o gatilho da migration 136 acerta
        .eq('lista_id', listaId).eq('status', de)
      if (error) return { error: error.message }
    }
    return atualizarLista(listaId, { statuses, statuses_local: true }) // as tarefas trocadas chegam pelo realtime
  }, [atualizarLista])

  // ── Comentários ────────────────────────────────────────────────────────────
  const carregarComentarios = useCallback(async (tarefaId) => {
    if (!supabase || !tarefaId) return []
    const { data, error } = await supabase.from('tarefas_comentarios').select('*').eq('tarefa_id', tarefaId).order('created_at')
    if (error) { console.error(error); return [] }
    setComentarios((prev) => ({ ...prev, [tarefaId]: data || [] }))
    return data || []
  }, [])

  // `mencionados` = ids de quem foi marcado com @ (dispara a notificação 'tarefa_mencao').
  const criarComentario = useCallback(async (tarefaId, texto, mencionados = []) => {
    const { data, error } = await supabase.from('tarefas_comentarios').insert({
      tarefa_id: tarefaId, texto: texto.trim(), autor_id: user?.id || null, autor_nome: user?.name || null,
      mencionados: (mencionados || []).filter((id) => id && id !== user?.id),
    }).select().single()
    if (!error) agendarPush()
    if (error) return { error: error.message }
    setComentarios((prev) => {
      const atual = prev[tarefaId] || []
      if (atual.some((c) => c.id === data.id)) return prev
      return { ...prev, [tarefaId]: [...atual, data] }
    })
    return { data }
  }, [user, agendarPush])

  const excluirComentario = useCallback(async (tarefaId, id) => {
    const { error } = await supabase.from('tarefas_comentarios').delete().eq('id', id)
    if (error) return { error: error.message }
    setComentarios((prev) => ({ ...prev, [tarefaId]: (prev[tarefaId] || []).filter((c) => c.id !== id) }))
    return {}
  }, [])

  // ── Realtime ───────────────────────────────────────────────────────────────
  const usuarioId = useRef(user?.id)
  useEffect(() => { usuarioId.current = user?.id }, [user?.id])

  useEffect(() => {
    // Eventos de tarefa em lote: a sincronização e o push gravam dezenas de linhas de uma vez,
    // e cada setItens recalculava filtros, grupos e a lista inteira. Junta o que chega em
    // 150 ms e aplica num único setItens (copiando o mapa só se algo mudou).
    const fila = []
    let timer = null
    const aplicarLote = () => {
      timer = null
      const lote = fila.splice(0)
      setItens((prev) => {
        let n = prev
        const editavel = () => { if (n === prev) n = { ...prev } }
        for (const { eventType, row, old, recuperada } of lote) {
          if (eventType === 'DELETE') { if (n[old.id]) { editavel(); delete n[old.id] } continue }
          if (ocultas.current.has(row.id)) continue // excluída/arquivada esperando o prazo do Desfazer
          if (fixadas.current.has(row.id)) { editavel(); n[row.id] = row; continue }
          if (row.arquivada) { if (n[row.id]) { editavel(); delete n[row.id] } continue }
          // linha da recuperação pode ser mais velha que um evento que chegou enquanto ela era lida
          const atual = n[row.id]
          if (recuperada && atual && new Date(atual.updated_at) >= new Date(row.updated_at)) continue
          const entra = tarefaEntraNaCarga(row, {
            itens: n,
            listas: carregadas.current,
            abertas: abertasCarregadas.current,
            concluidas: concluidasCarregadas.current.has(TODAS_CONCLUIDAS),
            minhasDe: minhasCarregadas.current ? usuarioId.current : null,
          })
          if (!entra) continue
          editavel()
          n[row.id] = row
        }
        return n
      })
    }
    const enfileirar = (evento) => {
      fila.push(evento)
      if (!timer) timer = setTimeout(aplicarLote, 150)
    }

    // O realtime não reenvia o que passou enquanto a conexão estava fora (aba em segundo plano,
    // computador suspenso, rede). Ao reconectar ou voltar para a aba, busca as tarefas gravadas
    // desde a última conferência e as passa pelo mesmo caminho dos eventos. Toda escrita, da
    // pessoa ou da sincronização, atualiza `updated_at`; tarefa removida no ClickUp vem como arquivada.
    let conferidoEm = Date.now()
    let conferindo = false
    let encerrado = false
    const recuperar = async () => {
      if (conferindo || encerrado) return
      conferindo = true
      const inicio = Date.now()
      const intervalo = inicio - conferidoEm
      try {
        const rows = await selectPaginado(
          supabase.from('tarefas_itens').select('*').gte('updated_at', new Date(conferidoEm - RECUPERA_FOLGA_MS).toISOString()).order('updated_at').order('id'),
        )
        if (encerrado) return
        conferidoEm = inicio
        for (const row of rows) enfileirar({ eventType: 'UPDATE', row, recuperada: true })
        if (intervalo >= RECUPERA_ESTRUTURA_MS) carregarEstrutura({ silencioso: true })
      } catch (e) {
        console.warn('Tarefas: não foi possível recuperar as mudanças; tenta na próxima conferência.', e)
      } finally {
        conferindo = false
      }
    }
    const aoVoltar = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - conferidoEm >= RECUPERA_INTERVALO_MS) recuperar()
    }
    document.addEventListener('visibilitychange', aoVoltar)
    window.addEventListener('focus', aoVoltar)
    window.addEventListener('online', aoVoltar)

    const ch = supabase
      .channel('tarefas-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tarefas_itens' }, ({ eventType, new: row, old }) => {
        enfileirar({ eventType, row, old })
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tarefas_comentarios' }, ({ new: row }) => {
        setComentarios((prev) => {
          const atual = prev[row.tarefa_id]
          if (!atual || atual.some((c) => c.id === row.id)) return prev
          return { ...prev, [row.tarefa_id]: [...atual, row] }
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tarefas_listas' }, ({ eventType, new: row, old }) => {
        setListas((prev) => {
          if (eventType === 'DELETE' || row?.arquivada) return prev.filter((l) => l.id !== (old?.id || row?.id))
          const i = prev.findIndex((l) => l.id === row.id)
          if (i < 0) return [...prev, row]
          const n = [...prev]; n[i] = row; return n
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tarefas_pastas' }, ({ eventType, new: row, old }) => {
        setPastas((prev) => {
          if (eventType === 'DELETE' || row?.arquivada) return prev.filter((p) => p.id !== (old?.id || row?.id))
          const i = prev.findIndex((p) => p.id === row.id)
          if (i < 0) return [...prev, row]
          const n = [...prev]; n[i] = row; return n
        })
      })
      // chamado a cada (re)conexão: a 1ª cobre o que mudou entre a carga da tela e o canal abrir
      .subscribe((status) => { if (status === 'SUBSCRIBED') recuperar() })
    return () => {
      encerrado = true
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', aoVoltar)
      window.removeEventListener('focus', aoVoltar)
      window.removeEventListener('online', aoVoltar)
      supabase.removeChannel(ch)
    }
  }, [carregarEstrutura])

  return {
    pastas, listas, pastasMap, listasMap, loadingEstrutura, carregando, erro,
    itens, comentarios,
    carregarEstrutura, carregarListas, carregarMinhas, carregarAbertas, carregarConcluidas, carregarPorIds, carregarTarefa,
    criarTarefa, atualizarTarefa, mudarStatus, excluirTarefa, arquivarTarefa, desarquivarTarefa, carregarArquivadas, moverTarefa,
    ocultarLocal, reexibirLocal, soltarOcultas,
    criarPasta, atualizarPasta, criarLista, atualizarLista, salvarStatuses, listaPessoal, garantirListaPessoal,
    carregarComentarios, criarComentario, excluirComentario,
    // relações (tarefas_relacoes) são gravadas fora do hook: quem grava pede o envio ao ClickUp
    agendarPush,
  }
}
