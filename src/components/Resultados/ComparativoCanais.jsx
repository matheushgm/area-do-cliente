// Painel "Meta Ads × Google Ads" — gasto, conversões e custo por conversão de
// cada canal no MÊS selecionado, usando as contas de anúncio vinculadas ao
// projeto (mesma fonte do dashboard de tráfego: dash_insights via /api).
//
// Um card por canal + uma barra de participação no investimento + uma frase
// de leitura (qual canal converte mais barato). Sem tabelas de comparação
// redundantes com o que os cards já mostram.

import { Lightbulb } from 'lucide-react'
import { CFG, num, fmtDate, inRange } from '../../lib/dashboardData'
import { fmtMoney, getDaysInMonth } from './resultadosHelpers'
import { useI18n, localeAtual } from '../../i18n'

const fmtInt = n => Number(n || 0).toLocaleString(localeAtual())

const CHANNELS = [
  { id: 'meta',   label: 'Meta Ads',   icon: '📱', textCls: 'text-rl-blue',   barCls: 'bg-rl-blue' },
  // rl-purple e rl-blue são quase a mesma cor no tema — o Google usa cyan para
  // que as duas séries fiquem distinguíveis lado a lado.
  { id: 'google', label: 'Google Ads', icon: '🔍', textCls: 'text-rl-cyan',   barCls: 'bg-rl-cyan' },
]

// Gasto e conversões de um canal, restrito às contas do projeto e ao intervalo.
// As colunas de conversão diferem por canal — espelha CFG/channelSummary do
// dashboard de tráfego.
function channelTotals(rows, channel, names, from, to) {
  const { accountKey, dateKey } = CFG[channel]
  return (rows || []).reduce((a, r) => {
    if (!names.has(r[accountKey]?.trim())) return a
    if (!inRange(fmtDate(r[dateKey]), from, to)) return a
    if (channel === 'meta') {
      a.spend += num(r['Valor investido'])
      a.conv  += num(r['Número de conversas iniciadas no Whatsapp']) + num(r['Leads']) + num(r['Número de vendas'])
    } else {
      a.spend += num(r['Gasto'])
      a.conv  += num(r['Conversões'])
    }
    return a
  }, { spend: 0, conv: 0 })
}

function ChannelCard({ ch, data, bestCpa }) {
  const { t } = useI18n()
  const cpa = data.conv > 0 && data.spend > 0 ? data.spend / data.conv : 0
  const isBest = cpa > 0 && bestCpa > 0 && cpa === bestCpa

  return (
    <div className="rounded-xl border border-rl-border bg-rl-surface/40 p-4">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className={`text-sm font-bold flex items-center gap-1.5 ${ch.textCls}`}>
          <span>{ch.icon}</span> {ch.label}
        </span>
        {isBest && (
          <span className="text-xs font-bold text-rl-green bg-rl-green/10 px-2 py-0.5 rounded-full shrink-0">
            {t('resultados.canais.melhorCusto')}
          </span>
        )}
      </div>

      {data.spend > 0 || data.conv > 0 ? (
        <div className="grid grid-cols-3 gap-3">
          <div>
            <div className="text-xs text-rl-muted uppercase tracking-wider">{t('resultados.canais.gasto')}</div>
            <div className="text-base font-bold text-rl-text leading-tight mt-0.5">{fmtMoney(data.spend)}</div>
          </div>
          <div>
            <div className="text-xs text-rl-muted uppercase tracking-wider">{t('resultados.canais.conversoes')}</div>
            <div className={`text-base font-bold leading-tight mt-0.5 ${ch.textCls}`}>{fmtInt(data.conv)}</div>
          </div>
          <div>
            <div className="text-xs text-rl-muted uppercase tracking-wider">{t('resultados.canais.custoConv')}</div>
            <div className="text-base font-bold text-rl-gold leading-tight mt-0.5">
              {cpa > 0 ? fmtMoney(cpa) : '—'}
            </div>
          </div>
        </div>
      ) : (
        <p className="text-xs text-rl-muted py-1">{t('resultados.canais.semInvestimento')}</p>
      )}
    </div>
  )
}

// Barra dividida por canal (Meta | Google), com rótulo à esquerda.
// Rótulos: o lado do Google deriva do Meta arredondado (soma sempre 100) e um
// canal ativo nunca aparece como "0" — vira "<1" (nem some da barra: minWidth).
function RatioBar({ label, metaPct }) {
  const googlePct = 100 - metaPct
  const mR = Math.round(metaPct)
  let mLabel, gLabel
  if (metaPct > 0 && mR === 0)        { mLabel = '<1';  gLabel = '>99' }
  else if (metaPct < 100 && mR === 100) { mLabel = '>99'; gLabel = '<1' }
  else                                 { mLabel = String(mR); gLabel = String(100 - mR) }

  return (
    <div className="flex items-center gap-2.5">
      <span className="text-xs text-rl-muted uppercase tracking-wider w-10 shrink-0">{label}</span>
      <div className="h-2 rounded-full overflow-hidden flex bg-rl-border/40 flex-1">
        {metaPct   > 0 && <div style={{ width: `${metaPct}%`,   minWidth: 3 }} className="bg-rl-blue" />}
        {googlePct > 0 && <div style={{ width: `${googlePct}%`, minWidth: 3 }} className="bg-rl-cyan" />}
      </div>
      <span className="text-xs font-semibold w-16 text-right shrink-0 tabular-nums">
        <span className="text-rl-blue">{mLabel}</span>
        <span className="text-rl-muted"> / </span>
        <span className="text-rl-cyan">{gLabel}</span>
      </span>
    </div>
  )
}

