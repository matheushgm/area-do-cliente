// Seção interna "Análise de calls" do cliente (id `calls`, Fase 3 do plano
// docs/PLANO-analise-calls-portal.md): o time analisa calls, vê e apaga as do portal e edita a
// metodologia (D12). As mesmas telas do portal, chamando as APIs com o JWT do time.
import { useCallback, useState } from 'react'
import { apiFetch } from '../../lib/api'
import CallsAnalise from '../Portal/CallsAnalise'
import MetodologiaEditor from './MetodologiaEditor'
import { useI18n } from '../../i18n'

export default function CallsSecao({ project }) {
  const { t } = useI18n()
  const [aba, setAba] = useState('analises')
  const projectId = project.id
  const chamarAnalise = useCallback((action, extra = {}) => apiFetch('/api/calls-analise-public', { body: { action, projectId, ...extra } }), [projectId])
  const chamarMetodologia = useCallback((action, extra = {}) => apiFetch('/api/calls-metodologia', { body: { action, projectId, ...extra } }), [projectId])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-1 border-b border-rl-border">
        {['analises', 'metodologias'].map((a) => (
          <button
            key={a} type="button" onClick={() => setAba(a)}
            className={`px-3 py-2 text-sm font-semibold -mb-px border-b-2 transition ${aba === a ? 'border-rl-purple text-rl-text' : 'border-transparent text-rl-muted hover:text-rl-text'}`}
          >
            {t(`callsMetodologia.abas.${a}`)}
          </button>
        ))}
      </div>
      <p className="text-xs text-rl-muted px-1">{t('callsMetodologia.secaoDica')}</p>
      {aba === 'analises'
        ? <CallsAnalise level="edit" chamar={chamarAnalise} />
        : <MetodologiaEditor level="edit" chamar={chamarMetodologia} />}
    </div>
  )
}
