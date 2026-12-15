import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  FileText, Calendar, Video, Users, ExternalLink, Loader2, AlertTriangle,
  ChevronRight,
} from 'lucide-react'
import { useI18n, idiomaAtual, localeAtual, t as tFora } from '../i18n'
import { fmtCurrency, fmtNum } from '../lib/utils'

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

export default function MeetingMinutePublico() {
  const { token } = useParams()
  const { t } = useI18n()
  const [loading, setLoading]     = useState(true)
  const [error,   setError]       = useState(null)
  const [minute,  setMinute]      = useState(null)
  const [company, setCompany]     = useState('')

  // ── Load ───────────────────────────────────────────────────────────────
  useEffect(() => {
    async function load() {
      try {
        const res  = await fetch(`/api/meeting-minute?token=${encodeURIComponent(token)}`, { headers: { 'X-Idioma': idiomaAtual() } })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || tFora('ataPublica.erroCarregar'))
        setMinute(data.minute || null)
        setCompany(data.companyName || '')
      } catch (e) {
        setError(e.message)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [token])

  const template = minute?.template || {}
  const actions  = Array.isArray(minute?.next_actions) ? minute.next_actions : []
  const attendees = Array.isArray(minute?.attendees) ? minute.attendees : []

  // Quais seções existem no template (preenchidas)
  const filledSections = useMemo(
    () => TEMPLATE_SECTIONS.filter((s) => (template[s.id] || '').trim()),
    [template]
  )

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
      <div className="border-b border-rl-border bg-rl-bg/95 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <p className="text-2xs uppercase tracking-wider text-rl-muted font-bold">
              {t('ataPublica.cabecalho')}
            </p>
            <h1 className="text-base font-black text-rl-text leading-tight">
              {company}
            </h1>
          </div>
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
        </div>

        {/* Seções */}
        {filledSections.map((s) => (
          <div key={s.id} className="glass-card p-5">
            <h3 className="text-base font-black text-rl-text leading-tight mb-3">{t(`atas.secoes.${s.id}.titulo`)}</h3>
            <div className="text-sm text-rl-text whitespace-pre-wrap leading-relaxed">{template[s.id]}</div>
          </div>
        ))}

        {/* Números do período (retrato gravado ao salvar a ata) */}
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
              {actions.map((a) => (
                <li key={a.id} className="p-3 rounded-xl border border-rl-border bg-rl-card">
                  <p className="text-sm text-rl-text">{a.title || a.text || a.description || '—'}</p>
                  {(a.lado || a.owner || a.due_date || a.dueDate) && (
                    <p className="text-2xs text-rl-muted mt-1">
                      {a.lado && <span className="font-semibold">{t(`atas.lados.${a.lado}`)}{(a.owner || a.due_date || a.dueDate) && ' · '}</span>}
                      {a.owner && <span>{t('ataPublica.responsavel')} <strong>{a.owner}</strong></span>}
                      {a.owner && (a.due_date || a.dueDate) && <span> · </span>}
                      {(a.due_date || a.dueDate) && <span>{t('ataPublica.prazo', { data: fmtDateBR(a.due_date || a.dueDate) })}</span>}
                    </p>
                  )}
                </li>
              ))}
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
