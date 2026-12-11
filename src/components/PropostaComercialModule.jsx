import { useState, useEffect, useRef, useCallback } from 'react'
import { FileSignature, FileDown, Link2, Check } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { AutoSaveIndicator } from '../hooks/useAutoSave.jsx'
import { useToast } from '../hooks/useToast'
import Toast from './UI/Toast'
import { exportPropostaComercialPDF } from '../utils/exportPDF'
import PropostaSecoes, { propostaInicial } from './PropostaSecoes'
import { useI18n } from '../i18n'

export default function PropostaComercialModule({ project }) {
  const { updateProject } = useApp()
  const { t } = useI18n()
  const { toast, showToast } = useToast()
  const saved = project.propostaComercial || {}

  const [data, setData] = useState(() => propostaInicial(saved))
  const [copied, setCopied] = useState(false)
  const isMounted = useRef(false)

  // Auto-save: persiste ao alterar qualquer campo (pula o 1º render).
  useEffect(() => {
    if (!isMounted.current) { isMounted.current = true; return }
    updateProject(project.id, {
      propostaComercial: { ...data, updatedAt: new Date().toISOString() },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  const set = useCallback((id, val) => {
    setData((prev) => ({ ...prev, [id]: val }))
  }, [])

  const handleExport = () => exportPropostaComercialPDF(project, data)

  // Link pro cliente montar a proposta sozinho: mesmo client_share_token da
  // Matriz de Objeção, CRM e formulários B2B/B2C. Abre em /proposta/:token.
  function handleShare() {
    let token = project.clientShareToken
    if (!token) {
      token = crypto.randomUUID()
      updateProject(project.id, { clientShareToken: token })
    }
    const url = `${window.location.origin}/proposta/${token}`
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
      showToast(t('proposta.linkCopiadoToast'))
    }).catch(() => showToast(t('proposta.linkToast', { url })))
  }

  return (
    <div className="space-y-6">
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex-1 min-w-0">
          <h2 className="text-xl font-bold text-rl-text flex items-center gap-2">
            <FileSignature className="w-5 h-5 text-rl-cyan" />
            {t('proposta.titulo')}
          </h2>
          <p className="text-sm text-rl-muted mt-0.5">
            {t('proposta.descricaoAntes')}<strong>{t('proposta.momento')}</strong>{t('proposta.descricaoMeio')}
            <strong>{t('proposta.slide')}</strong>{t('proposta.descricaoDepois')}
          </p>
          <p className="text-sm text-rl-muted mt-1">{t('proposta.descricaoCompartilhar')}</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <AutoSaveIndicator />
          <button
            onClick={handleShare}
            className={`flex items-center gap-1.5 text-sm font-semibold px-3 py-2 rounded-xl border transition-all ${
              copied
                ? 'bg-rl-green/10 border-rl-green/30 text-rl-green'
                : 'bg-rl-surface border-rl-border text-rl-muted hover:text-rl-cyan hover:border-rl-cyan/30'
            }`}
            title={t('proposta.compartilharTitle')}
          >
            {copied
              ? <><Check className="w-4 h-4" /> {t('proposta.linkCopiado')}</>
              : <><Link2 className="w-4 h-4" /> {t('proposta.compartilhar')}</>
            }
          </button>
          <button onClick={handleExport} className="btn-secondary flex items-center gap-2 text-sm">
            <FileDown className="w-4 h-4" />
            {t('proposta.exportarPdf')}
          </button>
        </div>
      </div>

      {/* ── Seções ─────────────────────────────────────────────────────────── */}
      <PropostaSecoes data={data} onChange={set} />

      {/* ── Footer ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-end gap-3 pt-1">
        <AutoSaveIndicator />
        <button onClick={handleExport} className="btn-primary flex items-center gap-2 text-sm">
          <FileDown className="w-4 h-4" />
          {t('proposta.exportarPdf')}
        </button>
      </div>

      <Toast toast={toast} />
    </div>
  )
}
