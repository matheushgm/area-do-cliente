// Central de Otimizações (/otimizacoes): lê os dados de todos os clientes; a tela é
// src/components/Otimizacoes/Central.jsx, a mesma da aba Sugestões da página do cliente.
import { useMemo } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useDashboardData } from '../hooks/useDashboardData'
import { useSugestoesGlobais } from '../hooks/useSugestoesGlobais'
import { janelaAnalise } from '../lib/playbookSugestoes'
import Central from '../components/Otimizacoes/Central'

export default function Otimizacoes() {
  const { openSidebar } = useOutletContext()
  // 20 dias: o motor usa 7 + 7 anteriores (igual à home, que já carrega isso)
  const dash = useDashboardData({ source: 'api', dias: 20, status: true })
  const sg = useSugestoesGlobais(dash)
  const janela = useMemo(() => janelaAnalise(dash.raw?.meta || [], dash.raw?.google || []), [dash.raw])
  return <Central sg={sg} janela={janela} onRecarregar={() => { dash.reload(); sg.recarregarDecisoes() }} onMenu={openSidebar} />
}
