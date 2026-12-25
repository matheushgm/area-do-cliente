// Sugestões do playbook de TODOS os clientes numa lista só (página /otimizacoes) ou, com
// `{ projectId }`, de um cliente (aba Sugestões da página dele).
//
// Reaproveita o mesmo motor da página do cliente (`gerarSugestoesProjeto`):
// lê o dash_insights das contas vinculadas a algum projeto (20 dias, como a
// home), agrupa as linhas por projeto e roda as regras. As decisões ficam em
// `projeto_sugestoes` (aceita / recusada / descartada) e são o histórico que a
// automação lê pra executar a otimização no Meta/Google.
import { useState, useEffect, useMemo, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useApp } from '../context/AppContext'
import { gerarSugestoesProjeto, pendente, PRIORIDADE_ORDEM } from '../lib/playbookSugestoes'
import { hojeISO } from '../lib/atividadesCarga'
import { useI18n } from '../i18n'
import { modoDoAgente } from '../lib/otimizacoesAgente'
import { patchEscolha } from '../lib/topoSubstituto'
import { pacesDaRpc } from '../lib/paceVerba'

// Só entra na fila do agente (gestor de tráfego do Escritório) o que ele sabe
// executar: modoDoAgente 'auto' ou 'critica' (src/lib/otimizacoesAgente.js). O resto
// (subir criativo, investigar) vira tarefa no ClickUp pra uma pessoa e fica 'manual'.
// A função reconciliar_fila_otimizacoes (migrations 098 e 137) segue a mesma divisão.

// Linha de `projeto_sugestoes` a partir de uma sugestão: além do payload inteiro,
// copia canal/conta/caminho/ação em colunas próprias pra automação consultar por SQL.
export function linhaDecisao(sug, status, { projectId, user, motivo = null, extra = {} }) {
  return {
    project_id: projectId,
    chave: sug.chave,
    status,
    titulo: sug.titulo,
    payload: sug,
    canal: sug.canal || null,
    conta: sug.conta || null,
    campanha: sug.caminho?.campanha || null,
    conjunto: sug.caminho?.conjunto || null,
    anuncio: sug.caminho?.anuncio || null,
    ad_id: sug.caminho?.adId || null,
    acao: sug.acao || null,
    motivo,
    decidida_em: new Date().toISOString(),
    decidida_por: user?.name || user?.email || null,
    created_by: user?.id || null,
    execucao_status: status !== 'aceita' ? null : modoDoAgente(sug) !== 'manual' ? 'pendente' : 'manual',
    valida_ate: null,
    ...extra,
  }
}

const autor = (user) => user?.name || user?.email || null
// Aba Aprovar: aprovar põe na fila do agente (motivo é opcional); reprovar vira recusa com motivo. Na troca de vídeo de topo, `escolha` = id do Reel marcado.
// Mudança de verba: grava os números que a pessoa viu na tela (`vista`, o cálculo de hoje), não os do dia em que o pedido nasceu.
export const patchAprovar = (user, d, escolha, motivo = null, vista = null) => ({ ...patchEscolha(d, escolha), ...((vista?.remanejar || vista?.condicao) && { payload: vista, titulo: vista.titulo, acao: vista.acao || null }), status: 'aceita', execucao_status: 'pendente', aprovada_por: autor(user), aprovada_em: new Date().toISOString(), ...(motivo && { motivo }) })
export const patchReprovar = (user, motivo) => ({ status: 'recusada', execucao_status: null, motivo, aprovada_por: autor(user), aprovada_em: new Date().toISOString() })
// Tarefa criada para uma decisão que já existia: sai da fila do agente e das falhas.
export const patchTarefa = (d, r) => ({
  clickup_task_id: r?.taskId || null, clickup_task_url: r?.url || null, atividade_id: r?.registro?.id || null,
  // Gravação pedida depois de o agente pausar o vídeo: a pausa continua registrada como executada.
  execucao_status: d.execucao_log?.gravar ? d.execucao_status : 'manual', execucao_log: { ...(d.execucao_log || {}), erro_tarefa: undefined },
})
export const patchDispensarGravacao = (user, d, motivo = null) => ({ execucao_log: { ...d.execucao_log, gravar: { ...d.execucao_log.gravar, dispensado: true, por: autor(user) } }, ...(motivo && { motivo }) })

