// Dados do painel de Colaboradores (/colaboradores).
//
// Duas fontes, as mesmas do VertaTask:
// - a carga em horas de cada pessoa vem do motor do módulo Atividades (useCargaTime), então
//   ocupação e saúde batem com a aba Atividades;
// - as tarefas são lidas direto de tarefas_itens com o token de quem está logado. A RLS já
//   esconde a lista pessoal dos outros; a própria também fica de fora (`privada_de is null`),
//   porque o painel é visto pelo time inteiro.
//
// A leitura é em duas partes, para a tela pintar cedo: primeiro as tarefas abertas com listas e
// pastas (o que a daily precisa), e em paralelo as concluídas dos últimos 60 dias (a
// produtividade), que chegam depois. As concluídas vêm sem título; só as do último dia útil para
// cá (o bloco "Entregue" do perfil) trazem a linha inteira.
//
// Tempo real: mudança em tarefas_itens relê as tarefas cerca de 4 s depois, sem indicador.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useApp } from '../context/AppContext'
import { useCargaTime } from './useCargaTime'
import { carregarConfigAtividades } from '../lib/atividades'
import { enriquecerPessoa, departamentosDe, saudeDe } from '../lib/atividadesCarga'
import { assinarTarefasItens } from '../lib/tarefasItensRealtime'
import {
  DIAS_LEITURA, hojeSP, somaDias, diaUtilAnterior, mapaDeClientes, normalizar, abertasPorPessoa, faixasDe, ehExterno,
} from '../lib/colaboradores'

const PAGINA = 1000
const ESPERA_REALTIME_MS = 4000
const COLS = 'id,titulo,status,status_tipo,prioridade,responsaveis,data_vencimento,data_conclusao,estimativa_min,tipo_tarefa,dificuldade,lista_id,parent_id,created_at'
// Concluídas para a produtividade: só o que entra na conta (sem título, status e prioridade).
const COLS_CONCLUIDA = 'id,status_tipo,responsaveis,data_vencimento,data_conclusao,estimativa_min,tipo_tarefa,dificuldade,lista_id,created_at'
const SEM_MEMBROS = []
const SEM_TAREFAS = []

// O Supabase devolve no máximo 1000 linhas por resposta: conta e pede as páginas em paralelo.
async function lerTudo(montar) {
  const primeira = await montar().range(0, PAGINA - 1)
  if (primeira.error) throw primeira.error
  const total = primeira.count ?? primeira.data.length
  const resto = []
  for (let de = PAGINA; de < total; de += PAGINA) resto.push(montar().range(de, de + PAGINA - 1))
  const linhas = [...primeira.data]
  for (const p of await Promise.all(resto)) { if (p.error) throw p.error; linhas.push(...p.data) }
  return linhas
}

const tarefas = (cols) => supabase.from('tarefas_itens').select(cols, { count: 'exact' })
  .eq('arquivada', false).is('privada_de', null).neq('responsaveis', '{}').order('id')
const inicioDoDia = (iso) => new Date(`${iso}T00:00:00-03:00`).toISOString()

/** Parte 1: o que a daily precisa. */
async function lerAbertas(hoje) {
  const [abertas, listas, pastas] = await Promise.all([
    lerTudo(() => tarefas(COLS).neq('status_tipo', 'closed')),
    lerTudo(() => supabase.from('tarefas_listas').select('id,nome,pasta_id,arquivada,dono_id', { count: 'exact' }).order('id')),
    lerTudo(() => supabase.from('tarefas_pastas').select('id,nome,project_id,arquivada', { count: 'exact' }).order('id')),
  ])
  return { hoje, abertas, listas, pastas }
}

/** Parte 2: a produtividade (60 dias, linhas leves) e as entregas recentes (linha inteira). */
async function lerConcluidas(hoje) {
  const [concluidas, recentes] = await Promise.all([
    lerTudo(() => tarefas(COLS_CONCLUIDA).eq('status_tipo', 'closed').gte('data_conclusao', inicioDoDia(somaDias(hoje, -DIAS_LEITURA)))),
    lerTudo(() => tarefas(COLS).eq('status_tipo', 'closed').gte('data_conclusao', inicioDoDia(diaUtilAnterior(hoje)))),
  ])
  return { concluidas, recentes }
}

