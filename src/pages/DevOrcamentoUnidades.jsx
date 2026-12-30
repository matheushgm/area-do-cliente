// Preview sem login do Orçamento por unidade (só em DEV): /dev/orcamento-unidades
// Abre com a planilha "Projeção de Orçamento" da Nacional Kart no mês atual; as
// edições e o histórico ficam em memória (`fonteMemoria` repete a regra do banco).
import { useEffect, useMemo, useState } from 'react'
import OrcamentoUnidades from '../components/OrcamentoUnidades/OrcamentoUnidades'
import { fonteMemoria } from '../hooks/useOrcamentoUnidades'
import { mesDe, normalizarPlano } from '../lib/orcamentoUnidades'
import { PLANILHA_NACIONAL_KART } from '../dev/orcamentoUnidadesPlanilha'

export default function DevOrcamentoUnidades() {
  const [tema, setTema] = useState(() => (document.documentElement.classList.contains('dark') ? 'dark' : 'light'))
  useEffect(() => { document.documentElement.classList.toggle('dark', tema === 'dark') }, [tema])

  const fonte = useMemo(() => fonteMemoria({
    [mesDe()]: { dados: normalizarPlano(PLANILHA_NACIONAL_KART), nome: 'Importado da planilha', em: new Date().toISOString() },
  }, 'Preview'), [])

  return (
    <div className="min-h-screen bg-rl-bg">
      <div className="sticky top-0 z-40 flex items-center gap-3 border-b border-rl-border bg-rl-card/90 px-6 py-2.5 backdrop-blur">
        <span className="text-xs font-semibold text-rl-gold">preview local · edições em memória</span>
        <button onClick={() => setTema(tema === 'dark' ? 'light' : 'dark')} className="text-xs text-rl-muted hover:text-rl-text">
          {tema === 'dark' ? 'Claro' : 'Escuro'}
        </button>
      </div>
      <div className="mx-auto max-w-6xl p-6">
        <OrcamentoUnidades projectId="dev" cliente="Nacional Kart" fonte={fonte} />
      </div>
    </div>
  )
}
