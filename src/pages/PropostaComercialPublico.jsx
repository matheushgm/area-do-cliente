import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { FileSignature, FileDown, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { useI18n, idiomaAtual, t as tSolto } from '../i18n'
import PropostaSecoes, { propostaInicial } from '../components/PropostaSecoes'

// Link do cliente pra montar a própria Proposta Comercial (/proposta/:token).
// Lê e grava em projects_v2.proposta_comercial por api/proposta-comercial.js,
// o mesmo campo que o time edita em Ferramentas › Proposta comercial.

function SaveBadge({ status }) {
  const { t } = useI18n()
  if (status === 'saving') return (
    <span className="flex items-center gap-1.5 text-xs text-rl-muted">
      <Loader2 className="w-3 h-3 animate-spin" /> {t('ferramentasPublicas.salvando')}
    </span>
  )
  if (status === 'saved') return (
    <span className="flex items-center gap-1.5 text-xs text-rl-green">
      <CheckCircle2 className="w-3 h-3" /> {t('ferramentasPublicas.salvo')}
    </span>
  )
  if (status === 'error') return (
    <span className="flex items-center gap-1.5 text-xs text-red-400">
      <AlertTriangle className="w-3 h-3" /> {t('ferramentasPublicas.erroSalvar')}
    </span>
  )
  return null
}

export default function PropostaComercialPublico() {
  const { token } = useParams()
  const { t } = useI18n()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [company, setCompany] = useState('')
  const [data, setData] = useState(null)
  const [saveStatus, setSaveStatus] = useState('idle')
  const debounceRef = useRef(null)

  // ── Load ───────────────────────────────────────────────────────────────
  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`/api/proposta-comercial?token=${encodeURIComponent(token)}`, { headers: { 'X-Idioma': idiomaAtual() } })
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || tSolto('ferramentasPublicas.erroCarregar'))
        setCompany(json.companyName || '')
        setData(propostaInicial(json.proposta || {}))
      } catch (e) {
        setError(e.message)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [token])

  // ── Debounced save ─────────────────────────────────────────────────────
  const scheduleSave = useCallback((next) => {
    clearTimeout(debounceRef.current)
    setSaveStatus('saving')
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch('/api/proposta-comercial', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'X-Idioma': idiomaAtual() },
          body: JSON.stringify({ token, proposta: next }),
        })
        if (!res.ok) throw new Error()
        setSaveStatus('saved')
        setTimeout(() => setSaveStatus('idle'), 2500)
      } catch {
        setSaveStatus('error')
      }
    }, 1200)
  }, [token])

  // Só grava depois de a pessoa mexer (o carregamento não conta como edição).
  const editou = useRef(false)
  useEffect(() => {
    if (!editou.current || !data) return
    scheduleSave(data)
  }, [data, scheduleSave])

  const set = useCallback((id, val) => {
    editou.current = true
    setData((prev) => ({ ...prev, [id]: val }))
  }, [])

  // O gerador de PDF (com react-markdown) só baixa no clique: importado no topo,
  // segurava a primeira pintura do link em ~1,5 s no celular.
  const handleExport = async () => {
    const { exportPropostaComercialPDF } = await import('../utils/exportPDF')
    exportPropostaComercialPDF({ companyName: company }, data)
  }

  if (error) {
    return (
      <div className="min-h-screen bg-rl-bg flex items-center justify-center p-6">
        <div className="glass-card p-8 max-w-md w-full text-center space-y-4">
          <AlertTriangle className="w-10 h-10 text-red-400 mx-auto" />
          <h2 className="text-lg font-bold text-rl-text">{t('ferramentasPublicas.linkInvalido')}</h2>
          <p className="text-sm text-rl-muted">{error}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-rl-bg">
      {/* Header */}
      <div className="border-b border-rl-border bg-rl-card/85 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rl-cyan/10 flex items-center justify-center shrink-0">
              <FileSignature className="w-5 h-5 text-rl-cyan" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-rl-muted font-bold">{t('ferramentasPublicas.proposta.eyebrow')}</p>
              <h1 className="text-base font-black text-rl-text leading-tight truncate min-h-[1.25rem]">{company}</h1>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <SaveBadge status={saveStatus} />
            <button onClick={handleExport} disabled={!data} className="btn-secondary flex items-center gap-2 text-sm disabled:opacity-50">
              <FileDown className="w-4 h-4" />
              <span className="hidden sm:inline">{t('proposta.exportarPdf')}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
        {/* Instrução */}
        <div className="glass-card p-5 border-l-4 border-rl-cyan/50">
          <p className="text-sm text-rl-text font-semibold mb-1">{t('ferramentasPublicas.comoPreencher')}</p>
          <p className="text-sm text-rl-muted leading-relaxed">
            {t('ferramentasPublicas.proposta.instrucao')}
          </p>
        </div>

        {/* Cabeçalho e instrução pintam antes da API responder (é o LCP); só as
            seções esperam. O espaço reservado empurra o rodapé pra fora da tela,
            senão ele pula quando as seções chegam (CLS). */}
        {loading ? (
          <div className="min-h-screen flex justify-center pt-16">
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="w-7 h-7 text-rl-cyan animate-spin" />
              <p className="text-rl-muted text-sm">{t('ferramentasPublicas.carregando')}</p>
            </div>
          </div>
        ) : (
          <PropostaSecoes data={data} onChange={set} />
        )}

        {/* Rodapé */}
        <div className="flex items-center justify-end gap-3 pt-1">
          <SaveBadge status={saveStatus} />
          <button onClick={handleExport} disabled={!data} className="btn-primary flex items-center gap-2 text-sm disabled:opacity-50">
            <FileDown className="w-4 h-4" />
            {t('proposta.exportarPdf')}
          </button>
        </div>
        <div className="pt-2 pb-8 text-center">
          <p className="text-xs text-rl-muted">{t('ferramentasPublicas.salvoAuto')}</p>
          <p className="text-xs text-rl-muted/60 mt-1">{t('ferramentasPublicas.copyright', { ano: new Date().getFullYear() })}</p>
        </div>
      </div>
    </div>
  )
}
