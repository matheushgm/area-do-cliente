import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  mesBase, normalizarPlano, planoVazio, planosIguais,
} from '../lib/orcamentoUnidades'

// Orçamento por unidade: leitura e gravação do plano mensal de um projeto
// (`orcamento_unidades`) e do histórico (`orcamento_unidades_historico`).
// Lê direto do Supabase com o token de quem está logado. Quem alterou e o
// histórico são gravados pelo gatilho do banco (migration 164): a tela só faz o
// upsert do plano.
//
// A "fonte" é injetada para o preview sem login (`fonteMemoria`, /dev/orcamento-unidades).

const ESPERA_MS = 1200
const HISTORICO_MAX = 100

const linhaMes = (r) => ({ dados: normalizarPlano(r.dados), nome: r.atualizado_por_nome || '', em: r.updated_at })
const linhaHistorico = (r) => ({
  id: r.id, antes: r.antes, depois: r.depois, nome: r.alterado_por_nome || '', criadoEm: r.created_at, em: r.updated_at,
})

export function fonteSupabase(projectId) {
  return {
    async lerMeses() {
      const { data, error } = await supabase
        .from('orcamento_unidades')
        .select('mes, dados, atualizado_por_nome, updated_at')
        .eq('project_id', projectId)
      if (error) throw error
      return Object.fromEntries((data || []).map((r) => [r.mes, linhaMes(r)]))
    },
    async salvar(mes, dados) {
      const { data, error } = await supabase
        .from('orcamento_unidades')
        .upsert({ project_id: projectId, mes, dados }, { onConflict: 'project_id,mes' })
        .select('mes, dados, atualizado_por_nome, updated_at')
        .single()
      if (error) throw error
      return linhaMes(data)
    },
    async lerHistorico(mes) {
      const { data, error } = await supabase
        .from('orcamento_unidades_historico')
        .select('id, antes, depois, alterado_por_nome, created_at, updated_at')
        .eq('project_id', projectId)
        .eq('mes', mes)
        .order('created_at', { ascending: false })
        .limit(HISTORICO_MAX)
      if (error) throw error
      return (data || []).map(linhaHistorico)
    },
  }
}

/** Projeto tem algum mês de orçamento por unidade? (decide se a aba aparece) */
export async function temOrcamentoUnidades(projectId) {
  const { count, error } = await supabase
    .from('orcamento_unidades')
    .select('mes', { count: 'exact', head: true })
    .eq('project_id', projectId)
  if (error) throw error
  return (count || 0) > 0
}

// Fonte em memória para o preview: repete a regra do gatilho (uma entrada por
// pessoa enquanto as alterações vêm com menos de 10 min entre uma e outra).
export function fonteMemoria(inicial = {}, nome = 'Preview') {
  const meses = { ...inicial }
  const historico = {}
  Object.entries(meses).forEach(([mes, linha]) => {
    historico[mes] = [{ id: `h-${mes}`, antes: null, depois: linha.dados, nome: linha.nome, criadoEm: linha.em, em: linha.em }]
  })
  return {
    async lerMeses() { return { ...meses } },
    async salvar(mes, dados) {
      const agora = new Date().toISOString()
      const antes = meses[mes]?.dados ?? null
      const lista = historico[mes] || (historico[mes] = [])
      const ultima = lista[0]
      if (antes && planosIguais(antes, dados)) return meses[mes]
      if (ultima && ultima.nome === nome && Date.now() - new Date(ultima.em).getTime() < 10 * 60 * 1000) {
        if (ultima.antes && planosIguais(ultima.antes, dados)) lista.shift()
        else { ultima.depois = dados; ultima.em = agora }
      } else {
        lista.unshift({ id: `h-${Date.now()}`, antes, depois: dados, nome, criadoEm: agora, em: agora })
      }
      meses[mes] = { dados, nome, em: agora }
      return meses[mes]
    },
    async lerHistorico(mes) { return (historico[mes] || []).map((h) => ({ ...h })) },
  }
}

/**
 * Estado do orçamento por unidade de um projeto.
 * status: 'salvo' | 'pendente' | 'salvando' | 'erro'
 */
