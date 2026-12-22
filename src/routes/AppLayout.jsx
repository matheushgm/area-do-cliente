import { useState, useMemo, useEffect, useLayoutEffect, Suspense, lazy } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import AppSidebar, { lerRecolhida, definirRecolhida, chaveDaRota, EVENTO_BUSCA } from '../components/AppSidebar'
import RouteFallback from '../components/UI/RouteFallback'
import OtimizacoesBridge from '../components/OtimizacoesBridge'
import Toast from '../components/UI/Toast'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n'
import { useTituloAba } from '../hooks/useTituloAba'

const BuscaGeral = lazy(() => import('../components/BuscaGeral'))

// Shell das páginas internas: monta a AppSidebar UMA vez em vez das 12 cópias
// que cada página mantinha.
//
// O <Suspense> fica aqui dentro, e não acima do layout, para a sidebar não
// desmontar (nem piscar) a cada troca de rota.
export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { pathname } = useLocation()
  // Falha ou conflito ao gravar um projeto (AppContext.updateProject), em qualquer tela.
  const { avisoGravacao } = useApp()
  // título padrão da aba = rótulo do item do menu; a página que sabe mais (cliente, lista) passa por cima
  const { t } = useI18n()
  const chaveTitulo = chaveDaRota(pathname)
  useTituloAba([chaveTitulo && t(chaveTitulo)], { nivel: 0 })
  const emCliente = pathname.startsWith('/cliente/')
  // VertaTask (lista/quadro/calendário) também pede a largura toda.
  const emTarefas = pathname === '/tarefas' || pathname.startsWith('/tarefas/')
  const recolheAuto = emCliente || emTarefas

  // Abrir a página de um cliente ou o VertaTask recolhe a sidebar, para dar a
  // largura toda ao conteúdo. Layout effect: recolhe antes da primeira
  // pintura, sem piscar a sidebar aberta. Ao sair (ou desmontar o shell)
  // devolve o que o usuário tinha, então a preferência global do botão/tecla
  // `[` não é sobrescrita. Trocar de seção dentro da mesma área
  // (`/cliente/:id/:secao`, `/tarefas/...`) não refaz o efeito, e por isso
  // reabrir a sidebar à mão vale até sair dela.
  useLayoutEffect(() => {
    if (!recolheAuto) return undefined
    const estavaRecolhida = lerRecolhida()
    if (!estavaRecolhida) definirRecolhida(true)
    return () => { if (!estavaRecolhida) definirRecolhida(false) }
  }, [recolheAuto])

  // Busca geral: Ctrl+K (ou ⌘K) em qualquer tela e o botão da sidebar.
  const [busca, setBusca] = useState(false)
  useEffect(() => {
    const abrir = () => setBusca(true)
    const tecla = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setBusca((b) => !b) }
    }
    window.addEventListener(EVENTO_BUSCA, abrir)
    window.addEventListener('keydown', tecla)
    return () => { window.removeEventListener(EVENTO_BUSCA, abrir); window.removeEventListener('keydown', tecla) }
  }, [])

  const outletContext = useMemo(
    () => ({ openSidebar: () => setSidebarOpen(true) }),
    [],
  )

  return (
    <div className="min-h-screen flex bg-gradient-dark">
      <AppSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      {/* O dashboard (iframe) aceita/recusa otimizações por aqui: ver o componente */}
      <OtimizacoesBridge />
      <Toast toast={avisoGravacao} />
      {busca && <Suspense fallback={null}><BuscaGeral onClose={() => setBusca(false)} /></Suspense>}
      <Suspense fallback={<RouteFallback />}>
        <Outlet context={outletContext} />
      </Suspense>
    </div>
  )
}