export async function gravarPatch(id, patch) {
  const { data, error } = await supabase.from('projeto_sugestoes').update(patch).eq('id', id).select().single()
  if (error) throw new Error(error.message)
  return data
}
export async function gravarComentario(user, projectId, chave, texto) {
  const linha = { project_id: projectId, chave, autor_tipo: 'pessoa', autor_id: user?.id || null, autor_nome: autor(user), texto }
  const { data, error } = await supabase.from('projeto_sugestoes_comentarios').insert(linha).select().single()
  if (error) throw new Error(error.message)
  return data
}
// Pedido crítico ou erro que a regra não sugere mais: sai da frente e fica no histórico. Como "adiada"
// com validade de hoje, a sugestão volta sozinha se a regra disparar de novo. O filtro de status
// protege o que alguém aprovou ou resolveu nesse meio-tempo.
export async function gravarArquivadas(user, ids, motivo) {
  const { data, error } = await supabase.from('projeto_sugestoes')
    .update({ status: 'descartada', execucao_status: null, valida_ate: hojeISO(), motivo, decidida_em: new Date().toISOString(), decidida_por: autor(user) })
    .in('id', ids)
    .or('status.eq.critica,execucao_status.in.(erro,bloqueada)')
    .select()
  if (error) throw new Error(error.message)
  return data
}

// Preview sem login (/dev/hub): decisões fictícias, sem ler o banco.
const devFixture = () => (import.meta.env.DEV && typeof window !== 'undefined' ? window.__DEV_HUB?.hub : null)

