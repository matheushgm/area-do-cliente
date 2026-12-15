// Dados do VertaTask: Intake, visualizações (views) e templates,
// direto no Supabase (RLS: todo o time). As tarefas em si continuam em useTarefas.
import { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { colunasEscopo, padraoPessoal } from '../lib/viewsTarefas'

const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR')

export function useVertaTask(user) {
  const [intake, setIntake] = useState([])
  const [views, setViews] = useState([])
  const [modelos, setModelos] = useState([])
  const [loading, setLoading] = useState(true)

  const carregar = useCallback(async () => {
    if (!supabase) { setLoading(false); return }
    try {
      const [i, vw, md] = await Promise.all([
        supabase.from('tarefas_intake').select('*').order('created_at', { ascending: false }).limit(300),
        supabase.from('tarefas_views').select('*').order('posicao').order('created_at'),
        supabase.from('tarefas_modelos').select('*').order('nome'),
      ])
      if (i.error) throw i.error
      setIntake(i.data || [])
      setViews(vw.data || [])
      setModelos(md.data || [])
    } catch (e) {
      console.error('Erro ao carregar VertaTask:', e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { carregar() }, [carregar])

  // ── Intake ─────────────────────────────────────────────────────────────────
  const criarIntake = useCallback(async ({ titulo, descricao, origem, project_id, prioridade }) => {
    const { data, error } = await supabase.from('tarefas_intake').insert({
      titulo: titulo.trim(), descricao: descricao?.trim() || null, origem: origem || 'Manual',
      project_id: project_id || null, prioridade: prioridade || null, criado_por: user?.id || null,
    }).select().single()
    if (error) return { error: error.message }
    setIntake((prev) => (prev.some((i) => i.id === data.id) ? prev : [data, ...prev]))
    return { data }
  }, [user?.id])

  const decidirIntake = useCallback(async (id, { status, tarefa_id = null, motivo_recusa = null, ...extra }) => {
    const patch = { status, tarefa_id, motivo_recusa, ...extra, decidido_por: user?.id || null, decidido_em: new Date().toISOString() }
    const { data, error } = await supabase.from('tarefas_intake').update(patch).eq('id', id).select().single()
    if (error) return { error: error.message }
    setIntake((prev) => prev.map((i) => (i.id === id ? data : i)))
    return { data }
  }, [user?.id])

  const reabrirIntake = useCallback(async (id) => {
    const { data, error } = await supabase.from('tarefas_intake').update({ status: 'pendente', tarefa_id: null, motivo_recusa: null, adiado_ate: null, duplicada_de: null, decidido_por: null, decidido_em: null }).eq('id', id).select().single()
    if (error) return { error: error.message }
    setIntake((prev) => prev.map((i) => (i.id === id ? data : i)))
    return { data }
  }, [])

  // ── Visualizações (abas da pasta / Minhas / Todas, migration 112) ──────────
  // escopo = { escopo: 'pasta'|'minhas'|'todas', pastaId? } (src/lib/viewsTarefas.js)
  const criarView = useCallback(async ({ nome, config, acesso = 'publica', escopo }) => {
    const { data, error } = await supabase.from('tarefas_views').insert({
      nome: nome.trim(), config, acesso, dono_id: user?.id, posicao: Date.now(), ...colunasEscopo(escopo),
    }).select().single()
    if (error) return { error: error.message }
    setViews((prev) => (prev.some((v) => v.id === data.id) ? prev : [...prev, data]))
    return { data }
  }, [user?.id])
  const atualizarView = useCallback(async (id, patch) => {
    const { data, error } = await supabase.from('tarefas_views').update(patch).eq('id', id).select().single()
    if (error) return { error: error.message }
    setViews((prev) => prev.map((v) => (v.id === id ? data : v)))
    return { data }
  }, [])
  /**
   * Grava uma das padrão do escopo: atualiza a linha se já existe, senão cria. Em "Minhas
   * tarefas" a linha é da pessoa (privada); nos outros escopos é do time (pública).
   */
  const salvarViewPadrao = useCallback(async ({ escopo, tipo, nome, patch }) => {
    const cols = colunasEscopo(escopo)
    const pessoal = padraoPessoal(escopo)
    const existente = (atual) => atual.find((v) => v.padrao_tipo === tipo && v.escopo === cols.escopo && (v.pasta_id || null) === cols.pasta_id && (!pessoal || v.dono_id === user?.id))
    let row = existente(views)
    if (!row) {
      const { data, error } = await supabase.from('tarefas_views')
        .insert({ nome, config: {}, acesso: pessoal ? 'privada' : 'publica', dono_id: user?.id, padrao_tipo: tipo, ...cols, ...patch }).select().single()
      if (!error) { setViews((prev) => (prev.some((v) => v.id === data.id) ? prev : [...prev, data])); return { data } }
      if (error.code !== '23505') return { error: error.message }
      // a linha já existe (outra pessoa, ou outra aba sua, criou ao mesmo tempo): relê e atualiza
      let q = supabase.from('tarefas_views').select('*').eq('escopo', cols.escopo).eq('padrao_tipo', tipo)
      q = cols.pasta_id ? q.eq('pasta_id', cols.pasta_id) : q.is('pasta_id', null)
      if (pessoal) q = q.eq('dono_id', user?.id)
      const { data: lida } = await q.maybeSingle()
      row = lida
      if (!row) return { error: error.message }
    }
    return atualizarView(row.id, patch)
  }, [views, user?.id, atualizarView])
  const excluirView = useCallback(async (id) => {
    const { error } = await supabase.from('tarefas_views').delete().eq('id', id)
    if (error) return { error: error.message }
    setViews((prev) => prev.filter((v) => v.id !== id))
    return {}
  }, [])

  // ── Templates (tarefas_modelos) ────────────────────────────────────────────
  // itens = árvore do template (ver src/lib/templates.js); payload é legado.
  const criarModelo = useCallback(async ({ nome, descricao = null, itens = [] }) => {
    const { data, error } = await supabase.from('tarefas_modelos').insert({ nome: nome.trim(), descricao, itens, dono_id: user?.id }).select().single()
    if (error) return { error: error.message }
    setModelos((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data].sort(porNome)))
    return { data }
  }, [user?.id])
  const atualizarModelo = useCallback(async (id, patch) => {
    const { data, error } = await supabase.from('tarefas_modelos').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).select().single()
    if (error) return { error: error.message }
    setModelos((prev) => prev.map((m) => (m.id === id ? data : m)).sort(porNome))
    return { data }
  }, [])
  const excluirModelo = useCallback(async (id) => {
    const { error } = await supabase.from('tarefas_modelos').delete().eq('id', id)
    if (error) return { error: error.message }
    setModelos((prev) => prev.filter((m) => m.id !== id))
    return {}
  }, [])

  // ── Realtime ───────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!supabase) return undefined
    const aplicar = (setter, ordenar) => ({ eventType, new: row, old }) => {
      setter((prev) => {
        if (eventType === 'DELETE') return prev.filter((x) => x.id !== old.id)
        if (row.arquivado) return prev.filter((x) => x.id !== row.id)
        const i = prev.findIndex((x) => x.id === row.id)
        const next = i < 0 ? [...prev, row] : prev.map((x) => (x.id === row.id ? row : x))
        return ordenar ? next.sort(ordenar) : next
      })
    }
    const ch = supabase
      .channel('vertatask-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tarefas_modelos' }, aplicar(setModelos, porNome))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tarefas_intake' }, ({ eventType, new: row, old }) => {
        setIntake((prev) => {
          if (eventType === 'DELETE') return prev.filter((x) => x.id !== old.id)
          const i = prev.findIndex((x) => x.id === row.id)
          if (i < 0) return [row, ...prev]
          const n = [...prev]; n[i] = row; return n
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tarefas_views' }, ({ eventType, new: row, old }) => {
        setViews((prev) => {
          if (eventType === 'DELETE') return prev.filter((x) => x.id !== old.id)
          const i = prev.findIndex((x) => x.id === row.id)
          if (i < 0) return [...prev, row]
          const n = [...prev]; n[i] = row; return n
        })
      })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [])

  // adiado volta para a fila quando a data passa
  const intakePendentes = useMemo(() => intake.filter((i) => i.status === 'pendente' || (i.status === 'adiado' && i.adiado_ate && new Date(i.adiado_ate) <= new Date())), [intake])
  const intakeAdiados = useMemo(() => intake.filter((i) => i.status === 'adiado' && i.adiado_ate && new Date(i.adiado_ate) > new Date()), [intake])

  return {
    intake, intakePendentes, intakeAdiados, loading,
    views, modelos,
    criarView, atualizarView, salvarViewPadrao, excluirView, criarModelo, atualizarModelo, excluirModelo,
    carregar,
    criarIntake, decidirIntake, reabrirIntake,
  }
}