// Harness DEV (/dev/colaboradores): `window.__DEV_COLABORADORES` traz a parte 1 pronta, o time
// (`membrosDev`, `squadsDev`, `projetosDev`, `cargaDev`, `config`) e `lerConcluidas()` para a parte 2.
const devFixture = () => (import.meta.env.DEV && typeof window !== 'undefined' ? window.__DEV_COLABORADORES || null : null)

// "Gestor de tráfego" e "Gestor de Tráfego" (departamento do squad e função do membro) são a mesma coisa.
function semRepetir(nomes = []) {
  const vistos = new Set()
  return nomes.filter((n) => { const k = String(n).trim().toLowerCase(); if (!k || vistos.has(k)) return false; vistos.add(k); return true })
}

export function useColaboradores() {
  const { teamMembers, squads, projects } = useApp()
  const dev = devFixture()
  const [estado, setEstado] = useState({ loading: true, error: null, dados: null, atualizadoEm: null })
  const [entregas, setEntregas] = useState(null) // { concluidas, recentes }
  const [config, setConfig] = useState(dev?.config || null)
  const vivo = useRef(true)
  const seq = useRef(0)

  const carregar = useCallback(async ({ silencioso = false } = {}) => {
    const minha = ++seq.current
    const atual = () => vivo.current && seq.current === minha
    if (!silencioso) setEstado((e) => ({ ...e, loading: true, error: null }))
    const fx = devFixture()
    const hoje = fx?.hoje || hojeSP()
    // As duas partes saem juntas; cada uma entra na tela quando chega.
    const parte2 = (fx ? fx.lerConcluidas() : lerConcluidas(hoje))
      .then((r) => { if (atual()) setEntregas(r) })
      .catch((e) => console.warn('[Colaboradores] concluídas:', e?.message))
    try {
      const dados = fx ? { hoje, abertas: fx.abertas, listas: fx.listas, pastas: fx.pastas } : await lerAbertas(hoje)
      if (!atual()) return
      setEstado((s) => ({ ...s, error: null, dados, atualizadoEm: new Date() }))
    } catch (e) {
      if (!atual()) return
      // releitura em segundo plano que falha não troca o dado bom por erro
      if (silencioso) console.warn('[Colaboradores] releitura falhou:', e?.message)
      else setEstado((s) => ({ ...s, loading: false, error: e?.message || String(e) }))
      return
    }
    await parte2
    if (atual()) setEstado((s) => ({ ...s, loading: false }))
  }, [])

  useEffect(() => {
    vivo.current = true
    carregar()
    return () => { vivo.current = false }
  }, [carregar])

  // Horas por tipo de tarefa: a mesma configuração do motor. Sem ela vale 1h por tarefa sem estimativa.
  useEffect(() => {
    if (dev) return
    carregarConfigAtividades()
      .then((r) => { if (vivo.current && r?.config) setConfig(r.config) })
      .catch((e) => console.warn('[Colaboradores] config:', e?.message))
  }, [dev])

  // Tempo real: agrupa as mudanças em sequência numa leitura só; com a aba escondida, relê ao voltar.
  useEffect(() => {
    if (dev) return undefined
    let timer = null
    let mudou = false
    const visivel = () => document.visibilityState === 'visible'
    const disparar = () => { timer = null; if (!mudou || !visivel()) return; mudou = false; carregar({ silencioso: true }) }
    const agendar = () => { if (!timer && mudou && visivel()) timer = setTimeout(disparar, ESPERA_REALTIME_MS) }
    const marcar = () => { mudou = true; agendar() }
    const cancelar = assinarTarefasItens({ aoMudar: marcar, aoReconectar: marcar })
    document.addEventListener('visibilitychange', agendar)
    return () => { cancelar(); clearTimeout(timer); document.removeEventListener('visibilitychange', agendar) }
  }, [dev, carregar])

  // ── Time ───────────────────────────────────────────────────────────────────
  const membros = useMemo(() => (dev?.membrosDev || teamMembers || [])
    .map((m) => ({
      id: m.id, nome: m.name || '', name: m.name || '', avatar: m.avatar, role: m.role,
      foto: m.foto_url || null, foto_url: m.foto_url || null,
      clickupId: Number(m.clickupUserId ?? m.clickup_user_id) || null,
    }))
    .map((m) => ({ ...m, externo: ehExterno(m) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), [dev, teamMembers])
  const squadsDoTime = dev?.squadsDev || squads
  const projetos = dev?.projetosDev || projects

  const carga = useCargaTime(dev ? SEM_MEMBROS : membros, squadsDoTime)
  const cargaDe = useMemo(() => {
    if (!dev) return new Map(carga.pessoas.map((p) => [p.profileId, p]))
    const porPerfil = new Map((dev.cargaDev || []).map((c) => [c.profileId, c]))
    return new Map(membros.map((m) => {
      const meta = { profileId: m.id, nome: m.nome, avatar: m.avatar, foto: m.foto, clickupId: m.clickupId, departamentos: departamentosDe(m.id, squadsDoTime) }
      return [m.id, enriquecerPessoa(porPerfil.get(m.id) || null, meta, { hoje: dev.hoje })]
    }))
  }, [dev, carga.pessoas, membros, squadsDoTime])

  // ── Tarefas ────────────────────────────────────────────────────────────────
  const { dados } = estado
  const ctx = useMemo(() => (dados
    ? { clienteDe: mapaDeClientes({ listas: dados.listas, pastas: dados.pastas, projetos: projetos || [] }), config: config || {} }
    : null), [dados, projetos, config])
  const base = useMemo(() => {
    if (!dados || !ctx) return null
    const abertas = dados.abertas.map((r) => normalizar(r, ctx)).filter(Boolean)
    return { hoje: dados.hoje, abertas, porPessoa: abertasPorPessoa(abertas, dados.hoje) }
  }, [dados, ctx])
  const feitas = useMemo(() => {
    if (!entregas || !ctx) return null
    const limpar = (rows) => rows.map((r) => normalizar(r, ctx)).filter((t) => t && t.concl)
    return { concluidas: limpar(entregas.concluidas), recentes: limpar(entregas.recentes) }
  }, [entregas, ctx])

  const pessoas = useMemo(() => membros.map((m) => {
    const c = cargaDe.get(m.id) || null
    // Quem não tem ClickUp mapeado é lido pelo perfil: a saúde vale do mesmo jeito.
    const saude = c?.api && !m.clickupId ? saudeDe(c.api) : c?.saude || saudeDe(null)
    const faixas = base ? faixasDe(base.porPessoa, m.id) : null
    return {
      ...m,
      departamentos: semRepetir(c?.departamentos || departamentosDe(m.id, squadsDoTime)),
      carga: c,
      saude,
      faixas,
      contagem: faixas ? { atrasadas: faixas.atrasadas.length, hoje: faixas.hoje.length, proximos: faixas.proximos.length, depois: faixas.depois.length, semData: faixas.semData.length } : null,
    }
  }), [membros, cargaDe, base, squadsDoTime])

  const recarregar = useCallback(() => {
    if (!devFixture()) carga.recarregar()
    return carregar()
  }, [carga, carregar])

  return {
    loading: estado.loading,
    error: estado.error,
    atualizadoEm: estado.atualizadoEm,
    hoje: base?.hoje || hojeSP(),
    pessoas,
    abertas: base?.abertas || SEM_TAREFAS,
    concluidas: feitas?.concluidas || SEM_TAREFAS,
    recentes: feitas?.recentes || SEM_TAREFAS,
    pronto: !!base,
    entregasProntas: !!feitas,
    cargaCarregando: !dev && carga.loading,
    recarregar,
  }
}
