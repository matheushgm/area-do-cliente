import { fmtCurrency, todayISO } from '../../lib/utils'
import { t, localeAtual } from '../../i18n'
export const CHANNEL_OPTIONS = ['Meta Ads', 'Google Ads', 'LinkedIn Ads', 'TikTok Ads', 'YouTube Ads']

export const STAGE_KEYS = ['topo', 'meio', 'fundo']

// Identidade de cada canal no planejador: logo (quando existe no viewer) e a cor
// da faixa lateral do cartão e da barra de distribuição. É o que separa Meta de
// Google à primeira vista; antes os cartões eram iguais e só o select mudava.
export const CHANNEL_STYLE = {
  'Meta Ads':     { logo: '/dash-teste/vendor/logos/meta.svg',       color: '#0866FF' },
  'Google Ads':   { logo: '/dash-teste/vendor/logos/google-ads.svg', color: '#F9AB00' },
  'LinkedIn Ads': { logo: null, color: '#0A66C2' },
  'TikTok Ads':   { logo: null, color: '#EE1D52' },
  'YouTube Ads':  { logo: null, color: '#FF0000' },
}
// Colunas compartilhadas por etapa e campanha na FunnelTable: nome · % · valor · por dia · ações.
// No celular o nome (FUNNEL_NAME) ocupa a linha de cima e % · valor · ações ficam
// embaixo; a coluna "por dia" some (o valor do período continua).
export const FUNNEL_GRID =
  'grid items-center gap-x-2 gap-y-1 grid-cols-[72px_minmax(0,1fr)_56px] sm:grid-cols-[minmax(0,1fr)_76px_124px_96px_60px]'
export const FUNNEL_NAME = 'col-span-3 sm:col-span-1'

export const channelStyle = (name) => CHANNEL_STYLE[name] || { logo: null, color: '#64748B' }

// label/short são getters: saem no idioma atual na hora da leitura.
export const STAGE_META = {
  topo:  { get label() { return t('campanhas.etapa.topo') },  get short() { return t('campanhas.etapa.topoCurto') },  colorClass: 'text-rl-cyan',   bgClass: 'bg-rl-cyan/10',   borderClass: 'border-rl-cyan/20',   dotClass: 'bg-rl-cyan'   },
  meio:  { get label() { return t('campanhas.etapa.meio') },  get short() { return t('campanhas.etapa.meioCurto') },  colorClass: 'text-rl-purple', bgClass: 'bg-rl-purple/10', borderClass: 'border-rl-purple/20', dotClass: 'bg-rl-purple' },
  fundo: { get label() { return t('campanhas.etapa.fundo') }, get short() { return t('campanhas.etapa.fundoCurto') }, colorClass: 'text-rl-green',  bgClass: 'bg-rl-green/10',  borderClass: 'border-rl-green/20',  dotClass: 'bg-rl-green'  },
}

export function getDaysLeft() {
  const today   = new Date()
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0)
  return Math.max(lastDay.getDate() - today.getDate() + 1, 1)
}

export function getMonthLabel() {
  return new Date()
    .toLocaleDateString(localeAtual(), { month: 'long', year: 'numeric' })
    .replace(/^./, (c) => c.toUpperCase())
}

// Último dia do mês corrente em formato ISO yyyy-mm-dd (default da data final).
export function defaultEndDateISO() {
  const today   = new Date()
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0)
  const yyyy = lastDay.getFullYear()
  const mm   = String(lastDay.getMonth() + 1).padStart(2, '0')
  const dd   = String(lastDay.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

// Hoje em ISO yyyy-mm-dd (mín. permitido para a data final).
export { todayISO }

// Dias entre data de início e data final, inclusive (mín. 1). Se startISO for
// passado, conta a partir de hoje (não vamos espalhar orçamento em dias já
// vencidos). Se for futuro, conta a partir do startISO.
export function getDaysBetween(startISO, endISO) {
  if (!endISO) return getDaysLeft()
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const start = startISO ? new Date(startISO + 'T00:00:00') : today
  if (start < today) start.setTime(today.getTime())
  const end = new Date(endISO + 'T00:00:00')
  const diff = Math.round((end.getTime() - start.getTime()) / 86400000) + 1
  return Math.max(diff, 1)
}

// Label (no idioma atual) para o período do planejamento.
// - Se start = hoje e end = último dia do mês corrente → "Maio 2026" (legado)
// - Se start = hoje e end ≠ último dia → "até DD/MM/YYYY"
// - Caso contrário → "DD/MM até DD/MM/YYYY"
export function getPeriodLabel(startDateISO, endDateISO) {
  if (!endDateISO) return getMonthLabel()
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const todayKey = todayISO()
  const isFromToday = !startDateISO || startDateISO === todayKey
  const end = new Date(endDateISO + 'T00:00:00')
  const lastOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0)
  const endIsLastOfMonth =
    end.getFullYear() === lastOfMonth.getFullYear() &&
    end.getMonth() === lastOfMonth.getMonth() &&
    end.getDate() === lastOfMonth.getDate()

  if (isFromToday && endIsLastOfMonth) {
    return end.toLocaleDateString(localeAtual(), { month: 'long', year: 'numeric' })
      .replace(/^./, (c) => c.toUpperCase())
  }
  if (isFromToday) {
    return t('campanhas.periodo.ate', { data: end.toLocaleDateString(localeAtual(), { day: '2-digit', month: '2-digit', year: 'numeric' }) })
  }
  const start = new Date(startDateISO + 'T00:00:00')
  return t('campanhas.periodo.intervalo', {
    inicio: start.toLocaleDateString(localeAtual(), { day: '2-digit', month: '2-digit' }),
    fim: end.toLocaleDateString(localeAtual(), { day: '2-digit', month: '2-digit', year: 'numeric' }),
  })
}