export function useOrcamentoUnidades(fonte, mesInicial) {
  const [meses, setMeses] = useState(null)
  const [erroCarga, setErroCarga] = useState(null)
  const [erro, setErro] = useState(null)
  const [mes, setMes] = useState(mesInicial)
  const [rascunho, setRascunho] = useState(null)
  const [status, setStatus] = useState('salvo')
  const [historico, setHistorico] = useState(null)

  // Os refs espelham o estado para os callbacks (timer, fila de gravação) lerem o
  // valor da hora. Quem muda o estado (alterar, trocarMes) já atualiza o ref junto.
  const mesRef = useRef(mesInicial)
  const rascunhoRef = useRef(null)
  const dadosRef = useRef(null)
  const timer = useRef(null)
  const fila = useRef(Promise.resolve())
  const vivo = useRef(true)

  const carregarHistorico = useCallback((m) => {
    fonte.lerHistorico(m)
      .then((itens) => { if (vivo.current && mesRef.current === m) setHistorico(itens) })
      .catch(() => { if (vivo.current && mesRef.current === m) setHistorico([]) })
  }, [fonte])

  useEffect(() => {
    vivo.current = true
    setMeses(null); setErroCarga(null)
    fonte.lerMeses()
      .then((m) => { if (vivo.current) setMeses(m) })
      .catch((e) => { if (vivo.current) setErroCarga(e?.message || String(e)) })
    return () => { vivo.current = false }
  }, [fonte])

  useEffect(() => {
    setHistorico(null)
    carregarHistorico(mes)
  }, [mes, carregarHistorico])

  const salvo = meses?.[mes] || null
  const herdadoDe = useMemo(() => (meses && !salvo ? mesBase(meses, mes) : null), [meses, salvo, mes])
  const dados = useMemo(
    () => rascunho || salvo?.dados || (herdadoDe ? meses[herdadoDe].dados : planoVazio()),
    [rascunho, salvo, herdadoDe, meses],
  )
  useEffect(() => { dadosRef.current = dados }, [dados])

  // Grava `plano` no mês `m`. As gravações vão uma de cada vez, na ordem.
  const gravar = useCallback((m, plano) => {
    setStatus('salvando')
    fila.current = fila.current.then(async () => {
      try {
        const linha = await fonte.salvar(m, normalizarPlano(plano))
        if (!vivo.current) return
        setMeses((atual) => ({ ...(atual || {}), [m]: linha }))
        if (mesRef.current === m) {
          // Só vira "salvo" se nada mudou enquanto a gravação ia.
          if (rascunhoRef.current === plano || rascunhoRef.current == null) setStatus('salvo')
          carregarHistorico(m)
        }
      } catch (e) {
        if (vivo.current && mesRef.current === m) { setStatus('erro'); setErro(e?.message || String(e)) }
      }
    })
    return fila.current
  }, [fonte, carregarHistorico])

  const descarregar = useCallback(() => {
    if (!timer.current) return
    clearTimeout(timer.current)
    timer.current = null
    if (rascunhoRef.current) gravar(mesRef.current, rascunhoRef.current)
  }, [gravar])

  // Edição: aplica na tela na hora e grava depois de uma pausa na digitação.
  const alterar = useCallback((fn) => {
    const novo = normalizarPlano(fn(dadosRef.current))
    dadosRef.current = novo
    rascunhoRef.current = novo
    setRascunho(novo)
    setErro(null)
    setStatus('pendente')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      timer.current = null
      gravar(mesRef.current, rascunhoRef.current)
    }, ESPERA_MS)
  }, [gravar])

  const trocarMes = useCallback((novo) => {
    if (novo === mesRef.current) return
    descarregar()
    mesRef.current = novo
    rascunhoRef.current = null
    setRascunho(null)
    setStatus('salvo')
    setErro(null)
    setMes(novo)
  }, [descarregar])

  /** Salva o mês como está na tela (mês novo, copiado de outro) ou tenta de novo após erro. */
  const salvarAgora = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = null
    const plano = rascunhoRef.current || dadosRef.current
    rascunhoRef.current = plano
    setRascunho(plano)
    setErro(null)
    return gravar(mesRef.current, plano)
  }, [gravar])

  // Saiu da tela ou fechou a aba com digitação por salvar: grava na hora.
  useEffect(() => {
    const aoEsconder = () => { if (document.visibilityState === 'hidden') descarregar() }
    document.addEventListener('visibilitychange', aoEsconder)
    window.addEventListener('pagehide', descarregar)
    return () => {
      document.removeEventListener('visibilitychange', aoEsconder)
      window.removeEventListener('pagehide', descarregar)
      descarregar()
    }
  }, [descarregar])

  return {
    carregando: meses == null && !erroCarga,
    erroCarga,
    erro,
    meses: meses || {},
    mes,
    trocarMes,
    dados,
    salvo,
    herdadoDe,
    status,
    alterar,
    salvarAgora,
    historico,
  }
}
