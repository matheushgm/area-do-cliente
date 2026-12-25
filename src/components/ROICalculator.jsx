import { useState, useMemo, useCallback } from 'react'
import { Calculator, Target, DollarSign, Save, BarChart3, TrendingUp, AlertCircle, FileDown, CalendarDays, Clock } from 'lucide-react'
import { getWeekRanges, MONTH_NAMES } from './Resultados/resultadosHelpers'
import { calcularResultadoRoi, orcamentoDoPlano, funilDoRoi, temEtapaPagamento } from '../lib/orcamentoSync'
import { exportROIPDF, exportMetasSemanaisPDF } from '../utils/exportPDF'
import { fmtCurrency, projectCurrency, currencySymbol } from '../lib/utils'
import { AutoSaveIndicator } from '../hooks/useAutoSave.jsx'
import { useApp } from '../context/AppContext'
import VideoGuide from './VideoGuide'
import { useI18n, localeAtual } from '../i18n'
import Tabs from './UI/Tabs'

// ─── Formatters ───────────────────────────────────────────────────────────────
function fmt(n) {
  if (n == null || isNaN(n) || !isFinite(n)) return '—'
  return n.toLocaleString(localeAtual(), { maximumFractionDigits: 0 })
}

// ─── Number input ─────────────────────────────────────────────────────────────
function NumInput({ label, value, onChange, prefix, suffix, hint, min = 0 }) {
  return (
    <div>
      <label className="label-field">{label}</label>
      {hint && <p className="text-xs text-rl-muted mb-1">{hint}</p>}
      <div className="relative">
        {prefix && (
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-rl-muted text-sm pointer-events-none">
            {prefix}
          </span>
        )}
        <input
          type="number"
          min={min}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
          className={`input-field ${prefix ? 'pl-10' : ''} ${suffix ? 'pr-12' : ''}`}
        />
        {suffix && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-rl-muted text-sm pointer-events-none">
            {suffix}
          </span>
        )}
      </div>
    </div>
  )
}

// ─── Aviso da última atualização ─────────────────────────────────────────────
// "há 3 dias" / "3 days ago" no idioma da tela.
function tempoRelativo(iso, locale, t) {
  const seg = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (seg < 60) return t('roi.calc.agora')
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const min = Math.floor(seg / 60), h = Math.floor(seg / 3600), d = Math.floor(seg / 86400)
  if (min < 60) return rtf.format(-min, 'minute')
  if (h < 24)   return rtf.format(-h, 'hour')
  if (d < 60)   return rtf.format(-d, 'day')
  if (d < 365)  return rtf.format(-Math.floor(d / 30), 'month')
  return rtf.format(-Math.floor(d / 365), 'year')
}

function UltimaAtualizacao({ iso }) {
  const { t, locale } = useI18n()
  const valida = iso && !isNaN(new Date(iso).getTime())
  if (!valida) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-rl-border bg-rl-surface px-4 py-2.5 text-xs text-rl-muted">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        {t('roi.calc.semDataAtualizacao')}
      </div>
    )
  }
  const d = new Date(iso)
  const dias = (Date.now() - d.getTime()) / 86400000
  // Mais de 30 dias sem mexer: o aviso fica amarelo para chamar a revisão.
  const antiga = dias > 30
  return (
    <div className={`flex items-center gap-2 flex-wrap rounded-xl border px-4 py-2.5 text-xs ${
      antiga ? 'border-rl-gold/30 bg-rl-gold/10 text-rl-text' : 'border-rl-purple/20 bg-rl-purple/5 text-rl-text'
    }`}>
      <Clock className={`w-3.5 h-3.5 shrink-0 ${antiga ? 'text-rl-gold' : 'text-rl-purple'}`} />
      <span>
        {t('roi.calc.ultimaAtualizacao', {
          data: d.toLocaleDateString(locale),
          hora: d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
        })}
      </span>
      <span className="text-rl-muted">· {tempoRelativo(iso, locale, t)}</span>
      {antiga && <span className="text-rl-muted">· {t('roi.calc.revisar')}</span>}
    </div>
  )
}

