import { useMemo } from 'react'
import {
  AlertTriangle, Building2, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, FileDown, Loader2,
} from 'lucide-react'
import { useI18n } from '../../i18n'
import { useToast } from '../../hooks/useToast'
import Toast from '../UI/Toast'
import { fmtCurrency, fmtNum } from '../../lib/utils'
import {
  boletosDoMes, calcularPlano, mesDe, rotuloMes, somarMes,
} from '../../lib/orcamentoUnidades'
import { exportarOrcamentoUnidadesPDF } from '../../lib/orcamentoUnidadesPDF'
import { fonteSupabase, useOrcamentoUnidades } from '../../hooks/useOrcamentoUnidades'
import { CampoNumero, CampoTexto } from './campos'
import TabelaUnidades from './TabelaUnidades'
import BoletosDoMes from './BoletosDoMes'
import HistoricoOrcamento from './HistoricoOrcamento'
import Kpi from '../UI/Kpi'

// Orçamento por unidade: o planejamento mensal de um cliente com várias unidades
// (pedido do Matheus em 09/12/2026 para a Nacional Kart, a partir da planilha
// "Projeção de Orçamento"). Um plano por mês; mês sem plano mostra a cópia do
// último mês salvo e só grava quando alguém mexe ou confirma. As contas estão em
// src/lib/orcamentoUnidades.js e o histórico é gravado pelo banco (migration 164).

const moeda = (v) => fmtCurrency(v, 2)

function Situacao({ o }) {
  const { t, locale } = useI18n()
  if (o.status === 'salvando' || o.status === 'pendente') {
    return (
      <span className="flex items-center gap-1.5 text-xs text-rl-muted" role="status">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        {t(`orcamentoUnidades.status.${o.status}`)}
      </span>
    )
  }
  if (o.status === 'erro') {
    return (
      <span className="flex flex-wrap items-center gap-2 text-xs text-rl-red" role="alert">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        {t('orcamentoUnidades.status.erro', { erro: o.erro || '' })}
        <button type="button" onClick={o.salvarAgora} className="font-semibold underline">
          {t('orcamentoUnidades.status.tentarDeNovo')}
        </button>
      </span>
    )
  }
  if (!o.salvo) return <span className="text-xs text-rl-muted">{t('orcamentoUnidades.status.semPlano')}</span>
  const data = new Date(o.salvo.em).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  return (
    <span className="flex items-center gap-1.5 text-xs text-rl-muted" role="status">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-rl-green" />
      {o.salvo.nome ? t('orcamentoUnidades.status.salvoPor', { nome: o.salvo.nome, data }) : t('orcamentoUnidades.status.salvo')}
    </span>
  )
}

