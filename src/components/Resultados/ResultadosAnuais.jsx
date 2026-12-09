// Visão Anual do funil B2C (pedido do Matheus, 2026-12-09): uma tabela com os 12 meses nas
// colunas e as métricas nas linhas (investido e leads da API, vendas e receita lançadas, e os
// custos calculados), mais o total do ano.
//
// Cada mês tem dois lançamentos possíveis: por dia (`b2c[YYYY-MM]`) e por semana
// (`b2c_semanas[YYYY-MM]`). A API preenche os dois, mas as vendas costumam ser lançadas só num
// deles. `totaisDoMes` usa o lado que tem as vendas; com vendas nos dois, o de maior receita;
// sem vendas, o de maior investimento.
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { fmtMoney, fmtPct, nomeMes } from './resultadosHelpers'
import { FonteTag } from './FunilDoMes'
import { useI18n, localeAtual } from '../../i18n'

const VAZIO = { investido: 0, leads: 0, vendas: 0, valorVendas: 0 }

const somar = rows => rows.reduce(
  (acc, d) => ({
    investido:   acc.investido   + (Number(d?.investido)   || 0),
    leads:       acc.leads       + (Number(d?.leads)       || 0),
    vendas:      acc.vendas      + (Number(d?.vendas)      || 0),
    valorVendas: acc.valorVendas + (Number(d?.valorVendas) || 0),
  }),
  { ...VAZIO },
)

const temVendas = x => x.vendas > 0 || x.valorVendas > 0
const temDado = x => x.investido > 0 || x.leads > 0 || temVendas(x)

export function totaisDoMes(resultados, monthKey) {
  const diario  = somar(Object.values(resultados?.b2c?.[monthKey] || {}))
  const semanal = somar(Object.values(resultados?.b2c_semanas?.[monthKey] || {}))
  let fonte
  if (temVendas(semanal) !== temVendas(diario)) fonte = temVendas(semanal) ? 'semanal' : 'diario'
  else if (temVendas(semanal)) fonte = semanal.valorVendas > diario.valorVendas ? 'semanal' : 'diario'
  else fonte = semanal.investido > diario.investido ? 'semanal' : 'diario'
  const t = fonte === 'semanal' ? semanal : diario
  return { ...t, fonte, vazio: !temDado(t) }
}

export function totaisDoAno(resultados, year) {
  const meses = Array.from({ length: 12 }, (_, m) => totaisDoMes(resultados, `${year}-${String(m + 1).padStart(2, '0')}`))
  return { meses, total: somar(meses) }
}

const div = (a, b) => (a > 0 && b > 0 ? a / b : 0)
const fmtInt = n => Number(n || 0).toLocaleString(localeAtual())
const roasTxt = (rec, inv) => (inv > 0 && rec > 0 ? `${(rec / inv).toFixed(2)}x` : '—')