export function useSugestoesGlobais(dash, { projectId = null } = {}) {
  const { user, projects } = useApp()
  // O texto das sugestões é gerado no idioma da tela: trocar o idioma regera.
  const { t, lang, locale } = useI18n()
  const [decisoes, setDecisoes] = useState([])
  const [loadingDecisoes, setLoadingDecisoes] = useState(true)
  const [erro, setErro] = useState(null)

  // Não liga o loading aqui (o effect inicial já começa com true); o botão
  // "Recarregar" usa `recarregarDecisoes`, que liga antes de chamar.
  const carregarDecisoes = useCallback(async () => {
    const fx = devFixture()
    if (fx) { setDecisoes(fx.sugestoesStatus || []); setLoadingDecisoes(false); return }
    if (!supabase) return
    let q = supabase.from('projeto_sugestoes').select('*').order('decidida_em', { ascending: false }).limit(2000)
    if (projectId) q = q.eq('project_id', projectId)
    const { data, error } = await q
    if (error) setErro(error.message)
    else setDecisoes(data || [])
    setLoadingDecisoes(false)
  }, [projectId])

  useEffect(() => { carregarDecisoes() }, [carregarDecisoes])

  // Comentários por sugestão (migration 137), do time e do agente. Chave = project_id|chave.
  const [comentarios, setComentarios] = useState([])
  const carregarComentarios = useCallback(async () => {
    if (!supabase || devFixture()) return
    let q = supabase.from('projeto_sugestoes_comentarios').select('*').order('created_at', { ascending: true }).limit(5000)
    if (projectId) q = q.eq('project_id', projectId)
    const { data, error } = await q
    if (!error) setComentarios(data || [])
  }, [projectId])
  useEffect(() => {
    carregarComentarios()
    if (!supabase || devFixture()) return
    let timer = null
    const filtro = projectId ? { filter: `project_id=eq.${projectId}` } : {}
    // Tempo real: o agente responde de hora em hora e o time vê sem recarregar.
    const canal = supabase
      .channel(`otimizacoes-comentarios${projectId ? `-${projectId}` : ''}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projeto_sugestoes_comentarios', ...filtro }, (ev) => {
        setComentarios((prev) => {
          if (ev.eventType === 'DELETE') return prev.filter((c) => c.id !== ev.old?.id)
          const sem = prev.filter((c) => c.id !== ev.new.id)
          return [...sem, ev.new].sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
        })
      })
      // Decisões gravadas pelo agente chegam em rajada: relê uma vez, 2 s depois da última.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projeto_sugestoes', ...filtro }, () => {
        clearTimeout(timer)
        timer = setTimeout(() => carregarDecisoes(), 2000)
      })
      .subscribe()
    return () => { clearTimeout(timer); supabase.removeChannel(canal) }
  }, [carregarComentarios, carregarDecisoes, projectId])
  const comentariosPorChave = useMemo(() => {
    const m = new Map()
    for (const c of comentarios) {
      const k = `${c.project_id}|${c.chave}`
      if (!m.has(k)) m.set(k, [])
      m.get(k).push(c)
    }
    return m
  }, [comentarios])
  const comentar = useCallback(async (projectId, chave, texto) => {
    const data = await gravarComentario(user, projectId, chave, texto)
    setComentarios((prev) => (prev.some((c) => c.id === data.id) ? prev : [...prev, data]))
    return data
  }, [user])

  // Folga do orçamento de cada cliente (RPC da migration 191): null até chegar, e aí nenhum aumento de verba é sugerido.
  const [paces, setPaces] = useState(() => (devFixture() ? new Map() : null))
  useEffect(() => {
    if (!supabase || devFixture()) return
    let vivo = true
    supabase.rpc('verba_pace', { p_projetos: projectId ? [projectId] : null }).then(({ data, error }) => {
      if (error) console.warn('Orçamento dos clientes não carregou:', error.message)
      else if (vivo) setPaces(pacesDaRpc(data))
    })
    return () => { vivo = false }
  }, [projectId, dash.lastUpdate])

  const projetoPorId = useMemo(() => new Map((projects || []).map((p) => [p.id, p])), [projects])

  // Linhas do dash por projeto (conta → projectId pelo vínculo do dashboard)
  const porProjeto = useMemo(() => {
    const out = new Map()
    const push = (canal, r) => {
      const conta = r['Nome da conta']
      const pid = dash.accounts?.[conta]?.projectId
      if (!pid) return
      if (!out.has(pid)) out.set(pid, { meta: [], google: [] })
      out.get(pid)[canal].push(r)
    }
    for (const r of dash.raw?.meta || []) push('meta', r)
    for (const r of dash.raw?.google || []) push('google', r)
    return out
  }, [dash.raw, dash.accounts])

  const todas = useMemo(() => {
    const out = []
    for (const [pid, rows] of porProjeto) {
      const sugs = gerarSugestoesProjeto({ meta: rows.meta, google: rows.google, accounts: dash.accounts || {}, metaStatus: dash.metaStatus, pace: paces ? paces.get(pid) ?? null : undefined })
      for (const s of sugs) out.push({ ...s, projectId: pid })
    }
    return out
  }, [porProjeto, dash.accounts, dash.metaStatus, paces, lang]) // eslint-disable-line react-hooks/exhaustive-deps -- lang: o motor lê o idioma na hora, então regera o texto na troca

  // "project_id|chave" → sugestão, de tudo que as regras sugerem hoje, decidido ou não. null enquanto o dash (linhas ou
  // orçamentos) não chegou inteiro: sem isso uma leitura incompleta faria pedido válido parecer vencido.
  const vigentes = useMemo(
    () => (dash.loading || dash.error || !dash.metaStatus || !paces ? null : new Map(todas.map((s) => [`${s.projectId}|${s.chave}`, s]))),
    [todas, dash.loading, dash.error, dash.metaStatus, paces],
  )

  const hoje = hojeISO()
  const statusPorChave = useMemo(() => {
    const m = new Map()
    for (const d of decisoes) m.set(`${d.project_id}|${d.chave}`, d)
    return m
  }, [decisoes])

  const pendentes = useMemo(
    () => todas.filter((s) => pendente(statusPorChave.get(`${s.projectId}|${s.chave}`), hoje)),
    [todas, statusPorChave, hoje],
  )

  // Agrupadas por cliente, cliente com mais urgência primeiro
  const grupos = useMemo(() => {
    const m = new Map()
    for (const s of pendentes) {
      if (!m.has(s.projectId)) m.set(s.projectId, [])
      m.get(s.projectId).push(s)
    }
    const score = (arr) => Math.min(...arr.map((s) => PRIORIDADE_ORDEM[s.prioridade] ?? 9))
    return [...m.entries()]
      .map(([projectId, sugestoes]) => {
        const p = projetoPorId.get(projectId)
        return {
          projectId,
          nome: p?.companyName || p?.company_name || sugestoes[0]?.conta || t('otimizacoes.cliente'),
          responsavel: p?.responsibleName || p?.responsible_name || null,
          sugestoes: sugestoes.slice().sort((a, b) => PRIORIDADE_ORDEM[a.prioridade] - PRIORIDADE_ORDEM[b.prioridade]),
        }
      })
      .sort((a, b) => score(a.sugestoes) - score(b.sugestoes) || b.sugestoes.length - a.sugestoes.length || a.nome.localeCompare(b.nome, locale))
  }, [pendentes, projetoPorId, t, locale])

  const decidir = useCallback(async (sug, status, { motivo = null, extra = {} } = {}) => {
    const row = linhaDecisao(sug, status, { projectId: sug.projectId, user, motivo, extra })
    const { data, error } = await supabase
      .from('projeto_sugestoes')
      .upsert(row, { onConflict: 'project_id,chave' })
      .select()
      .single()
    if (error) throw new Error(error.message)
    setDecisoes((prev) => [data, ...prev.filter((d) => !(d.project_id === data.project_id && d.chave === data.chave))])
    return data
  }, [user])

  // Atualiza campos de uma decisão já gravada (ex.: anexar a tarefa do ClickUp numa nova tentativa)
  const atualizarDecisao = useCallback(async (d, patch) => {
    const data = await gravarPatch(d.id, patch)
    setDecisoes((prev) => prev.map((x) => (x.id === d.id ? data : x)))
    return data
  }, [])

  const aprovarCritica = useCallback((d, escolha, motivo, vista) => atualizarDecisao(d, patchAprovar(user, d, escolha, motivo, vista)), [atualizarDecisao, user])
  const dispensarGravacao = useCallback((d, motivo) => atualizarDecisao(d, patchDispensarGravacao(user, d, motivo)), [atualizarDecisao, user])
  const reprovarCritica = useCallback((d, motivo) => atualizarDecisao(d, patchReprovar(user, motivo)), [atualizarDecisao, user])

  const arquivar = useCallback(async (ids, motivo) => {
    const data = await gravarArquivadas(user, ids, motivo)
    const novas = new Map(data.map((d) => [d.id, d]))
    setDecisoes((prev) => prev.map((x) => novas.get(x.id) || x))
    return data.length
  }, [user])

  const reabrir = useCallback(async (d) => {
    const { error } = await supabase.from('projeto_sugestoes').delete().eq('id', d.id)
    if (error) throw new Error(error.message)
    setDecisoes((prev) => prev.filter((x) => x.id !== d.id))
  }, [])

  const nomeDe = useCallback((d) => projetoPorId.get(d.project_id)?.companyName || projetoPorId.get(d.project_id)?.company_name || d.conta || t('otimizacoes.cliente'), [projetoPorId, t])
  const historico = useMemo(() => decisoes.filter((d) => d.status !== 'critica').map((d) => ({ ...d, nomeCliente: nomeDe(d) })), [decisoes, nomeDe])
  // Esperando aprovação (o agente julgou crítica), mais antigas primeiro
  const criticas = useMemo(() => decisoes.filter((d) => d.status === 'critica')
    .map((d) => ({ ...d, nomeCliente: nomeDe(d) }))
    .sort((a, b) => (a.decidida_em < b.decidida_em ? -1 : 1)), [decisoes, nomeDe])

  const recarregarDecisoes = useCallback(() => { setLoadingDecisoes(true); carregarComentarios(); return carregarDecisoes() }, [carregarDecisoes, carregarComentarios])

  return {
    grupos, pendentes, historico, criticas, decidir, atualizarDecisao, reabrir, recarregarDecisoes,
    aprovarCritica, reprovarCritica, dispensarGravacao, arquivar, vigentes, comentariosPorChave, comentar,
    loading: dash.loading || loadingDecisoes, erro: erro || dash.error,
    clientesComDados: porProjeto.size,
    projetosComDados: porProjeto,   // Map projectId → linhas (quem tem conta vinculada no dash)
  }
}
