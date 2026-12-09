import { useEffect, useState } from 'react'
import { Building2, CalendarDays } from 'lucide-react'
import { useI18n } from '../i18n'
import CampaignPlanner from './CampaignPlanner'
import OrcamentoUnidades from './OrcamentoUnidades/OrcamentoUnidades'
import { temOrcamentoUnidades } from '../hooks/useOrcamentoUnidades'

// Seção Planejamento da página do cliente. Cliente com orçamento por unidade
// (hoje a Nacional Kart; basta existir um mês em `orcamento_unidades`) ganha duas
// abas: o orçamento por unidade e o Planejamento de Campanhas de sempre. Os
// outros veem só o Planejamento de Campanhas, como antes.

const CHAVE_ABA = 'rl_planejamento_aba'

const ABAS = [
  { id: 'unidades', icone: Building2 },
  { id: 'campanhas', icone: CalendarDays },
]

export default function PlanejamentoSecao({ project, onSave }) {
  const { t } = useI18n()
  const [tem, setTem] = useState(null) // null = conferindo
  const [aba, setAba] = useState(() => {
    try { return localStorage.getItem(CHAVE_ABA) === 'campanhas' ? 'campanhas' : 'unidades' } catch { return 'unidades' }
  })

  useEffect(() => {
    let vivo = true
    setTem(null)
    temOrcamentoUnidades(project.id)
      .then((v) => { if (vivo) setTem(v) })
      .catch(() => { if (vivo) setTem(false) })
    return () => { vivo = false }
  }, [project.id])

  function escolher(id) {
    setAba(id)
    try { localStorage.setItem(CHAVE_ABA, id) } catch { /* sem localStorage */ }
  }

  // Enquanto confere, nada do planejador é montado (ele dispara as leituras do dashboard).
  if (tem === null) return <div className="glass-card h-40 animate-pulse" aria-hidden="true" />
  if (!tem) return <CampaignPlanner project={project} onSave={onSave} />

  return (
    <div className="space-y-6">
      <div role="tablist" className="inline-flex rounded-xl border border-rl-border bg-rl-surface p-1">
        {ABAS.map(({ id, icone: Icone }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={aba === id}
            onClick={() => escolher(id)}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors ${
              aba === id ? 'bg-rl-card text-rl-text shadow-card' : 'text-rl-muted hover:text-rl-text'
            }`}
          >
            <Icone className="h-4 w-4" />
            {t(`orcamentoUnidades.abas.${id}`)}
          </button>
        ))}
      </div>
      {aba === 'unidades'
        ? <OrcamentoUnidades projectId={project.id} />
        : <CampaignPlanner project={project} onSave={onSave} />}
    </div>
  )
}