export const fmtBRL = (n) => fmtCurrency(n, 2)

export const uid = () => crypto.randomUUID()

export function makeChannel(name = '') {
  return {
    id: uid(),
    name,
    percentage: 0,
    expanded: true,
    stages: {
      topo:  { percentage: 0, campaigns: [] },
      meio:  { percentage: 0, campaigns: [] },
      fundo: { percentage: 0, campaigns: [] },
    },
  }
}

export function emptyStages() {
  return {
    topo:  { percentage: 0, campaigns: [] },
    meio:  { percentage: 0, campaigns: [] },
    fundo: { percentage: 0, campaigns: [] },
  }
}

// Subdivisão do canal por conta de anúncio. Só existe em cliente com mais de
// uma conta no mesmo canal (ex.: Nacional Kart tem 3 contas no Google Ads);
// nesse caso a verba do canal é repartida entre as contas e cada uma tem o
// funil e as campanhas dela. Canal com uma conta só continua usando
// `channel.stages` direto, sem esse nível.
export function makeAdAccount(name = '') {
  return { id: uid(), name, percentage: 0, expanded: true, stages: emptyStages() }
}

export function stageSum(stages) {
  return STAGE_KEYS.reduce((s, k) => s + (stages?.[k]?.percentage || 0), 0)
}

// Aplica o encadeamento etapa → campanha sobre um valor mensal do "pai" (canal
// ou conta de anúncio). Usado pelo módulo interno e pela página pública.
export function deriveStages(stages, parentMonthly, daysLeft) {
  const out = {}
  STAGE_KEYS.forEach((key) => {
    const st    = stages?.[key] || { percentage: 0, campaigns: [] }
    const stMon = parentMonthly * ((st.percentage || 0) / 100)
    out[key] = {
      ...st,
      campaigns: st.campaigns || [],
      monthly: stMon,
      daily:   stMon / daysLeft,
    }
    out[key].campaigns = (st.campaigns || []).map((c) => {
      const cMon = stMon * ((c.percentage || 0) / 100)
      // Daily da campanha usa período próprio quando ambas as datas estão preenchidas
      const hasOwnPeriod = !!(c.startDate && c.endDate)
      const ownDays      = hasOwnPeriod ? getDaysBetween(c.startDate, c.endDate) : null
      return { ...c, monthly: cMon, daily: hasOwnPeriod ? cMon / ownDays : cMon / daysLeft }
    })
  })
  return out
}

export function makeCampaign() {
  return { id: uid(), name: '', percentage: 0, startDate: null, endDate: null }
}

// Label compacto de período da campanha (ex: "26/05 → 28/05").
export function formatCampaignPeriod(startISO, endISO) {
  if (!startISO || !endISO) return null
  const fmt = (iso) => {
    const d = new Date(iso + 'T00:00:00')
    return d.toLocaleDateString(localeAtual(), { day: '2-digit', month: '2-digit' })
  }
  return `${fmt(startISO)} → ${fmt(endISO)}`
}

// ─── Imposto do Meta ─────────────────────────────────────────────────────────
// O Meta cobra o imposto POR CIMA do que o anúncio gasta: com 13,5%, R$ 100 de
// anúncio viram R$ 113,50 no cartão. O orçamento do planejador é o que sai do
// cartão (anúncio + imposto), então a verba de mídia do Meta é
// orçamento ÷ (1 + imposto). Pedido do Matheus em 07/12/2026: 10 mil de
// orçamento = 10 mil no cartão, não 10 mil de anúncio. A rotina de Checagem de
// orçamento (Escritório) lê o mesmo campo `impostoMeta` do plano.
export const IMPOSTO_META_PADRAO = 13.5

/** % do imposto do Meta gravado no plano (vazio = padrão; 0 é aceito). */
export function impostoMetaDe(plan) {
  const bruto = plan?.impostoMeta
  if (bruto == null || bruto === '') return IMPOSTO_META_PADRAO
  const v = Number(bruto)
  return Number.isFinite(v) && v >= 0 ? v : IMPOSTO_META_PADRAO
}

/** Valor no cartão → verba de anúncio do Meta. */
export const midiaMeta = (cartao, pct) => cartao / (1 + (pct || 0) / 100)

/** Gasto de anúncio do Meta → valor no cartão. */
export const cartaoMeta = (midia, pct) => midia * (1 + (pct || 0) / 100)