// Participação atual na verba. A "proporção de ouro" (divisão ideal + quanto mover de um canal para o
// outro) saiu em 23/12/2026: o cliente vê esta tela no portal e a conta era uma extrapolação.
function SplitBar({ data, totalSpend }) {
  const { t } = useI18n()
  const metaPct = totalSpend > 0 ? (data.meta.spend / totalSpend) * 100 : 0
  return (
    <div className="mt-4 mb-4">
      <div className="text-xs text-rl-muted uppercase tracking-wider mb-1.5">{t('resultados.canais.participacao')}</div>
      <RatioBar label={t('resultados.canais.hoje')} metaPct={metaPct} />
    </div>
  )
}

// Uma frase só com a leitura do mês: qual canal converteu mais barato. Só o fato, sem recomendar verba.
function Insight({ data }) {
  const { t } = useI18n()
  const mHas = data.meta.conv > 0
  const gHas = data.google.conv > 0

  let text
  if (mHas && gHas) {
    // Os dois converteram mas algum sem gasto no mês: o custo não é comparável, melhor ficar calado.
    if (!(data.meta.spend > 0 && data.google.spend > 0)) return null
    const mCpa = data.meta.spend / data.meta.conv
    const gCpa = data.google.spend / data.google.conv
    const cheaperIsMeta = mCpa <= gCpa
    const cheaper   = cheaperIsMeta ? 'Meta Ads' : 'Google Ads'
    const expensive = cheaperIsMeta ? 'Google Ads' : 'Meta Ads'
    const diff = Math.round((1 - Math.min(mCpa, gCpa) / Math.max(mCpa, gCpa)) * 100)
    text = diff < 5
      ? t('resultados.canais.parecido')
      : t('resultados.canais.maisBarato', { barato: cheaper, diff, caro: expensive })
  } else if (mHas || gHas) {
    text = t('resultados.canais.so', { canal: mHas ? 'Meta Ads' : 'Google Ads' })
  } else {
    return null
  }

  // mt-auto ancora o insight no rodapé quando o card estica para igualar a
  // altura do painel vizinho (Plano vs Realizado).
  return (
    <div className="flex items-start gap-2 mt-auto pt-4 border-t border-rl-border/60">
      <Lightbulb size={14} className="text-rl-gold shrink-0 mt-0.5" />
      <p className="text-xs text-rl-text leading-relaxed">{text}</p>
    </div>
  )
}

export default function ComparativoCanais({ dash, projectId, year, month, monthLabel }) {
  const { raw = {}, accounts = {}, loading, error } = dash || {}
  const { t } = useI18n()

  const names = new Set(
    Object.entries(accounts)
      .filter(([, a]) => a.projectId === projectId)
      .map(([name]) => name),
  )

  const mm   = String(month + 1).padStart(2, '0')
  const from = `${year}-${mm}-01`
  const to   = `${year}-${mm}-${String(getDaysInMonth(year, month)).padStart(2, '0')}`

  const header = (
    <div className="flex items-center justify-between gap-2 mb-3">
      <h4 className="text-sm font-bold text-rl-text">Meta Ads × Google Ads</h4>
      <span className="text-xs text-rl-muted">{monthLabel}</span>
    </div>
  )

  if (loading) {
    return <div className="glass-card p-5 h-full">{header}
      <p className="text-xs text-rl-muted">{t('resultados.canais.carregando')}</p>
    </div>
  }
  if (error) {
    return <div className="glass-card p-5 h-full">{header}
      <p className="text-xs text-rl-red">{t('resultados.canais.erro', { erro: String(error) })}</p>
    </div>
  }
  if (!names.size) {
    return <div className="glass-card p-5 h-full">{header}
      <p className="text-xs text-rl-muted">
        {t('resultados.canais.semContas1')}
        <b className="text-rl-text">{t('resultados.canais.semContas2')}</b>{t('resultados.canais.semContas3')}
      </p>
    </div>
  }

  const data = {
    meta:   channelTotals(raw.meta,   'meta',   names, from, to),
    google: channelTotals(raw.google, 'google', names, from, to),
  }
  const totalSpend = data.meta.spend + data.google.spend

  // Menor custo por conversão entre os canais que de fato rodaram.
  const cpas = CHANNELS
    .map(c => (data[c.id].conv > 0 && data[c.id].spend > 0 ? data[c.id].spend / data[c.id].conv : 0))
    .filter(v => v > 0)
  const bestCpa = cpas.length > 1 ? Math.min(...cpas) : 0

  return (
    <div className="glass-card p-5 h-full flex flex-col">
      {header}

      {totalSpend === 0 ? (
        <p className="text-xs text-rl-muted py-4 text-center border border-dashed border-rl-border rounded-xl">
          {t('resultados.canais.semGasto', { mes: monthLabel })}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {CHANNELS.map(ch => (
              <ChannelCard key={ch.id} ch={ch} data={data[ch.id]} bestCpa={bestCpa} />
            ))}
          </div>

          <SplitBar data={data} totalSpend={totalSpend} />
          <Insight data={data} />
        </>
      )}
    </div>
  )
}
