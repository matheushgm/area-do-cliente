// Dados do portal que mais de uma tela usa (o Início e o próprio módulo): a Central de
// anúncios e as Solicitações. Ficam no Portal.jsx para trocar de aba sem buscar de novo.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { portalCentral, portalPedidos, portalDashLinhas } from '../lib/portal'
import { addDays } from '../lib/dashboardData'
import { hojeISO } from '../lib/atividadesCarga'
import { montarCentral } from '../lib/portalCentral'

export function usePortalCentral(projectId, token, ligado) {
  const [bruto, setBruto] = useState(null)
  const [itensLocais, setItensLocais] = useState({}) // id → patch da decisão feita aqui
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState(null)

  const recarregar = useCallback(async () => {
    if (!ligado || !token) return
    setCarregando(true); setErro(null)
    try { setBruto(await portalCentral(projectId, token)); setItensLocais({}) } catch (e) { setErro(e?.message || 'Não consegui carregar.') }
    setCarregando(false)
  }, [projectId, token, ligado])

  useEffect(() => { recarregar() }, [recarregar])

  const itens = useMemo(() => montarCentral(bruto || {}).map((it) => {
    const p = itensLocais[it.id]
    if (!p) return it
    return { ...it, ...p, conteudo: p.conteudo ?? it.conteudo, mes: (p.decididoEm || '').slice(0, 7) || it.mes }
  }), [bruto, itensLocais])

  const aplicarDecisao = useCallback((id, patch) => setItensLocais((x) => ({ ...x, [id]: patch })), [])
  return { itens, carregando: carregando || (ligado && !bruto && !erro), erro, recarregar, aplicarDecisao }
}

export function usePortalPedidos(projectId, token, ligado) {
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState(null)
  const [carregando, setCarregando] = useState(false)
  const recarregar = useCallback(async () => {
    if (!ligado || !token) return
    setCarregando(true); setErro(null)
    try { setDados(await portalPedidos(projectId, token)) } catch (e) { setErro(e?.message || 'Não consegui carregar.') }
    setCarregando(false)
  }, [projectId, token, ligado])
  useEffect(() => { recarregar() }, [recarregar])
  return { pedidos: dados?.pedidos || [], podePedir: !!dados?.podePedir, prazos: dados?.prazos || {}, empresa: dados?.empresa || '', carregando: carregando || (ligado && !dados && !erro), erro, recarregar }
}

// Linhas do dashboard das contas do projeto, no formato do `dash` do backoffice ({ raw, accounts,
// loading }): alimenta "O que mudou nas campanhas" e o Meta × Google dos Resultados. Só os últimos
// DIAS_DASH dias (cobre 30 dias contra os 30 anteriores e os dois meses fechados); `desde` avisa a
// tela de onde os dados começam. Só busca depois que uma tela pede (`ligado`), e fica na memória.
const DIAS_DASH = 95
export function usePortalDash(contas, projectId, ligado) {
  const [pedido, setPedido] = useState(false)
  useEffect(() => { if (ligado) setPedido(true) }, [ligado])
  const [estado, setEstado] = useState({ raw: { meta: [], google: [] }, chave: '' })
  const chave = pedido || ligado ? (contas || []).map((c) => `${c.canal}|${c.conta}`).join('\n') : ''
  useEffect(() => {
    if (!chave) return undefined
    let cancel = false
    // conta que falha não esconde as outras
    Promise.all(contas.map((c) => portalDashLinhas(c, DIAS_DASH).catch(() => []).then((linhas) => ({ canal: c.canal, linhas }))))
      .then((partes) => {
        if (cancel) return
        const raw = { meta: [], google: [] }
        for (const p of partes) raw[p.canal]?.push(...p.linhas)
        setEstado({ raw, chave })
      })
    return () => { cancel = true }
  }, [chave]) // eslint-disable-line react-hooks/exhaustive-deps
  const accounts = useMemo(() => Object.fromEntries((contas || []).map((c) => [c.conta, { projectId }])), [contas, projectId])
  return { raw: estado.raw, loading: !!chave && estado.chave !== chave, accounts, desde: addDays(hojeISO(), -DIAS_DASH) }
}
