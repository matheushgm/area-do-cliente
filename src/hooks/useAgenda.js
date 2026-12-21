// Reuniões do Google Agenda do dia (agenda_reunioes, migration 186) para Minhas tarefas e Colaboradores.
//
// Lê do banco com o token de quem está logado e, ao abrir, pede a /api/agenda uma leitura nova das pessoas
// pedidas (o servidor pula quem foi lido há menos de 10 min; o pg_cron lê o time a cada 15 min em horário
// comercial). Relê o banco a cada 5 min e ao voltar para a aba. `pessoas` = ids dos perfis, ou null = o time.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { apiFetch } from '../lib/api'
import { porPessoa } from '../lib/agenda'

const RELER_MS = 5 * 60e3
const COLS = 'id,profile_id,dia,inicio,fim,titulo,privado,link_meet,link_evento,local,sou_organizador,resposta,convidados,externo'
const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

export function useAgenda({ pessoas = null, ativo = true } = {}) {
  const chave = pessoas ? [...pessoas].sort().join(',') : '*'
  const [reunioes, setReunioes] = useState([])
  const [sync, setSync] = useState({})
  const [carregando, setCarregando] = useState(true)
  const [agora, setAgora] = useState(() => new Date())
  const pediuEm = useRef(0)

  const ler = useCallback(async () => {
    if (!supabase || !ativo) return
    const ids = chave === '*' ? null : chave.split(',').filter(Boolean)
    if (ids && !ids.length) { setReunioes([]); setCarregando(false); return }
    let q = supabase.from('agenda_reunioes').select(COLS).eq('dia', hojeSP()).order('inicio')
    let s = supabase.from('agenda_sync').select('profile_id,lido_em,ok,erro')
    if (ids) { q = q.in('profile_id', ids); s = s.in('profile_id', ids) }
    const [r, st] = await Promise.all([q, s])
    if (!r.error) setReunioes(r.data || [])
    if (!st.error) setSync(Object.fromEntries((st.data || []).map((x) => [x.profile_id, x])))
    setCarregando(false)
    setAgora(new Date())
  }, [chave, ativo])

  // pede a leitura ao Google (no máximo uma vez a cada 5 min por tela) e relê o banco quando volta
  const atualizar = useCallback(async ({ forcar = false } = {}) => {
    if (!ativo || (!forcar && Date.now() - pediuEm.current < RELER_MS)) return ler()
    pediuEm.current = Date.now()
    const ids = chave === '*' ? undefined : chave.split(',').filter(Boolean)
    try { await apiFetch('/api/agenda', { body: ids ? { pessoas: ids } : {} }) } catch { /* fica a última leitura */ }
    return ler()
  }, [chave, ativo, ler])

  useEffect(() => {
    if (!ativo) return undefined
    ler().then(() => atualizar({ forcar: true }))
    const relogio = setInterval(() => setAgora(new Date()), 60e3)
    const releitura = setInterval(() => atualizar(), RELER_MS)
    const aoVoltar = () => { if (document.visibilityState === 'visible') atualizar() }
    document.addEventListener('visibilitychange', aoVoltar)
    return () => { clearInterval(relogio); clearInterval(releitura); document.removeEventListener('visibilitychange', aoVoltar) }
  }, [ler, atualizar, ativo])

  const mapa = useMemo(() => porPessoa(reunioes), [reunioes])
  return { reunioes, porPessoa: mapa, sync, carregando, agora, atualizar }
}
