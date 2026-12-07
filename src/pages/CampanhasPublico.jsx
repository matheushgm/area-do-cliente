import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  CalendarDays, Loader2, AlertTriangle, TrendingUp, Megaphone, Building2,
} from 'lucide-react'
import {
  fmtBRL, STAGE_KEYS, STAGE_META,
  getDaysBetween, getPeriodLabel, formatCampaignPeriod,
  impostoMetaDe, midiaMeta,
} from '../components/CampaignPlanner/campaignHelpers'
import { useI18n, idiomaAtual, t as tFora } from '../i18n'

// Reproduz o cálculo do módulo interno (CampaignPlanner.jsx → `derived`):
// canal = disponível × %canal (no Meta, ÷ (1 + imposto do plano)) → etapa × %etapa →
// campanha × %campanha.
function deriveStageList(stages, parentMonthly, daysLeft) {
  return STAGE_KEYS.map((key) => {
    const st    = stages?.[key] || { percentage: 0, campaigns: [] }
    const stMon = parentMonthly * (st.percentage / 100)
    return {
      key,
      percentage: st.percentage || 0,
      monthly:    stMon,
      daily:      stMon / daysLeft,
      campaigns: (st.campaigns || []).map((c) => {
        const cMon         = stMon * (c.percentage / 100)
        const hasOwnPeriod = !!(c.startDate && c.endDate)
        const ownDays      = hasOwnPeriod ? getDaysBetween(c.startDate, c.endDate) : null
        return {
          ...c,
          monthly: cMon,
          daily:   hasOwnPeriod ? cMon / ownDays : cMon / daysLeft,
          period:  formatCampaignPeriod(c.startDate, c.endDate),
        }
      }),
    }
  })
}

function deriveChannels(channels, budgetDisponivel, daysLeft, impostoMeta) {
  return channels.map((ch) => {
    const isMeta       = ch.name === 'Meta Ads'
    const chBruto      = budgetDisponivel * (ch.percentage / 100)
    const chEfetivo    = isMeta ? midiaMeta(chBruto, impostoMeta) : chBruto
    // Canal repartido por conta de anúncio: o funil fica dentro de cada conta.
    const adAccounts = (ch.adAccounts || []).map((ac) => {
      const acMon = chEfetivo * ((ac.percentage || 0) / 100)
      return {
        ...ac,
        monthly: acMon,
        daily:   acMon / daysLeft,
        stages:  deriveStageList(ac.stages, acMon, daysLeft),
      }
    })
    return {
      ...ch,
      isMeta,
      impostoMeta,
      monthlyBruto: chBruto,
      monthly:      chEfetivo,
      daily:        chEfetivo / daysLeft,
      stages:       deriveStageList(ch.stages, chEfetivo, daysLeft),
      adAccounts,
    }
  })
}

