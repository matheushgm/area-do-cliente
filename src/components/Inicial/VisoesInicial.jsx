import { useLocation, useNavigate } from 'react-router-dom'
import { Activity, UsersRound } from 'lucide-react'
import { useI18n } from '../../i18n'

// Visualizações da página Inicial: "Resultados" (as contas de anúncio, em `/`) e "Colaboradores"
// (a carga, a daily e a produtividade do time, em `/colaboradores`). Cada uma é uma rota com a
// sua própria leitura de dados; este seletor aparece no cabeçalho das duas e a sidebar mantém
// "Inicial" aceso em ambas. Visualização nova: mais um item aqui e a rota em appRoutes.jsx.
const VISOES = [
  { id: 'resultados', rotulo: 'inicial.visoes.resultados', Icone: Activity, para: '/' },
  { id: 'colaboradores', rotulo: 'inicial.visoes.colaboradores', Icone: UsersRound, para: '/colaboradores' },
]

export default function VisoesInicial({ atual }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  // Nos harness DEV as duas telas moram em /dev/inicial e /dev/colaboradores.
  const destino = (v) => (import.meta.env.DEV && pathname.startsWith('/dev/') ? `/dev/${v.id === 'resultados' ? 'inicial' : v.id}` : v.para)
  return (
    <div role="tablist" aria-label={t('inicial.visoes.rotulo')} className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 p-1">
      {VISOES.map((v) => {
        const ativa = v.id === atual
        return (
          <button
            key={v.id} type="button" role="tab" aria-selected={ativa}
            onClick={() => { if (!ativa) navigate(destino(v)) }}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${ativa ? 'bg-white text-[#020027] shadow-sm' : 'text-indigo-100/75 hover:text-white hover:bg-white/10'}`}
          >
            <v.Icone className="w-3.5 h-3.5" />
            {t(v.rotulo)}
          </button>
        )
      })}
    </div>
  )
}