export default function OrcamentoUnidades({ projectId, cliente = '', fonte: fonteExterna }) {
  const { t, locale } = useI18n()
  const { toast, showToast } = useToast()
  const fonte = useMemo(() => fonteExterna || fonteSupabase(projectId), [fonteExterna, projectId])
  const o = useOrcamentoUnidades(fonte, mesDe())

  const calculo = useMemo(() => calcularPlano(o.dados), [o.dados])
  const boletos = useMemo(() => boletosDoMes(o.dados), [o.dados])
  const mesRotulo = rotuloMes(o.mes, locale)
  const { plano, grupo } = calculo

  if (o.carregando) {
    return (
      <div className="glass-card flex items-center gap-2 px-4 py-8 text-sm text-rl-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> {t('orcamentoUnidades.carregando')}
      </div>
    )
  }
  if (o.erroCarga) {
    return (
      <div className="glass-card flex items-start gap-2 px-4 py-6 text-sm text-rl-red" role="alert">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        {t('orcamentoUnidades.erroCarregar', { erro: o.erroCarga })}
      </div>
    )
  }

  function restaurar(entrada, data) {
    o.alterar(() => entrada.depois)
    showToast(t('orcamentoUnidades.historico.restaurado', { data }))
  }

  // Sai o que está na tela, inclusive a edição que ainda não terminou de salvar.
  function exportar() {
    exportarOrcamentoUnidadesPDF({ cliente, mes: o.mes, dados: o.dados, salvo: o.salvo, herdadoDe: o.herdadoDe })
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho: título, mês e situação da gravação */}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-xl font-bold text-rl-text">
            <Building2 className="h-5 w-5 text-rl-green" />
            {t('orcamentoUnidades.titulo')}
          </h2>
          <p className="mt-0.5 max-w-2xl text-sm text-rl-muted">{t('orcamentoUnidades.subtitulo')}</p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <div className="flex flex-wrap items-center justify-end gap-1">
            {o.mes !== mesDe() && (
              <button type="button" onClick={() => o.trocarMes(mesDe())} className="mr-1 rounded-lg px-2 py-1.5 text-xs font-medium text-rl-purple hover:bg-rl-purple/10">
                {t('orcamentoUnidades.mesAtual')}
              </button>
            )}
            <button
              type="button"
              onClick={() => o.trocarMes(somarMes(o.mes, -1))}
              aria-label={t('orcamentoUnidades.mesAnterior')}
              title={t('orcamentoUnidades.mesAnterior')}
              className="rounded-lg border border-rl-border p-1.5 text-rl-muted hover:border-rl-purple/40 hover:text-rl-text"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="flex min-w-[168px] items-center justify-center gap-1.5 rounded-lg border border-rl-border bg-rl-surface px-3 py-1.5 text-sm font-semibold text-rl-text">
              <CalendarDays className="h-3.5 w-3.5 text-rl-green" />
              {mesRotulo}
            </span>
            <button
              type="button"
              onClick={() => o.trocarMes(somarMes(o.mes, 1))}
              aria-label={t('orcamentoUnidades.proximoMes')}
              title={t('orcamentoUnidades.proximoMes')}
              className="rounded-lg border border-rl-border p-1.5 text-rl-muted hover:border-rl-purple/40 hover:text-rl-text"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={exportar}
              disabled={plano.unidades.length === 0}
              title={t('orcamentoUnidades.pdf.exportarDica')}
              className="btn-secondary btn-sm ml-1"
            >
              <FileDown className="h-3.5 w-3.5" /> {t('orcamentoUnidades.pdf.exportar')}
            </button>
          </div>
          <Situacao o={o} />
        </div>
      </div>

      {/* Mês sem plano: mostra a cópia do último mês salvo */}
      {!o.salvo && o.herdadoDe && o.status === 'salvo' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rl-gold/30 bg-rl-gold/10 px-4 py-3">
          <p className="min-w-0 flex-1 text-sm text-rl-text">
            {t('orcamentoUnidades.herdado.texto', { mes: mesRotulo, origem: rotuloMes(o.herdadoDe, locale) })}
          </p>
          <button type="button" onClick={o.salvarAgora} className="btn-secondary btn-sm">
            {t('orcamentoUnidades.herdado.confirmar', { mes: mesRotulo })}
          </button>
        </div>
      )}

      {/* Resumo do mês */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi label={t('orcamentoUnidades.resumo.total')} valor={moeda(grupo.total)} sub={t('orcamentoUnidades.resumo.totalSub')} />
        <Kpi
          label={t('orcamentoUnidades.resumo.trafego')}
          valor={moeda(grupo.trafegoMensal)}
          sub={t('orcamentoUnidades.resumo.porSemana', { valor: moeda(grupo.trafegoSemanal) })}
        />
        <Kpi
          label={t('orcamentoUnidades.resumo.boletos')}
          valor={moeda(boletos.total)}
          sub={t('orcamentoUnidades.resumo.contas', { count: boletos.linhas.length })}
          cor="text-rl-green"
        />
        <Kpi
          label={t('orcamentoUnidades.resumo.leads')}
          valor={fmtNum(Math.round(grupo.leads))}
          sub={t('orcamentoUnidades.resumo.leadsSub', { meta: fmtNum(Math.round(grupo.meta.leads)), google: fmtNum(Math.round(grupo.google.leads)) })}
        />
      </div>

      {/* Custos médios e a conta única do Meta */}
      <div className="glass-card grid gap-x-6 gap-y-3 px-4 py-3 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-rl-subtle">{t('orcamentoUnidades.parametros.custoWhatsapp')}</span>
          <CampoNumero
            valor={plano.custoWhatsapp}
            onChange={(v) => o.alterar((p) => ({ ...p, custoWhatsapp: v }))}
            rotulo={t('orcamentoUnidades.parametros.custoWhatsapp')}
          />
          <span className="mt-1 block text-2xs text-rl-muted">{t('orcamentoUnidades.parametros.porAtendimento')}</span>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-rl-subtle">{t('orcamentoUnidades.parametros.custoToken')}</span>
          <CampoNumero
            valor={plano.custoToken}
            onChange={(v) => o.alterar((p) => ({ ...p, custoToken: v }))}
            rotulo={t('orcamentoUnidades.parametros.custoToken')}
          />
          <span className="mt-1 block text-2xs text-rl-muted">{t('orcamentoUnidades.parametros.porAtendimento')}</span>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-rl-subtle">{t('orcamentoUnidades.parametros.contaMeta')}</span>
          <CampoTexto
            valor={plano.contaMeta}
            onChange={(v) => o.alterar((p) => ({ ...p, contaMeta: v }))}
            placeholder={t('orcamentoUnidades.parametros.contaMetaPlaceholder')}
            rotulo={t('orcamentoUnidades.parametros.contaMeta')}
          />
          <span className="mt-1 block text-2xs text-rl-muted">{t('orcamentoUnidades.parametros.contaMetaDica')}</span>
        </label>
      </div>

      <TabelaUnidades plano={plano} calculo={calculo} onAlterar={o.alterar} />

      <BoletosDoMes boletos={boletos} rotuloDoMes={mesRotulo} />

      <HistoricoOrcamento historico={o.historico} onRestaurar={restaurar} />

      <Toast toast={toast} />
    </div>
  )
}
