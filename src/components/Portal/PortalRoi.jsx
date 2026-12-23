// Calculadora de ROI no portal (só leitura): em vez de uma grade de números soltos, a conta contada em passos,
// na mesma ordem da calculadora do backoffice (investimento → produto → ROI desejado → funil → financeiro).
// Cada passo mostra a operação que leva ao número seguinte. A conta em si é a de src/lib/orcamentoSync.js.
import { Fragment } from 'react'
import { ArrowDown } from 'lucide-react'
import { useI18n, localeAtual } from '../../i18n'
import { fmtCurrency } from '../../lib/utils'
import { calcularResultadoRoi, funilDoRoi, temEtapaPagamento } from '../../lib/orcamentoSync'
import { Section, Empty } from './PortalUI'

// O cenário principal vem como a linha de roi_calculators (snake_case); os outros, como a tela grava (camelCase).
const CAMPOS = {
  mediaOrcamento: 'media_orcamento', custoMarketing: 'custo_marketing', ticketMedio: 'ticket_medio', qtdCompras: 'qtd_compras',
  margemBruta: 'margem_bruta', roiDesejado: 'roi_desejado', funil: 'funil', etapaPagamento: 'etapa_pagamento',
  taxaLead2MQL: 'taxa_lead_mql', taxaMQL2SQL: 'taxa_mql_sql', taxaSQL2Venda: 'taxa_sql_venda',
  taxaClique2Checkout: 'taxa_clique_checkout', taxaCheckout2Pagamento: 'taxa_checkout_pagamento',
  taxaPagamento2Compra: 'taxa_pagamento_compra', taxaCheckout2Compra: 'taxa_checkout_compra',
}
const emCamel = (c) => Object.fromEntries(Object.entries(CAMPOS).map(([camel, snake]) => [camel, c[camel] ?? c[snake]]))

const n = (v) => Number(v) || 0
const finito = (v) => v != null && Number.isFinite(Number(v))
const dinheiro = (v) => (finito(v) ? fmtCurrency(v) : '—')
const inteiro = (v) => (finito(v) ? Math.ceil(v).toLocaleString(localeAtual()) : '—')

// Cores das etapas do funil, as mesmas da calculadora do backoffice (a última é sempre a venda, em verde).
const CORES = [
  { texto: 'text-rl-purple', caixa: 'border-rl-purple/20 bg-rl-purple/10' },
  { texto: 'text-rl-blue', caixa: 'border-rl-blue/20 bg-rl-blue/10' },
  { texto: 'text-rl-cyan', caixa: 'border-rl-cyan/20 bg-rl-cyan/10' },
  { texto: 'text-rl-green', caixa: 'border-rl-green/20 bg-rl-green/10' },
]

function Passo({ numero, titulo, texto, ultimo = false, children }) {
  return (
    <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4">
      <div className="flex flex-col items-center">
        <span className="w-8 h-8 shrink-0 rounded-full bg-rl-purple/10 text-rl-purple text-sm font-bold inline-flex items-center justify-center">{numero}</span>
        {!ultimo && <span className="flex-1 w-px bg-rl-border mt-2" aria-hidden="true" />}
      </div>
      <div className={`min-w-0 ${ultimo ? '' : 'pb-8'}`}>
        <h4 className="text-base font-semibold text-rl-text">{titulo}</h4>
        <p className="text-13 text-rl-muted mt-0.5 max-w-[68ch] leading-relaxed">{texto}</p>
        <div className="mt-4">{children}</div>
      </div>
    </li>
  )
}

function Termo({ valor, rotulo, cor = 'text-rl-text' }) {
  return (
    <div>
      <p className={`text-xl font-bold tabular-nums ${cor}`}>{valor}</p>
      <p className="text-xs text-rl-muted">{rotulo}</p>
    </div>
  )
}

/** Uma conta numa linha: termos = [{ valor, rotulo, op? (antes do termo), cor? }]; o último é o resultado. */
function Conta({ termos }) {
  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
      {termos.map((x, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="text-xl text-rl-muted" aria-hidden="true">{x.op}</span>}
          <Termo valor={x.valor} rotulo={x.rotulo} cor={x.cor} />
        </Fragment>
      ))}
    </div>
  )
}

