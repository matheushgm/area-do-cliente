import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { Menu } from 'lucide-react'
import { useI18n } from '../i18n'
import { useTituloAba } from '../hooks/useTituloAba'

// ─────────────────────────────────────────────────────────────────────────────
// Dashboard de Tráfego — alimentado pelas APIs de Meta + Google. A tela em si
// é o viewer standalone de /dash-teste/viewer.html (estático em public/),
// embutido por iframe. O dashboard antigo (planilhas) não existe mais.
// ─────────────────────────────────────────────────────────────────────────────

export default function DashboardApiTeste() {
  const { openSidebar } = useOutletContext()
  const { search } = useLocation()
  const { t } = useI18n()

  // `?cliente=&canal=` abre o viewer já na conta certa — é o que o botão de
  // compartilhar de ProjectTrafficDashboard monta. Antes a query morria no
  // redirect /dashboard → /dashboard-teste e o link chegava sem contexto.
  // O endereço do iframe fica o da chegada; a query sai da URL do app em seguida, senão
  // um F5 reabriria a conta do link mesmo depois de a pessoa voltar para a lista.
  const [viewerSrc] = useState(() => `/dash-teste/viewer.html${search}`)
  const navigate = useNavigate()
  useEffect(() => { if (search) navigate('/dashboard', { replace: true }) }, [search, navigate])

  // título da aba: a conta aberta no viewer, que avisa a cada tela (saveNav do viewer.html)
  const [conta, setConta] = useState(null)
  useEffect(() => {
    const ouvir = (e) => { if (e.origin === window.location.origin && e.data?.tipo === 'dash-conta') setConta(e.data.conta ? e.data : null) }
    window.addEventListener('message', ouvir)
    return () => window.removeEventListener('message', ouvir)
  }, [])
  useTituloAba(conta ? [conta.conta, conta.canal === 'google' ? 'Google' : 'Meta'] : [t('dados.dashboard')])

  return (
    <>
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar mobile */}
        <div className="lg:hidden sticky top-0 z-40 flex items-center gap-3 px-4 h-14 border-b border-rl-border bg-rl-bg/90 backdrop-blur-xl">
          <button
            onClick={openSidebar}
            aria-label={t('dados.abrirMenu')}
            className="p-2 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface transition-all"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-bold text-rl-text text-sm">{t('dados.dashboard')}</span>
        </div>

        {/* Viewer embutido */}
        <iframe
          src={viewerSrc}
          title={t('dados.tituloViewer')}
          style={{ flex: 1, width: '100%', border: 0, minHeight: 'calc(100vh - 42px)' }}
        />
      </div>
    </>
  )
}