// ─── Benchmark data ───────────────────────────────────────────────────────────
const BENCHMARKS = {
  b2c: [
    { label: 'roi.calc.taxas.lead2mql', min: 20, max: 50 },
    { label: 'roi.calc.taxas.mql2sql',  min: 25, max: 40 },
    { label: 'roi.calc.taxas.sql2venda', min: 10, max: 30 },
  ],
  b2b: [
    { label: 'roi.calc.taxas.lead2mql', min: 10, max: 40 },
    { label: 'roi.calc.taxas.mql2sql',  min: 15, max: 40 },
    { label: 'roi.calc.taxas.sql2venda', min: 15, max: 35 },
  ],
}

// ─── ROI Calculator ───────────────────────────────────────────────────────────
// `overrideCalc` + `onPersist` (opcionais) permitem usar este componente
// dentro de um orquestrador de múltiplos cenários (ROIScenariosModule). Quando
// passados, o componente lê o calc do cenário e persiste via onPersist em vez
// de escrever direto em project.roiCalc. Sem eles, comportamento original.
// `sincronizaCampanha`: o Orçamento em Mídia deste cálculo é o mesmo do Planejamento
// de Campanhas (só o 1º cenário; ver src/lib/orcamentoSync.js). Só muda o aviso.
// `atualizadoEm` (ISO, opcional): quando o cálculo foi salvo pela última vez; vira o
// aviso no topo. Editar aqui atualiza o aviso na hora.
export default function ROICalculator({ project, onSave, overrideCalc = undefined, onPersist = undefined, sincronizaCampanha = true, atualizadoEm = null }) {
  const { updateProject } = useApp()
  const { t, lang, locale } = useI18n()
  // Moeda do projeto (USD só para os projetos listados em projectCurrency; o resto segue BRL)
  const moeda        = projectCurrency(project)
  const moedaSimbolo = currencySymbol(moeda)
  const money = (n) => fmtCurrency(n, 0, moeda)
  const [benchmarkType, setBenchmarkType] = useState(null)
  const [activeTab, setActiveTab] = useState('calculadora')
  const [editadoAgora, setEditadoAgora] = useState(null)
  const ultimaAtualizacao = [editadoAgora, atualizadoEm]
    .filter((x) => x && !isNaN(new Date(x).getTime()))
    .sort((a, b) => new Date(b) - new Date(a))[0] || null

  const now = new Date()
  const numSemanas = getWeekRanges(now.getFullYear(), now.getMonth()).length
  const mesAtual   = lang === 'pt' ? MONTH_NAMES[now.getMonth()] : now.toLocaleDateString(locale, { month: 'long' })

  const [calc, setCalc] = useState(() => ({
    // Calculadora nova nasce com o orçamento do Planejamento de Campanhas, se houver.
    mediaOrcamento:  orcamentoDoPlano(project.campaignPlan) || Number(project.mediaBudget) || 5000,
    custoMarketing:  Number(project.managementFee)  || 2000,
    ticketMedio:     Number(project.averageTicket)  || 500,
    qtdCompras:      1,
    margemBruta:     40,
    roiDesejado:     0,
    taxaLead2MQL:    30,
    taxaMQL2SQL:     50,
    taxaSQL2Venda:   20,
    ...((overrideCalc ?? project.roiCalc) || {}),
  }))

  const set = useCallback((field, val) => {
    setEditadoAgora(new Date().toISOString())
    setCalc((prev) => {
      const next = { ...prev, [field]: val }
      // Recompute result synchronously so roiResult stays in sync with roiCalc
      const freshResult = calcularResultadoRoi(next)
      if (onPersist) {
        onPersist(next, freshResult)
      } else {
        updateProject(project.id, { roiCalc: next, ...(freshResult ? { roiResult: freshResult } : {}) })
      }
      return next
    })
  }, [project.id, updateProject, onPersist])

  // Mesma conta que é gravada no roiResult e usada pela view das metas da dashboard.
  const result = useMemo(() => calcularResultadoRoi(calc), [calc])
  const ecom = funilDoRoi(calc) === 'ecommerce'
  // Funil de e-commerce sem "Adicionou pagamento" (migration 183): Clique → Checkout → Compra
  const comPagamento = temEtapaPagamento(calc)

  return (
    <div className="space-y-6">

      <VideoGuide videoId="6oF8IB03pvg" label={t('roi.calc.video')} />

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-xl font-bold text-rl-text flex items-center gap-2">
            <Calculator className="w-5 h-5 text-rl-purple" />
            {t('roi.titulo')}
          </h2>
          <p className="text-sm text-rl-muted mt-0.5">
            {t(ecom ? (comPagamento ? 'roi.calc.subtituloEcom' : 'roi.calc.subtituloEcomSemPagamento') : 'roi.calc.subtitulo')}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <AutoSaveIndicator />
          <button
            onClick={() => activeTab === 'metas'
              ? exportMetasSemanaisPDF(calc, result, project, numSemanas, mesAtual)
              : exportROIPDF(calc, result, project)}
            disabled={!result}
            className="btn-secondary"
            title={activeTab === 'metas' ? t('roi.calc.pdfMetas') : t('roi.calc.pdf')}
          >
            <FileDown className="w-4 h-4" />
            PDF
          </button>
        </div>
      </div>

      <UltimaAtualizacao iso={ultimaAtualizacao} />

      {/* ── Tabs ─────────────────────────────────────────── */}
      <Tabs
        valor={activeTab} onChange={setActiveTab}
        opcoes={[
          { id: 'calculadora', label: t('roi.calc.abas.calculadora'), icon: Calculator },
          { id: 'metas', label: t('roi.calc.abas.metas'), icon: CalendarDays },
        ]}
      />

      {/* ── Metas Semanais Tab ────────────────────────────── */}
      {activeTab === 'metas' && (
        <div className="space-y-5">
          {!result ? (
            <div className="glass-card p-8 text-center">
              <AlertCircle className="w-8 h-8 text-rl-muted/40 mx-auto mb-2" />
              <p className="text-rl-muted text-sm">{t('roi.calc.metasSemResultado')}</p>
            </div>
          ) : (
            <>
              {/* Weeks info */}
              <div className="flex items-center justify-between glass-card px-5 py-3">
                <div className="flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-rl-purple" />
                  <span className="text-sm font-semibold text-rl-text">{mesAtual}</span>
                </div>
                <span className="text-sm font-bold text-rl-purple">{t('roi.calc.semanas', { n: numSemanas })}</span>
              </div>

              {/* Weekly target cards */}
              <div className="grid grid-cols-2 gap-4">
                {(ecom ? [
                  { label: t('roi.calc.cliquesSemana'),    value: Math.ceil(result.cliquesNecessarios   / numSemanas), color: 'rl-purple', bg: 'bg-rl-purple/5', border: 'border-rl-purple/20', icon: '👆' },
                  { label: t('roi.calc.checkoutsSemana'),  value: Math.ceil(result.checkoutsNecessarios  / numSemanas), color: 'rl-blue',   bg: 'bg-rl-blue/5',   border: 'border-rl-blue/20',   icon: '🛒' },
                  comPagamento && { label: t('roi.calc.pagamentosSemana'), value: Math.ceil(result.pagamentosNecessarios / numSemanas), color: 'rl-cyan',   bg: 'bg-rl-cyan/5',   border: 'border-rl-cyan/20',   icon: '💳' },
                  { label: t('roi.calc.comprasSemana'),    value: Math.ceil(result.vendasNecessarias    / numSemanas), color: 'rl-green',  bg: 'bg-rl-green/5',  border: 'border-rl-green/20',  icon: '🏆' },
                ].filter(Boolean) : [
                  { label: t('roi.calc.leadsSemana'),  value: Math.ceil(result.leadsNecessarios  / numSemanas), color: 'rl-purple', bg: 'bg-rl-purple/5',  border: 'border-rl-purple/20', icon: '👥' },
                  { label: t('roi.calc.mqlsSemana'),   value: Math.ceil(result.mqlsNecessarios   / numSemanas), color: 'rl-blue',   bg: 'bg-rl-blue/5',    border: 'border-rl-blue/20',   icon: '🎯' },
                  { label: t('roi.calc.sqlsSemana'),   value: Math.ceil(result.sqlsNecessarios   / numSemanas), color: 'rl-cyan',   bg: 'bg-rl-cyan/5',    border: 'border-rl-cyan/20',   icon: '💎' },
                  { label: t('roi.calc.vendasSemana'), value: Math.ceil(result.vendasNecessarias / numSemanas), color: 'rl-green',  bg: 'bg-rl-green/5',   border: 'border-rl-green/20',  icon: '🏆' },
                ]).map(({ label, value, color, bg, border, icon }) => (
                  <div key={label} className={`glass-card p-5 ${bg} border ${border} text-center`}>
                    <div className="text-2xl mb-1">{icon}</div>
                    <div className={`text-4xl font-black text-${color} mb-1`}>{fmt(value)}</div>
                    <div className="text-xs text-rl-muted font-medium">{label}</div>
                    <div className={`text-2xs text-${color}/70 mt-1`}>
                      {t('roi.calc.porMes', { n: fmt(value * numSemanas) })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Custo de Marketing/semana */}
              <div className="glass-card p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-rl-muted">{t('roi.calc.custoMarketingSemana')}</p>
                  <p className="text-2xs text-rl-muted/70">{t('roi.calc.divisaoSemanas', { valor: money(calc.custoMarketing), n: numSemanas })}</p>
                </div>
                <span className="text-lg font-bold text-rl-gold">
                  {money(calc.custoMarketing / numSemanas)}
                </span>
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === 'calculadora' && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* ── Inputs ──────────────────────────────── */}
        <div className="space-y-4">

          {/* Investimento */}
          <div className="glass-card p-5 space-y-4">
            <p className="text-xs font-semibold text-rl-muted uppercase tracking-wider flex items-center gap-2">
              <DollarSign className="w-3.5 h-3.5" /> {t('roi.calc.investimento')}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <NumInput
                label={t('roi.calc.orcamentoMidia')}
                value={calc.mediaOrcamento}
                onChange={(v) => set('mediaOrcamento', v)}
                prefix={moedaSimbolo}
                hint={sincronizaCampanha ? t('roi.calc.verbaAnunciosSync') : t('roi.calc.verbaAnuncios')}
              />
              <NumInput
                label={t('roi.calc.custoMarketing')}
                value={calc.custoMarketing}
                onChange={(v) => set('custoMarketing', v)}
                prefix={moedaSimbolo}
                hint={t('roi.calc.feeGestao')}
              />
            </div>
            {result && (
              <div className="flex items-center justify-between rounded-lg bg-rl-surface px-4 py-2.5">
                <span className="text-xs text-rl-muted">{t('roi.calc.totalInvestido')}</span>
                <span className="text-sm font-bold text-rl-text">{money(result.totalInvestimento)}</span>
              </div>
            )}
          </div>

          {/* Produto */}
          <div className="glass-card p-5 space-y-4">
            <p className="text-xs font-semibold text-rl-muted uppercase tracking-wider flex items-center gap-2">
              <BarChart3 className="w-3.5 h-3.5" /> {t('roi.calc.produto')}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <NumInput
                label={t('roi.calc.ticketMedio')}
                value={calc.ticketMedio}
                onChange={(v) => set('ticketMedio', v)}
                prefix={moedaSimbolo}
              />
              <NumInput
                label={t('roi.calc.compras')}
                value={calc.qtdCompras}
                onChange={(v) => set('qtdCompras', v)}
                min={1}
                hint={t('roi.calc.lifetime')}
              />
              <div className="col-span-2">
                <NumInput
                  label={t('roi.calc.margem')}
                  value={calc.margemBruta}
                  onChange={(v) => set('margemBruta', v)}
                  suffix="%"
                  hint={t('roi.calc.margemDica')}
                />
              </div>
            </div>
            {result && (
              <div className="flex items-center justify-between rounded-lg bg-rl-surface px-4 py-2.5">
                <span className="text-xs text-rl-muted">{t('roi.calc.lucroVenda')}</span>
                <span className="text-sm font-bold text-rl-green">{money(result.lucroPorVenda)}</span>
              </div>
            )}
          </div>

          {/* ROI Alvo */}
          <div className="glass-card p-5 space-y-3">
            <p className="text-xs font-semibold text-rl-muted uppercase tracking-wider flex items-center gap-2">
              <Target className="w-3.5 h-3.5" /> {t('roi.calc.roiDesejado')}
            </p>
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-rl-muted">
                  {calc.roiDesejado === 0 ? t('roi.calc.pontoEquilibrio') : t('roi.calc.retornoDe', { roi: calc.roiDesejado })}
                </span>
                <span className="text-lg font-bold text-rl-purple">{calc.roiDesejado}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={500}
                step={10}
                value={calc.roiDesejado}
                onChange={(e) => set('roiDesejado', Number(e.target.value))}
                className="w-full h-2 rounded-full appearance-none cursor-pointer"
                style={{
                  background: `linear-gradient(to right, rgb(var(--rl-purple)) ${calc.roiDesejado / 5}%, rgb(var(--rl-border)) ${calc.roiDesejado / 5}%)`
                }}
              />
              <div className="flex justify-between text-2xs text-rl-muted mt-1">
                <span>0%</span><span>100%</span><span>200%</span><span>300%</span><span>500%</span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1">
              {[0, 100, 200, 300, 400, 500].map((v) => (
                <button
                  key={v}
                  onClick={() => set('roiDesejado', v)}
                  className={`text-xs py-1.5 rounded-lg font-medium transition-all ${
                    calc.roiDesejado === v
                      ? 'bg-gradient-rl text-white'
                      : 'bg-rl-surface text-rl-muted hover:text-rl-text'
                  }`}
                >
                  {v === 0 ? t('roi.calc.equilibrio') : t('roi.calc.roiN', { v })}
                </button>
              ))}
            </div>
          </div>

          {/* Taxas do Funil */}
          <div className="glass-card p-5 space-y-3">
            {/* Modelo do funil: leads (padrão) ou e-commerce */}
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-2xs font-semibold text-rl-muted">{t('roi.calc.modeloFunil')}</span>
                <Tabs
                  pequeno valor={ecom ? 'ecommerce' : 'leads'} onChange={(id) => set('funil', id)}
                  opcoes={[{ id: 'leads', label: t('roi.calc.funilLeads') }, { id: 'ecommerce', label: t('roi.calc.funilEcommerce') }]}
                />
              </div>
              {ecom && <p className="text-2xs text-rl-muted mt-1.5">{t(comPagamento ? 'roi.calc.funilEcommerceDica' : 'roi.calc.funilEcommerceDicaSemPagamento')}</p>}
              {ecom && (
                <div className="flex items-center justify-between gap-3 mt-3">
                  <span className="text-2xs font-semibold text-rl-muted">{t('roi.calc.etapaPagamento')}</span>
                  <Tabs
                    pequeno valor={comPagamento ? 'com' : 'sem'} onChange={(id) => set('etapaPagamento', id === 'com')}
                    opcoes={[{ id: 'com', label: t('roi.calc.etapaPagamentoCom') }, { id: 'sem', label: t('roi.calc.etapaPagamentoSem') }]}
                  />
                </div>
              )}
            </div>

            {/* Header + toggle B2B/B2C */}
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-rl-muted uppercase tracking-wider flex items-center gap-2">
                <TrendingUp className="w-3.5 h-3.5" /> {t('roi.calc.taxasFunil')}
              </p>
              {!ecom && <div className="flex items-center gap-1">
                <span className="text-2xs text-rl-muted mr-1">{t('roi.calc.benchmark')}</span>
                {['b2c', 'b2b'].map((type) => (
                  <button
                    key={type}
                    onClick={() => setBenchmarkType(benchmarkType === type ? null : type)}
                    className={`text-2xs font-bold px-2.5 py-1 rounded-full border transition-all ${
                      benchmarkType === type
                        ? 'bg-rl-fill text-white border-rl-purple'
                        : 'bg-rl-surface text-rl-muted border-rl-border hover:border-rl-purple/40 hover:text-rl-text'
                    }`}
                  >
                    {type.toUpperCase()}
                  </button>
                ))}
              </div>}
            </div>

            {/* Inputs */}
            {ecom ? (
              <div className="space-y-3">
                <NumInput label={t('roi.calc.taxasEcom.clique2checkout')}    value={calc.taxaClique2Checkout ?? ''}    onChange={(v) => set('taxaClique2Checkout', v)}    suffix="%" hint={t(comPagamento ? 'roi.calc.taxasEcomDica' : 'roi.calc.taxasEcomDicaSemPagamento')} />
                {comPagamento ? (<>
                  <NumInput label={t('roi.calc.taxasEcom.checkout2pagamento')} value={calc.taxaCheckout2Pagamento ?? ''} onChange={(v) => set('taxaCheckout2Pagamento', v)} suffix="%" />
                  <NumInput label={t('roi.calc.taxasEcom.pagamento2compra')}   value={calc.taxaPagamento2Compra ?? ''}   onChange={(v) => set('taxaPagamento2Compra', v)}   suffix="%" />
                </>) : (
                  <NumInput label={t('roi.calc.taxasEcom.checkout2compra')}    value={calc.taxaCheckout2Compra ?? ''}    onChange={(v) => set('taxaCheckout2Compra', v)}    suffix="%" />
                )}
              </div>
            ) : (
            <div className="space-y-3">
              <NumInput label={t('roi.calc.taxas.lead2mql')}   value={calc.taxaLead2MQL}  onChange={(v) => set('taxaLead2MQL', v)}  suffix="%" />
              <NumInput label={t('roi.calc.taxas.mql2sql')}    value={calc.taxaMQL2SQL}   onChange={(v) => set('taxaMQL2SQL', v)}   suffix="%" />
              <NumInput label={t('roi.calc.taxas.sql2venda')}  value={calc.taxaSQL2Venda} onChange={(v) => set('taxaSQL2Venda', v)} suffix="%" />
            </div>
            )}

            {/* Benchmark panel */}
            {benchmarkType && !ecom && (
              <div className="rounded-xl border border-rl-purple/20 bg-rl-purple/5 p-3 space-y-2">
                <p className="text-2xs font-bold text-rl-purple uppercase tracking-wider">
                  {t('roi.calc.referencia', { tipo: benchmarkType.toUpperCase() })}
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {BENCHMARKS[benchmarkType].map((b) => (
                    <div key={b.label} className="rounded-lg bg-rl-surface p-2.5 text-center">
                      <p className="text-2xs text-rl-muted mb-1">{t(b.label)}</p>
                      <p className="text-sm font-bold text-rl-text">
                        {b.min}%<span className="text-rl-muted font-normal"> – </span>{b.max}%
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Results ─────────────────────────────── */}
        <div className="space-y-4">

          {result && (
            <div className="glass-card p-5 border border-rl-purple/20">
              <div className="flex items-center justify-between mb-4">
                <p className="text-sm font-semibold text-rl-text">
                  {t('roi.calc.metaRoiAntes')} <span className="text-rl-purple">{calc.roiDesejado}%</span>{t('roi.calc.metaRoiDepois')}
                </p>
                <span className="text-xs bg-rl-purple/10 text-rl-purple border border-rl-purple/20 px-2.5 py-1 rounded-full">
                  {t(ecom ? 'roi.calc.comprasMes' : 'roi.calc.vendasMes', { n: fmt(result.vendasNecessarias) })}
                </span>
              </div>

              <div className="space-y-2 mb-4">
                {(ecom ? [
                  { label: t('roi.calc.cliquesNec'),   value: result.cliquesNecessarios,   cost: result.cpc,              costLabel: t('roi.calc.cpcMidia'),           color: 'text-rl-purple', bg: 'bg-rl-purple/10', border: 'border-rl-purple/20', rate: null },
                  { label: t('roi.calc.checkoutsNec'),  value: result.checkoutsNecessarios,  cost: result.custoPorCheckout,  costLabel: t('roi.calc.custoCheckoutMidia'),  color: 'text-rl-blue',   bg: 'bg-rl-blue/10',   border: 'border-rl-blue/20',   rate: calc.taxaClique2Checkout },
                  comPagamento && { label: t('roi.calc.pagamentosNec'), value: result.pagamentosNecessarios, cost: result.custoPorPagamento, costLabel: t('roi.calc.custoPagamentoMidia'), color: 'text-rl-cyan',   bg: 'bg-rl-cyan/10',   border: 'border-rl-cyan/20',   rate: calc.taxaCheckout2Pagamento },
                  { label: t('roi.calc.comprasNec'),    value: result.vendasNecessarias,     cost: result.cpa,               costLabel: t('roi.calc.cpaAlvo'),             color: 'text-rl-green',  bg: 'bg-rl-green/10',  border: 'border-rl-green/20',  rate: comPagamento ? calc.taxaPagamento2Compra : calc.taxaCheckout2Compra },
                ].filter(Boolean) : [
                  { label: t('roi.calc.leadsNec'),  value: result.leadsNecessarios,  cost: result.custoPorLead, costLabel: t('roi.calc.cplMidia'),      color: 'text-rl-purple', bg: 'bg-rl-purple/10', border: 'border-rl-purple/20', rate: null },
                  { label: t('roi.calc.mqlsNec'),   value: result.mqlsNecessarios,   cost: result.custoPorMQL,  costLabel: t('roi.calc.custoMqlMidia'), color: 'text-rl-blue',   bg: 'bg-rl-blue/10',   border: 'border-rl-blue/20',   rate: calc.taxaLead2MQL },
                  { label: t('roi.calc.sqlsNec'),   value: result.sqlsNecessarios,   cost: result.custoPorSQL,  costLabel: t('roi.calc.custoSqlMidia'), color: 'text-rl-cyan',   bg: 'bg-rl-cyan/10',   border: 'border-rl-cyan/20',   rate: calc.taxaMQL2SQL },
                  { label: t('roi.calc.vendasNec'), value: result.vendasNecessarias, cost: result.cac,          costLabel: t('roi.calc.cacMidia'),      color: 'text-rl-green',  bg: 'bg-rl-green/10',  border: 'border-rl-green/20',  rate: calc.taxaSQL2Venda },
                ]).map((row) => (
                  <div key={row.label} className={`flex items-center justify-between rounded-xl px-4 py-3 border ${row.border} ${row.bg}`}>
                    <div>
                      <p className={`text-lg font-bold ${row.color}`}>{fmt(row.value)}</p>
                      <p className="text-xs text-rl-muted">{row.label}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-sm font-semibold text-rl-text">{money(row.cost)}</span>
                      <span className="text-2xs text-rl-muted">{row.costLabel}</span>
                      {row.rate != null && row.rate !== '' && (
                        <span className="text-2xs text-rl-muted bg-rl-surface px-1.5 py-0.5 rounded-md">
                          {t('roi.calc.conv', { taxa: row.rate })}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-rl-muted text-center">
                {t('roi.calc.calculadoBaixo')}
              </p>
            </div>
          )}

          {result && (
            <div className="glass-card p-5 space-y-3">
              <p className="text-sm font-semibold text-rl-text mb-1">{t('roi.calc.financeiro')}</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-rl-surface p-3">
                  <p className="text-xs text-rl-muted mb-1">{t('roi.calc.totalInvestidoCard')}</p>
                  <p className="text-base font-bold text-rl-text">{money(result.totalInvestimento)}</p>
                </div>
                <div className="rounded-xl bg-rl-surface p-3">
                  <p className="text-xs text-rl-muted mb-1">{t('roi.calc.faturamentoAlvo')}</p>
                  <p className="text-base font-bold text-rl-purple">{money(result.faturamento)}</p>
                </div>
                <div className="rounded-xl bg-rl-surface p-3">
                  <p className="text-xs text-rl-muted mb-1">{t('roi.calc.lucroBruto')}</p>
                  <p className="text-base font-bold text-rl-cyan">{money(result.lucroBruto)}</p>
                </div>
                <div className={`rounded-xl p-3 ${result.lucroLiquido >= 0 ? 'bg-rl-green/10' : 'bg-rl-red/10'}`}>
                  <p className="text-xs text-rl-muted mb-1">{t('roi.calc.lucroLiquido')}</p>
                  <p className={`text-base font-bold ${result.lucroLiquido >= 0 ? 'text-rl-green' : 'text-rl-red'}`}>
                    {money(result.lucroLiquido)}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-rl-surface px-4 py-2.5 mt-1">
                <span className="text-xs text-rl-muted">{t('roi.calc.cacCompleto')}</span>
                <span className="text-sm font-bold text-rl-gold">{money(result.cac)}</span>
              </div>
              <div className="rounded-lg border border-rl-border px-4 py-2.5 flex items-center justify-between">
                <div>
                  <p className="text-xs text-rl-muted">{t('roi.calc.equilibrioRoi0')}</p>
                  <p className="text-xs text-rl-muted">{t('roi.calc.minimoVendas')}</p>
                </div>
                <span className="text-sm font-bold text-rl-text">{t('roi.calc.nVendas', { n: fmt(result.vendasBreakeven) })}</span>
              </div>
            </div>
          )}

          {!result && (
            <div className="glass-card p-8 text-center">
              <AlertCircle className="w-8 h-8 text-rl-muted/40 mx-auto mb-2" />
              <p className="text-rl-muted text-sm">{t('roi.calc.preencha')}</p>
            </div>
          )}
        </div>
      </div>
      )} {/* end activeTab === 'calculadora' */}

      {/* Save button */}
      {onSave && (
        <div className="flex justify-end pt-2">
          <button
            onClick={() => onSave(calc, result)}
            className="btn-primary"
          >
            <Save className="w-4 h-4" />
            {t('roi.calc.salvar')}
          </button>
        </div>
      )}
    </div>
  )
}
