import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  FileText, Calendar, Video, Users, ExternalLink, Loader2, AlertTriangle,
  CheckCircle2, Lock, PenLine, ChevronRight,
} from 'lucide-react'
import { useI18n, idiomaAtual, localeAtual, t as tFora } from '../i18n'
import { fmtCurrency, fmtNum, corToken } from '../lib/utils'

// Mesmas seções do módulo interno (MeetingMinutesModule), na mesma ordem — replicamos
// aqui (sem importar) pra que a página pública não dependa do bundle do app interno.
// As 3 primeiras são as da ata atual; as outras só aparecem em atas antigas que as
// preencheram. Os títulos vêm do dicionário `atas.secoes.<id>.titulo`.
const TEMPLATE_SECTIONS = [
  { id: 'resumo' },
  { id: 'decisoes' },
  { id: 'pontos_atencao' },
  { id: 'resultados' },
  { id: 'metricas' },
  { id: 'discussoes' },
  { id: 'compromissos_cliente' },
  { id: 'compromissos_agencia' },
]

function fmtDateBR(iso) {
  if (!iso) return ''
  // ISO YYYY-MM-DD ou timestamp — data curta no idioma da página (UTC, pra não voltar um dia)
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(localeAtual(), { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' })
}

function fmtDateTimeBR(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(localeAtual(), {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

export default function MeetingMinutePublico() {
  const { token } = useParams()
  const { t } = useI18n()
  const [loading, setLoading]     = useState(true)
  const [error,   setError]       = useState(null)
  const [minute,  setMinute]      = useState(null)
  const [company, setCompany]     = useState('')
  const [acks,    setAcks]        = useState({})  // local diff
  const [signName,    setSignName]    = useState('')
  const [signing,     setSigning]     = useState(false)
  const [signError,   setSignError]   = useState(null)

  // ── Load ───────────────────────────────────────────────────────────────
  useEffect(() => {
    async function load() {
      try {
        const res  = await fetch(`/api/meeting-minute?token=${encodeURIComponent(token)}`, { headers: { 'X-Idioma': idiomaAtual() } })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || tFora('ataPublica.erroCarregar'))
        setMinute(data.minute || null)
        setCompany(data.companyName || '')
        setAcks(data.minute?.client_acknowledgements || {})
      } catch (e) {
        setError(e.message)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [token])

  const isSigned = !!minute?.client_signature
  const template = minute?.template || {}
  const actions  = Array.isArray(minute?.next_actions) ? minute.next_actions : []
  const attendees = Array.isArray(minute?.attendees) ? minute.attendees : []
  const internalSigs = minute?.internal_signatures || {}

  // Quais seções existem no template (preenchidas)
  const filledSections = useMemo(
    () => TEMPLATE_SECTIONS.filter((s) => (template[s.id] || '').trim()),
    [template]
  )

  const totalItems = filledSections.length + actions.length
  const checkedItems = filledSections.filter((s) => !!acks[s.id]).length
    + actions.filter((a) => !!acks[`action:${a.id}`]).length
  const allChecked = totalItems > 0 && checkedItems === totalItems

  // ── Mark/unmark item (debounced save sem await) ──────────────────────
  async function toggleAck(key) {
    if (isSigned) return
    const next = { ...acks, [key]: !acks[key] }
    setAcks(next)
    try {
      await fetch('/api/meeting-minute', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'X-Idioma': idiomaAtual() },
        body: JSON.stringify({ token, acknowledgements: next }),
      })
    } catch (e) {
      console.warn('[MeetingMinutePublico] erro ao salvar ciência:', e.message)
    }
  }

  // ── Signature ──────────────────────────────────────────────────────────
  async function handleSign() {
    if (!signName.trim()) {
      setSignError(t('ataPublica.informeNome'))
      return
    }
    if (!allChecked) {
      setSignError(t('ataPublica.marqueTodos'))
      return
    }
    setSigning(true)
    setSignError(null)
    try {
      const res = await fetch('/api/meeting-minute', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'X-Idioma': idiomaAtual() },
        body: JSON.stringify({
          token,
          acknowledgements: acks,
          signature: { name: signName.trim() },
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || t('ataPublica.erroAssinar'))
      // Recarrega minute com assinatura
      const reload = await fetch(`/api/meeting-minute?token=${encodeURIComponent(token)}`, { headers: { 'X-Idioma': idiomaAtual() } })
      const reloaded = await reload.json()
      if (reload.ok) setMinute(reloaded.minute || null)
    } catch (e) {
      setSignError(e.message)
    } finally {
      setSigning(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-rl-bg flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-8 h-8 text-rl-purple animate-spin" />
          <p className="text-rl-muted text-sm">{t('ataPublica.carregando')}</p>
        </div>
      </div>
    )
  }

  if (error || !minute) {
    return (
      <div className="min-h-screen bg-rl-bg flex items-center justify-center p-6">
        <div className="glass-card p-8 max-w-md w-full text-center space-y-4">
          <AlertTriangle className="w-10 h-10 text-rl-red mx-auto" />
          <h2 className="text-lg font-bold text-rl-text">{t('ataPublica.linkInvalido')}</h2>
          <p className="text-sm text-rl-muted">{error || t('ataPublica.naoEncontrada')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-rl-bg">
      {/* Header sticky */}
      <div className="border-b border-rl-border bg-white/85 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <p className="text-2xs uppercase tracking-wider text-rl-muted font-bold">
              {t('ataPublica.cabecalho')}
            </p>
            <h1 className="text-base font-black text-rl-text leading-tight">
              {company}
            </h1>
          </div>
          {isSigned ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-rl-green/10 border border-rl-green/30 text-rl-green text-xs font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" /> {t('ataPublica.assinadoEm', { data: fmtDateTimeBR(minute.client_signature.signedAt) })}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-rl-muted font-semibold">{checkedItems}/{totalItems}</span>
              <span className="text-rl-muted">{t('ataPublica.ciencias')}</span>
              <div className="w-24 h-1.5 rounded-full bg-rl-surface overflow-hidden">
                <div
                  className="h-full bg-rl-green transition-all"
                  style={{ width: `${totalItems > 0 ? (checkedItems / totalItems) * 100 : 0}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-6 py-8 space-y-6">
        {/* Capa da ata */}
        <div className="glass-card p-6 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rl-purple/10 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-rl-purple" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-lg font-black text-rl-text leading-tight">{minute.title}</h2>
              <div className="mt-2 flex items-center gap-3 text-xs text-rl-muted flex-wrap">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> {fmtDateBR(minute.meeting_date)}
                </span>
                {minute.recording_url && (
                  <a
                    href={minute.recording_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-rl-purple font-semibold hover:underline"
                  >
                    <Video className="w-3.5 h-3.5" /> {t('ataPublica.gravacao')}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              {attendees.length > 0 && (
                <div className="mt-2 flex items-start gap-1.5 text-xs text-rl-muted flex-wrap">
                  <Users className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  <span>{attendees.map((a) => (typeof a === 'string' ? a : (a?.name || ''))).filter(Boolean).join(' · ')}</span>
                </div>
              )}
            </div>
          </div>
          {!isSigned && (
            <div className="rounded-xl bg-rl-blue/5 border border-rl-blue/30 p-3 text-xs text-rl-text leading-relaxed">
              <strong>{t('ataPublica.comoFunciona')}</strong> {t('ataPublica.comoFuncionaTexto')}
            </div>
          )}
        </div>

        {/* Seções */}
        {filledSections.map((s, i) => {
          const checked = !!acks[s.id]
          return (
            <SectionCard
              key={s.id}
              index={i + 1}
              title={t(`atas.secoes.${s.id}.titulo`)}
              content={template[s.id]}
              checked={checked}
              onToggle={() => toggleAck(s.id)}
              disabled={isSigned}
            />
          )
        })}

        {/* Números do período (retrato gravado ao salvar a ata; não entra nas ciências) */}
        {template.retrato && <RetratoPublico retrato={template.retrato} />}

        {/* Próximas ações */}
        {actions.length > 0 && (
          <div className="glass-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ChevronRight className="w-4 h-4 text-rl-purple" />
              <h3 className="text-sm font-black text-rl-text">{t('ataPublica.proximasAcoes')}</h3>
              <span className="text-2xs text-rl-muted ml-auto">
                {t('ataPublica.itens', { count: actions.length })}
              </span>
            </div>
            <ul className="space-y-2">
              {actions.map((a) => {
                const key = `action:${a.id}`
                const checked = !!acks[key]
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => toggleAck(key)}
                      disabled={isSigned}
                      className={`w-full flex items-start gap-3 text-left p-3 rounded-xl border transition-all ${
                        checked
                          ? 'bg-rl-green/5 border-rl-green/30'
                          : 'bg-rl-card border-rl-border hover:border-rl-purple/40'
                      } ${isSigned ? 'cursor-default' : 'cursor-pointer'}`}
                    >
                      <span className={`mt-0.5 w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 ${
                        checked ? 'bg-rl-green border-rl-green' : 'border-rl-border'
                      }`}>
                        {checked && <CheckCircle2 className="w-3 h-3 text-white" />}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-rl-text">{a.title || a.text || a.description || '—'}</p>
                        {(a.lado || a.owner || a.due_date || a.dueDate) && (
                          <p className="text-2xs text-rl-muted mt-1">
                            {a.lado && <span className="font-semibold">{t(`atas.lados.${a.lado}`)}{(a.owner || a.due_date || a.dueDate) && ' · '}</span>}
                            {a.owner && <span>{t('ataPublica.responsavel')} <strong>{a.owner}</strong></span>}
                            {a.owner && (a.due_date || a.dueDate) && <span> · </span>}
                            {(a.due_date || a.dueDate) && <span>{t('ataPublica.prazo', { data: fmtDateBR(a.due_date || a.dueDate) })}</span>}
                          </p>
                        )}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {/* Notas livres */}
        {minute.notes && minute.notes.trim() && (
          <div className="glass-card p-5">
            <h3 className="text-2xs uppercase tracking-wider font-bold text-rl-muted mb-2">
              {t('ataPublica.observacoes')}
            </h3>
            <p className="text-sm text-rl-text whitespace-pre-wrap leading-relaxed">{minute.notes}</p>
          </div>
        )}

        {/* Assinaturas internas (read-only pro cliente) */}
        {(internalSigs.account_manager || internalSigs.trafego) && (
          <div className="glass-card p-5 space-y-3">
            <h3 className="text-2xs uppercase tracking-wider font-bold text-rl-muted">
              {t('ataPublica.assinaturasAgencia')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { id: 'account_manager', label: t('atas.papeis.account_manager'), color: corToken('purple') },
                { id: 'trafego',         label: t('atas.papeis.trafego'), color: corToken('blue') },
              ].map((r) => {
                const sig = internalSigs[r.id]
                return (
                  <div
                    key={r.id}
                    className={`rounded-xl border p-3 ${
                      sig ? 'bg-rl-green/5 border-rl-green/30' : 'bg-rl-surface/40 border-rl-border'
                    }`}
                  >
                    <p className="text-2xs font-bold uppercase tracking-wider mb-1" style={{ color: r.color }}>
                      {r.label}
                    </p>
                    {sig ? (
                      <>
                        <p className="text-sm font-black text-rl-text leading-tight">{sig.name}</p>
                        <p className="text-2xs text-rl-muted mt-0.5">{fmtDateTimeBR(sig.signedAt)}</p>
                      </>
                    ) : (
                      <p className="text-xs text-rl-muted italic">{t('ataPublica.pendente')}</p>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Assinatura */}
        <div className="glass-card p-6 space-y-4 border-2 border-rl-purple/30">
          <div className="flex items-center gap-2">
            {isSigned
              ? <Lock className="w-4 h-4 text-rl-green" />
              : <PenLine className="w-4 h-4 text-rl-purple" />
            }
            <h3 className="text-base font-black text-rl-text">
              {isSigned ? t('ataPublica.ataAssinada') : t('ataPublica.suaAssinatura')}
            </h3>
          </div>

          {isSigned ? (
            <div className="rounded-xl bg-rl-green/5 border border-rl-green/30 p-4">
              <p className="text-2xs uppercase tracking-wider font-bold text-rl-muted mb-1">
                {t('ataPublica.assinadaPor')}
              </p>
              <p className="text-lg font-black text-rl-text">{minute.client_signature.name}</p>
              <p className="text-xs text-rl-muted mt-1">
                {t('ataPublica.em', { data: fmtDateTimeBR(minute.client_signature.signedAt) })}
              </p>
            </div>
          ) : (
            <>
              <p className="text-xs text-rl-muted leading-relaxed">
                {t('ataPublica.confirmeTexto')}
              </p>
              <div>
                <label className="text-xs font-bold text-rl-text uppercase tracking-wide mb-1 block">
                  {t('ataPublica.seuNome')}
                </label>
                <input
                  type="text"
                  value={signName}
                  onChange={(e) => setSignName(e.target.value)}
                  placeholder={t('ataPublica.nomePlaceholder')}
                  className="input-field w-full"
                />
              </div>
              {signError && (
                <div className="flex items-center gap-2 text-xs text-rl-red">
                  <AlertTriangle className="w-3.5 h-3.5" /> {signError}
                </div>
              )}
              <button
                onClick={handleSign}
                disabled={signing || !allChecked || !signName.trim()}
                className="btn-primary btn-lg w-full"
              >
                {signing
                  ? <><Loader2 className="w-4 h-4 animate-spin" /> {t('ataPublica.assinando')}</>
                  : <><PenLine className="w-4 h-4" /> {t('ataPublica.assinar')}</>
                }
              </button>
              {!allChecked && totalItems > 0 && (
                <p className="text-2xs text-rl-muted text-center">
                  {t('ataPublica.faltam', { count: totalItems - checkedItems })}
                </p>
              )}
            </>
          )}
        </div>

        {/* Rodapé */}
        <div className="pt-2 pb-8 text-center">
          <p className="text-xs text-rl-muted/70">Revenue Lab © {new Date().getFullYear()}</p>
        </div>
      </div>
    </div>
  )
}

// ─── Números do período ────────────────────────────────────────────────────
function RetratoPublico({ retrato }) {
  const { t } = useI18n()
  const acima = retrato.cpl != null && retrato.cplMeta != null && retrato.cpl > retrato.cplMeta
  const itens = [
    [t('atas.retrato.investimento'), fmtCurrency(retrato.investimento)],
    [t('atas.retrato.conversoes'), fmtNum(retrato.conversoes)],
    [t('atas.retrato.custo'), retrato.cpl != null ? fmtCurrency(retrato.cpl, 2) : '—',
      retrato.cplMeta != null ? t('atas.retrato.meta', { valor: fmtCurrency(retrato.cplMeta, 2) }) : null],
  ]
  return (
    <div className="glass-card p-5 space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <h3 className="text-sm font-black text-rl-text">{t('atas.retrato.titulo')}</h3>
        <span className="text-2xs text-rl-muted">{t('atas.retrato.periodo', { de: fmtDateBR(retrato.de), ate: fmtDateBR(retrato.ate) })}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {itens.map(([rotulo, valor, sub], i) => (
          <div key={rotulo} className="rounded-xl border border-rl-border bg-rl-surface/40 p-3">
            <p className="text-2xs font-bold uppercase tracking-wider text-rl-muted">{rotulo}</p>
            <p className={`text-lg font-black leading-tight mt-1 ${i === 2 && acima ? 'text-rl-red' : 'text-rl-text'}`}>{valor}</p>
            {sub && <p className="text-2xs text-rl-muted mt-0.5">{sub}</p>}
          </div>
        ))}
      </div>
    </div>
  )
}

// ─── Card de seção ─────────────────────────────────────────────────────────
function SectionCard({ index, title, content, checked, onToggle, disabled }) {
  const { t } = useI18n()
  return (
    <div
      className={`glass-card p-5 transition-all ${
        checked ? 'border-rl-green/40 bg-rl-green/5' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-2xs font-bold uppercase tracking-wider text-rl-muted">
            #{index}
          </span>
          <h3 className="text-base font-black text-rl-text leading-tight">{title}</h3>
        </div>
        <button
          type="button"
          onClick={onToggle}
          disabled={disabled}
          className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border transition-all whitespace-nowrap ${
            checked
              ? 'bg-rl-green/10 border-rl-green/30 text-rl-green'
              : 'bg-rl-card border-rl-border text-rl-muted hover:border-rl-purple/40 hover:text-rl-purple'
          } ${disabled ? 'cursor-default' : 'cursor-pointer'}`}
        >
          {checked
            ? <><CheckCircle2 className="w-3.5 h-3.5" /> {t('ataPublica.ciente')}</>
            : <span>{t('ataPublica.marcarCiente')}</span>
          }
        </button>
      </div>
      <div className="text-sm text-rl-text whitespace-pre-wrap leading-relaxed">{content}</div>
    </div>
  )
}