export default function CampanhasPublico() {
  const { token } = useParams()
  const { t, lang } = useI18n()
  const [loading, setLoading] = useState(true)
  const [error,   setError]   = useState(null)
  const [company, setCompany] = useState('')
  const [plan,    setPlan]    = useState(null)

  useEffect(() => {
    async function load() {
      try {
        const res  = await fetch(`/api/campanhas-public?token=${encodeURIComponent(token)}`, { headers: { 'X-Idioma': idiomaAtual() } })
        const body = await res.json()
        if (!res.ok) throw new Error(body.error || tFora('campanhasPublico.erroCarregar'))
        setCompany(body.companyName || '')
        setPlan(body.plan || null)
      } catch (e) {
        setError(e.message)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [token])

  const daysLeft   = useMemo(
    () => getDaysBetween(plan?.startDate, plan?.endDate),
    [plan?.startDate, plan?.endDate]
  )
  const periodLabel = useMemo(
    () => getPeriodLabel(plan?.startDate, plan?.endDate),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `lang`: o rótulo sai no idioma atual
    [plan?.startDate, plan?.endDate, lang]
  )

  if (loading) {
    return (
      <div className="min-h-screen bg-rl-bg flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-8 h-8 text-rl-green animate-spin" />
          <p className="text-rl-muted text-sm">{t('comum.carregando')}</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-rl-bg flex items-center justify-center p-6">
        <div className="glass-card p-8 max-w-md w-full text-center space-y-4">
          <AlertTriangle className="w-10 h-10 text-red-400 mx-auto" />
          <h2 className="text-lg font-bold text-rl-text">{t('campanhasPublico.linkInvalido')}</h2>
          <p className="text-sm text-rl-muted">{error}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-rl-bg">
      {/* Header */}
      {/* Tokens rl-* (não bg-white) — o tema tem modo claro e escuro. */}
      <div className="border-b border-rl-border bg-rl-card/85 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rl-green/10 flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5 text-rl-green" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-rl-muted font-bold">
                {t('campanhasPublico.cabecalho')}
              </p>
              <h1 className="text-base font-black text-rl-text leading-tight truncate">{company}</h1>
            </div>
          </div>
          {plan && (
            <div className="text-right shrink-0">
              <span className="inline-flex items-center gap-1.5 bg-rl-green/10 border border-rl-green/20 px-2.5 py-0.5 rounded-full text-[11px] font-semibold text-rl-green">
                {periodLabel}
              </span>
              <p className="text-[10px] text-rl-muted mt-1">
                {t('comum.dias', { count: daysLeft })}
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
        <CampanhasView plan={plan} />

        <div className="pt-2 pb-8 text-center">
          <p className="text-xs text-rl-muted">
            {t('campanhasPublico.somenteLeitura')}
          </p>
          <p className="text-xs text-rl-muted/60 mt-1">Revenue Lab © {new Date().getFullYear()}</p>
        </div>
      </div>
    </div>
  )
}

// ─── Corpo reutilizável (também usado pelo portal /portal/:projectId) ────────
export function CampanhasView({ plan }) {
  const { t } = useI18n()
  const accounts = plan?.accounts || []
  const daysLeft = getDaysBetween(plan?.startDate, plan?.endDate)
  if (!plan || accounts.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-rl-border bg-rl-surface/30 py-12 px-6 text-center space-y-2">
        <Megaphone className="w-8 h-8 text-rl-muted/40 mx-auto" />
        <p className="text-sm font-semibold text-rl-text">
          {t('campanhasPublico.vazio')}
        </p>
        <p className="text-xs text-rl-muted">
          {t('campanhasPublico.vazioTexto')}
        </p>
      </div>
    )
  }
  return (
    <>
      {accounts.map((acc, i) => (
        <AccountSection
          key={acc.id || i}
          account={acc}
          daysLeft={daysLeft}
          impostoMeta={impostoMetaDe(plan)}
          showName={accounts.length > 1 || !!acc.name}
        />
      ))}
    </>
  )
}

// ─── Conta ───────────────────────────────────────────────────────────────────
function AccountSection({ account, daysLeft, showName, impostoMeta }) {
  const { t, lang } = useI18n()
  const disponivel = Math.max(0, (account.orcamentoTotal || 0) - (account.valorJaUsado || 0))
  const derived    = useMemo(
    () => deriveChannels(account.channels || [], disponivel, daysLeft, impostoMeta),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `lang`: o período da campanha sai no idioma atual
    [account.channels, disponivel, daysLeft, impostoMeta, lang]
  )

  return (
    <div className="space-y-4">
      {showName && (
        <h2 className="text-sm font-black text-rl-text uppercase tracking-wider">
          {account.name || t('campanhasPublico.contaPrincipal')}
        </h2>
      )}

      {/* Resumo do orçamento */}
      <div className="glass-card p-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <BudgetCell label={t('campanhasPublico.orcamentoTotal')} value={account.orcamentoTotal} />
          <BudgetCell label={t('campanhasPublico.jaUtilizado')} value={account.valorJaUsado} />
          <BudgetCell
            label={t('campanhasPublico.disponivel')}
            value={disponivel}
            highlight
            hint={`${fmtBRL(account.orcamentoTotal)} − ${fmtBRL(account.valorJaUsado)}`}
          />
        </div>
      </div>

      {/* Canais */}
      {derived.length === 0 ? (
        <div className="rounded-xl border border-dashed border-rl-border bg-rl-surface/30 py-8 px-6 text-center">
          <p className="text-sm text-rl-muted">{t('campanhasPublico.semCanal')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {derived.map((ch) => <ChannelCard key={ch.id} channel={ch} />)}
        </div>
      )}
    </div>
  )
}

function BudgetCell({ label, value, highlight, hint }) {
  return (
    <div className={highlight ? 'rounded-xl bg-rl-surface border border-rl-border px-4 py-3' : 'px-1 py-3'}>
      <p className="text-xs text-rl-muted">{label}</p>
      <p className={`font-bold ${highlight ? 'text-lg text-rl-green' : 'text-lg text-rl-text'}`}>
        {fmtBRL(value || 0)}
      </p>
      {hint && <p className="text-[10px] text-rl-muted/60 mt-0.5">{hint}</p>}
    </div>
  )
}

// ─── Canal ───────────────────────────────────────────────────────────────────
// Etapas zeradas e sem campanha não interessam ao cliente — só poluem.
const visibleStages = (stages) => stages.filter((st) => st.percentage > 0 || st.campaigns.length > 0)

function ChannelCard({ channel }) {
  const { t, locale } = useI18n()
  const adAccounts = channel.adAccounts || []
  const stages     = visibleStages(channel.stages)

  return (
    <div className="glass-card overflow-hidden">
      {/* Cabeçalho do canal */}
      <div className="flex items-center gap-3 flex-wrap px-4 py-3 bg-rl-surface/50">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <TrendingUp className="w-4 h-4 text-rl-purple shrink-0" />
          <p className="text-sm font-bold text-rl-text truncate">{channel.name}</p>
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rl-purple/10 border border-rl-purple/20 text-rl-purple shrink-0">
            {channel.percentage}%
          </span>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          {channel.isMeta && (
            <div className="text-right hidden sm:block">
              <p className="text-[10px] text-rl-muted leading-tight">{t('campanhasPublico.bruto')}</p>
              <p className="text-xs font-semibold text-rl-muted line-through">
                {fmtBRL(channel.monthlyBruto)}
              </p>
            </div>
          )}
          <div className="text-right">
            <p className="text-[10px] text-rl-muted leading-tight">{t('campanhasPublico.noPeriodo')}</p>
            <p className="text-sm font-bold text-rl-text">{fmtBRL(channel.monthly)}</p>
            {channel.isMeta && <p className="text-[10px] text-rl-gold">{t('campanhasPublico.impostos', { pct: Number(channel.impostoMeta || 0).toLocaleString(locale, { maximumFractionDigits: 2 }) })}</p>}
          </div>
          <div className="text-right hidden sm:block">
            <p className="text-[10px] text-rl-muted leading-tight">{t('campanhasPublico.diario')}</p>
            <p className="text-sm font-bold text-rl-text">{fmtBRL(channel.daily)}</p>
          </div>
        </div>
      </div>

      {/* Contas de anúncio (quando o canal é repartido) ou o funil direto */}
      <div className="p-4 space-y-2">
        {adAccounts.length > 0 ? (
          adAccounts.map((ac) => <AdAccountBlock key={ac.id} account={ac} />)
        ) : stages.length === 0 ? (
          <p className="text-xs text-rl-muted text-center py-2">
            {t('campanhasPublico.semFunilCanal')}
          </p>
        ) : (
          stages.map((st) => <StageBlock key={st.key} stage={st} />)
        )}
      </div>
    </div>
  )
}

// ─── Conta de anúncio dentro do canal ────────────────────────────────────────
function AdAccountBlock({ account }) {
  const { t } = useI18n()
  const stages = visibleStages(account.stages)

  return (
    <div className="rounded-xl border border-rl-border bg-rl-surface/40 overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <Building2 className="w-3.5 h-3.5 text-rl-muted shrink-0" />
          <p className="text-xs font-bold text-rl-text truncate">
            {account.name || t('campanhasPublico.contaAnuncio')}
          </p>
          <span className="text-[10px] font-semibold text-rl-muted shrink-0">
            {t('campanhasPublico.pctCanal', { pct: account.percentage })}
          </span>
        </div>
        <div className="flex items-center gap-4 shrink-0 text-right">
          <div>
            <p className="text-[10px] text-rl-muted leading-tight">{t('campanhasPublico.noPeriodo')}</p>
            <p className="text-xs font-bold text-rl-text">{fmtBRL(account.monthly)}</p>
          </div>
          <div className="hidden sm:block">
            <p className="text-[10px] text-rl-muted leading-tight">{t('campanhasPublico.diario')}</p>
            <p className="text-xs font-bold text-rl-text">{fmtBRL(account.daily)}</p>
          </div>
        </div>
      </div>

      <div className="px-3 pb-3 pt-1 space-y-2 border-t border-rl-border/60">
        {stages.length === 0 ? (
          <p className="text-xs text-rl-muted text-center py-2">
            {t('campanhasPublico.semFunilConta')}
          </p>
        ) : (
          stages.map((st) => <StageBlock key={st.key} stage={st} />)
        )}
      </div>
    </div>
  )
}

// ─── Etapa do funil ──────────────────────────────────────────────────────────
function StageBlock({ stage }) {
  const { t } = useI18n()
  const meta = STAGE_META[stage.key]

  return (
    <div className={`rounded-xl border ${meta.borderClass} ${meta.bgClass} overflow-hidden`}>
      <div className="flex items-center justify-between gap-3 px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <p className={`text-xs font-bold ${meta.colorClass}`}>{meta.label}</p>
          <span className={`text-[10px] font-semibold ${meta.colorClass} opacity-80`}>
            {stage.percentage}%
          </span>
        </div>
        <div className="flex items-center gap-4 shrink-0 text-right">
          <div>
            <p className="text-[10px] text-rl-muted leading-tight">{t('campanhasPublico.noPeriodo')}</p>
            <p className="text-xs font-bold text-rl-text">{fmtBRL(stage.monthly)}</p>
          </div>
          <div className="hidden sm:block">
            <p className="text-[10px] text-rl-muted leading-tight">{t('campanhasPublico.diario')}</p>
            <p className="text-xs font-bold text-rl-text">{fmtBRL(stage.daily)}</p>
          </div>
        </div>
      </div>

      {stage.campaigns.length > 0 && (
        <div className="bg-rl-card/60 border-t border-rl-border/60 divide-y divide-rl-border/40">
          {stage.campaigns.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-rl-text truncate">
                  {c.name || t('campanhasPublico.semNome')}
                </p>
                <p className="text-[10px] text-rl-muted mt-0.5">
                  {t('campanhasPublico.pctEtapa', { pct: c.percentage })}
                  {c.period && <span className="ml-2 text-rl-muted/70">{c.period}</span>}
                </p>
              </div>
              <div className="flex items-center gap-4 shrink-0 text-right">
                <div>
                  <p className="text-[10px] text-rl-muted leading-tight">{t('campanhasPublico.noPeriodo')}</p>
                  <p className="text-xs font-bold text-rl-text">{fmtBRL(c.monthly)}</p>
                </div>
                <div className="hidden sm:block">
                  <p className="text-[10px] text-rl-muted leading-tight">{t('campanhasPublico.diario')}</p>
                  <p className="text-xs font-bold text-rl-text">{fmtBRL(c.daily)}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