export default function ResultadosAnuais({ resultados, year, setYear, onAbrirMes }) {
  const { t, locale } = useI18n()
  const hoje = new Date()
  const { meses, total } = totaisDoAno(resultados, year)
  const mesAtual = hoje.getFullYear() === year ? hoje.getMonth() : hoje.getFullYear() > year ? 12 : -1
  const curto = m => new Date(year, m, 1).toLocaleDateString(locale, { month: 'short' }).replace('.', '')

  // Linhas da tabela: [chave, rótulo, valor(totais), grupo]
  const linhas = [
    ['investido', t('resultados.campos.investido'), x => fmtMoney(x.investido), 'api'],
    ['leads',     t('resultados.campos.leads'),     x => fmtInt(x.leads), 'api'],
    ['vendas',    t('resultados.campos.vendas'),    x => (x.vendas ? fmtInt(x.vendas) : '—'), 'lancado'],
    ['receita',   t('resultados.campos.receita'),   x => (x.valorVendas ? fmtMoney(x.valorVendas) : '—'), 'lancado'],
    ['cpl',       t('resultados.campos.cpl'),       x => (div(x.investido, x.leads) ? fmtMoney(div(x.investido, x.leads)) : '—'), 'calc'],
    ['conversao', t('resultados.anual.conversao'),  x => (x.vendas && x.leads ? fmtPct(x.vendas, x.leads) : '—'), 'calc'],
    ['cac',       t('resultados.campos.cac'),       x => (div(x.investido, x.vendas) ? fmtMoney(div(x.investido, x.vendas)) : '—'), 'calc'],
    ['ticket',    t('resultados.anual.ticket'),     x => (div(x.valorVendas, x.vendas) ? fmtMoney(div(x.valorVendas, x.vendas)) : '—'), 'calc'],
    ['roas',      t('resultados.campos.roas'),      x => roasTxt(x.valorVendas, x.investido), 'calc'],
  ]
  const grupos = { api: <FonteTag fonte="api" />, lancado: <FonteTag fonte="lancado" />, calc: <span className="text-[11px] font-semibold uppercase tracking-wide text-rl-muted">{t('resultados.calculado')}</span> }

  const cel = 'px-3 py-2 text-right tabular-nums whitespace-nowrap'
  return (
    <div className="rounded-2xl border border-rl-border overflow-hidden">
      <div className="flex items-center justify-between gap-3 flex-wrap px-4 py-3 bg-rl-surface/60 border-b border-rl-border">
        <div className="flex items-center gap-1">
          <button onClick={() => setYear(year - 1)} aria-label={t('resultados.anual.anoAnterior')} className="p-1.5 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface"><ChevronLeft size={15} /></button>
          <span className="text-sm font-semibold text-rl-text tabular-nums px-1">{year}</span>
          <button onClick={() => setYear(year + 1)} aria-label={t('resultados.anual.proximoAno')} className="p-1.5 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface"><ChevronRight size={15} /></button>
        </div>
        <p className="text-xs text-rl-muted">{t('resultados.anual.dica')}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1180px] text-sm">
          <thead>
            <tr className="text-xs text-rl-muted border-b border-rl-border">
              <th className="sticky left-0 z-10 bg-rl-card px-3 py-2 text-left font-medium">{t('resultados.anual.metrica')}</th>
              {meses.map((x, m) => (
                <th key={m} className={`px-3 py-2 text-right font-medium ${m === mesAtual ? 'bg-rl-purple/8 text-rl-text' : ''} ${m > mesAtual ? 'opacity-50' : ''}`}>
                  <button
                    onClick={() => onAbrirMes(m, x.fonte)}
                    title={`${t('resultados.anual.abrirMes', { mes: nomeMes(m) })} · ${t(`resultados.anual.fonte.${x.fonte}`)}`}
                    className="capitalize hover:text-rl-purple hover:underline underline-offset-2"
                  >
                    {curto(m)}
                  </button>
                </th>
              ))}
              <th className="px-3 py-2 text-right font-semibold text-rl-text bg-rl-surface/60 border-l border-rl-border">{t('resultados.anual.totalAno', { ano: year })}</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map(([k, rotulo, valor, grupo], i) => {
              const iniciaGrupo = i === 0 || linhas[i - 1][3] !== grupo
              return [
                iniciaGrupo && (
                  <tr key={grupo} className="bg-rl-surface/30">
                    <td colSpan={14} className="sticky left-0 px-3 pt-2.5 pb-1">{grupos[grupo]}</td>
                  </tr>
                ),
                <tr key={k} className="border-b border-rl-border/50 hover:bg-rl-surface/40">
                  <td className="sticky left-0 z-10 bg-rl-card px-3 py-2 font-medium text-rl-text whitespace-nowrap">{rotulo}</td>
                  {meses.map((x, m) => (
                    <td key={m} className={`${cel} ${grupo === 'calc' ? 'text-rl-subtle' : ''} ${m === mesAtual ? 'bg-rl-purple/5' : ''} ${m > mesAtual ? 'opacity-40' : ''}`}>
                      {x.vazio ? '—' : valor(x)}
                    </td>
                  ))}
                  <td className={`${cel} font-semibold text-rl-text bg-rl-surface/60 border-l border-rl-border`}>{temDado(total) ? valor(total) : '—'}</td>
                </tr>,
              ]
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