/** O funil como na calculadora do backoffice: uma linha por etapa (volume à esquerda, custo alvo à direita). */
function Funil({ etapas, nota }) {
  const { t } = useI18n()
  return (
    <>
      <ol className="max-w-xl">
        {etapas.map((e, i) => {
          const cor = CORES[i + CORES.length - etapas.length] || CORES[0]
          return (
            <li key={e.rotulo}>
              {i > 0 && (
                <p className="flex items-center gap-1.5 py-1.5 pl-4 text-xs text-rl-muted tabular-nums">
                  <ArrowDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {e.taxa != null && e.taxa !== '' && t('portal.roi.conta.passam', { taxa: n(e.taxa).toLocaleString(localeAtual()) })}
                </p>
              )}
              <div className={`flex items-center justify-between gap-4 rounded-lg border px-4 py-3 ${cor.caixa}`}>
                <div>
                  <p className={`text-xl font-bold tabular-nums ${cor.texto}`}>{inteiro(e.volume)}</p>
                  <p className="text-xs text-rl-muted">{e.rotulo}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-rl-text tabular-nums">{dinheiro(e.custo)}</p>
                  <p className="text-2xs text-rl-muted">{e.custoRotulo || t('portal.roi.conta.custoMidia')}</p>
                </div>
              </div>
            </li>
          )
        })}
      </ol>
      <p className="text-xs text-rl-muted mt-4 max-w-[68ch]">{nota}</p>
    </>
  )
}

function Cenario({ calc, result }) {
  const { t } = useI18n()
  const c = calc ? emCamel(calc) : null
  const r = result || (c && calcularResultadoRoi(c))
  if (!r) return <p className="text-sm text-rl-muted">{t('portal.roi.vazio')}</p>

  const ecom = r.funil === 'ecommerce' || (c && funilDoRoi(c) === 'ecommerce')
  const comPagamento = r.etapaPagamento ?? (c ? temEtapaPagamento(c) : true)
  const roi = n(c?.roiDesejado)
  const lucroVenda = r.lucroPorVenda ?? n(c?.ticketMedio) * n(c?.qtdCompras) * (n(c?.margemBruta) / 100)
  const nVendas = (v) => t(ecom ? 'portal.roi.conta.nCompras' : 'portal.roi.conta.nVendas', { count: finito(v) ? Math.ceil(v) : 0, n: inteiro(v) })
  const roiTxt = roi.toLocaleString(localeAtual())
  const pct = (v) => `${n(v).toLocaleString(localeAtual())}%`

  const etapas = ecom ? [
    { rotulo: t('portal.roi.etapas.cliques'), volume: r.cliquesNecessarios, custo: r.cpc },
    { rotulo: t('portal.roi.etapas.checkouts'), volume: r.checkoutsNecessarios, custo: r.custoPorCheckout, taxa: c?.taxaClique2Checkout },
    comPagamento !== false && { rotulo: t('portal.roi.etapas.pagamentos'), volume: r.pagamentosNecessarios, custo: r.custoPorPagamento, taxa: c?.taxaCheckout2Pagamento },
    { rotulo: t('portal.roi.etapas.compras'), volume: r.vendasNecessarias, custo: r.cpa, custoRotulo: t('portal.roi.conta.cpa'), taxa: comPagamento !== false ? c?.taxaPagamento2Compra : c?.taxaCheckout2Compra },
  ].filter(Boolean) : [
    { rotulo: t('portal.roi.etapas.leads'), volume: r.leadsNecessarios, custo: r.custoPorLead },
    { rotulo: t('portal.roi.etapas.mqls'), volume: r.mqlsNecessarios, custo: r.custoPorMQL, taxa: c?.taxaLead2MQL },
    { rotulo: t('portal.roi.etapas.sqls'), volume: r.sqlsNecessarios, custo: r.custoPorSQL, taxa: c?.taxaMQL2SQL },
    { rotulo: t('portal.roi.etapas.vendas'), volume: r.vendasNecessarias, custo: r.cac, custoRotulo: t('portal.roi.conta.cac'), taxa: c?.taxaSQL2Venda },
  ]

  const passos = [
    c && {
      titulo: t('portal.roi.p1.titulo'), texto: t('portal.roi.p1.texto'),
      corpo: <Conta termos={[
        { valor: dinheiro(n(c.mediaOrcamento)), rotulo: t('portal.roi.conta.midia') },
        { op: '+', valor: dinheiro(n(c.custoMarketing)), rotulo: t('portal.roi.conta.marketing') },
        { op: '=', valor: dinheiro(r.totalInvestimento), rotulo: t('portal.roi.conta.investimento'), cor: 'text-rl-purple' },
      ]} />,
    },
    c && {
      titulo: t('portal.roi.p2.titulo'), texto: t('portal.roi.p2.texto'),
      corpo: <Conta termos={[
        { valor: dinheiro(n(c.ticketMedio)), rotulo: t('portal.roi.conta.ticket') },
        { op: '×', valor: inteiro(n(c.qtdCompras)), rotulo: t('portal.roi.conta.compras') },
        { op: '×', valor: pct(c.margemBruta), rotulo: t('portal.roi.conta.margem') },
        { op: '=', valor: dinheiro(lucroVenda), rotulo: t('portal.roi.conta.lucroVenda'), cor: 'text-rl-purple' },
      ]} />,
    },
    c && {
      titulo: t('portal.roi.p3.titulo'),
      texto: roi > 0 ? t('portal.roi.p3.textoRoi', { roi: roiTxt }) : t('portal.roi.p3.textoEquilibrio'),
      corpo: (
        <>
          <Conta termos={[
            { valor: dinheiro(r.totalInvestimento), rotulo: t('portal.roi.conta.investimento') },
            ...(roi > 0 ? [
              { op: '+', valor: dinheiro(r.totalInvestimento * roi / 100), rotulo: t('portal.roi.conta.retorno', { roi: roiTxt }) },
              { op: '=', valor: dinheiro(r.totalInvestimento * (1 + roi / 100)), rotulo: t('portal.roi.conta.lucroNecessario') },
            ] : []),
            { op: '÷', valor: dinheiro(lucroVenda), rotulo: t('portal.roi.conta.lucroVenda') },
            { op: '=', valor: inteiro(r.vendasNecessarias), rotulo: t(ecom ? 'portal.roi.conta.comprasMes' : 'portal.roi.conta.vendasMes'), cor: 'text-rl-green' },
          ]} />
          <p className="text-xs text-rl-muted mt-3">
            {t('portal.roi.conta.arredondado')}
            {roi > 0 && finito(r.vendasBreakeven) && ` ${t('portal.roi.conta.paraEmpatar', { vendas: nVendas(r.vendasBreakeven) })}`}
          </p>
        </>
      ),
    },
    {
      titulo: t('portal.roi.p4.titulo'), texto: t(ecom ? 'portal.roi.p4.textoEcom' : 'portal.roi.p4.texto'),
      corpo: <Funil etapas={etapas} nota={t(ecom ? 'portal.roi.p4.notaEcom' : 'portal.roi.p4.nota')} />,
    },
    {
      titulo: t('portal.roi.p5.titulo'), texto: t(ecom ? 'portal.roi.p5.textoEcom' : 'portal.roi.p5.texto'),
      corpo: <Conta termos={[
        { valor: dinheiro(r.faturamento), rotulo: t('portal.roi.conta.faturamento') },
        ...(c ? [{ op: '×', valor: pct(c.margemBruta), rotulo: t('portal.roi.conta.margem') }] : []),
        { op: '=', valor: dinheiro(r.lucroBruto), rotulo: t('portal.roi.conta.lucroBruto') },
        { op: '−', valor: dinheiro(r.totalInvestimento), rotulo: t('portal.roi.conta.investimento') },
        { op: '=', valor: dinheiro(r.lucroLiquido), rotulo: t('portal.roi.conta.lucroLiquido'), cor: r.lucroLiquido >= 0 ? 'text-rl-green' : 'text-rl-red' },
      ]} />,
    },
  ].filter(Boolean)

  return (
    <>
      <p className="text-sm text-rl-text leading-relaxed max-w-[72ch] mb-6">
        {roi > 0
          ? t('portal.roi.resumoRoi', { investimento: dinheiro(r.totalInvestimento), roi: roiTxt, vendas: nVendas(r.vendasNecessarias) })
          : t('portal.roi.resumoEquilibrio', { investimento: dinheiro(r.totalInvestimento), vendas: nVendas(r.vendasNecessarias) })}
      </p>
      <ol>
        {passos.map((p, i) => <Passo key={i} numero={i + 1} titulo={p.titulo} texto={p.texto} ultimo={i === passos.length - 1}>{p.corpo}</Passo>)}
      </ol>
    </>
  )
}

export default function PortalRoi({ data }) {
  const { t } = useI18n()
  if (!data || (!data.calc && !data.result && !(data.cenarios || []).length)) return <Empty text={t('portal.roi.vazio')} />
  const cenarios = (data.cenarios || []).filter((c) => c?.calc || c?.result)
  return (
    <div className="space-y-4">
      {(data.calc || data.result) && <Section title={t('portal.roi.cenarioPrincipal')}><Cenario calc={data.calc} result={data.result} /></Section>}
      {cenarios.slice(data.calc ? 1 : 0).map((c) => (
        <Section key={c.id} title={c.nome || t('portal.roi.cenario')}><Cenario calc={c.calc} result={c.result} /></Section>
      ))}
    </div>
  )
}
