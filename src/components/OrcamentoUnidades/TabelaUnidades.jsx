import { useEffect, useRef, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { useI18n } from '../../i18n'
import { fmtCurrency, fmtNum } from '../../lib/utils'
import { novaUnidade } from '../../lib/orcamentoUnidades'
import { channelStyle } from '../CampaignPlanner/campaignHelpers'
import { CampoNumero, CampoTexto } from './campos'

// A planilha, na mesma ordem: uma coluna por unidade, a última com o total do
// grupo, e as linhas de Meta, Google, disparo e atendimento. Campo com fundo é
// editável; o resto sai da conta (src/lib/orcamentoUnidades.js).

const moeda = (v) => fmtCurrency(v, 2)
const qtd = (v) => fmtNum(Math.round(v))

// tipo: 'secao' (linha forte do canal), 'sub' (detalhe), 'total', 'rodape'.
// `campo` = chave editável da unidade; `calc`/`grupo` = de onde sai o valor.
const LINHAS = [
  { k: 'meta', tipo: 'secao', canal: 'Meta Ads', campo: 'meta', formato: 'moeda', calc: (c) => c.meta.total, grupo: (g) => g.meta.total },
  { k: 'plataforma', id: 'metaPlataforma', tipo: 'sub', formato: 'moeda', calc: (c) => c.meta.plataforma, grupo: (g) => g.meta.plataforma },
  { k: 'imposto', id: 'metaImposto', tipo: 'sub', formato: 'moeda', pct: 'metaImposto', calc: (c) => c.meta.imposto, grupo: (g) => g.meta.imposto },
  { k: 'cpl', id: 'metaCpl', tipo: 'sub', campo: 'metaCpl', formato: 'moeda', grupo: (g) => g.meta.cpl },
  { k: 'leads', id: 'metaLeads', tipo: 'sub', formato: 'qtd', calc: (c) => c.meta.leads, grupo: (g) => g.meta.leads },

  { k: 'google', tipo: 'secao', canal: 'Google Ads', campo: 'google', formato: 'moeda', calc: (c) => c.google.total, grupo: (g) => g.google.total },
  { k: 'contaGoogle', tipo: 'sub', texto: 'contaGoogle' },
  { k: 'plataforma', id: 'googlePlataforma', tipo: 'sub', formato: 'moeda', calc: (c) => c.google.plataforma, grupo: (g) => g.google.plataforma },
  { k: 'imposto', id: 'googleImposto', tipo: 'sub', formato: 'moeda', pct: 'googleImposto', calc: (c) => c.google.imposto, grupo: (g) => g.google.imposto },
  { k: 'cpl', id: 'googleCpl', tipo: 'sub', campo: 'googleCpl', formato: 'moeda', grupo: (g) => g.google.cpl },
  { k: 'leads', id: 'googleLeads', tipo: 'sub', formato: 'qtd', calc: (c) => c.google.leads, grupo: (g) => g.google.leads },

  { k: 'disparo', tipo: 'secao', formato: 'moeda', calc: (c) => c.disparo, grupo: (g) => g.disparo },
  { k: 'disparoQtd', tipo: 'sub', auto: 'disparoQtd', formato: 'qtd', calc: (c) => c.disparoQtd, grupo: (g) => g.disparoQtd },
  { k: 'disparoUnit', tipo: 'sub', campo: 'disparoUnit', formato: 'moeda', grupo: (g) => g.disparoUnit },

  { k: 'atendimentos', tipo: 'secao', formato: 'moeda', calc: (c) => c.atendimentos, grupo: (g) => g.atendimentos },
  { k: 'atendimentoQtd', tipo: 'sub', auto: 'atendimentoQtd', formato: 'qtd', calc: (c) => c.atendimentoQtd, grupo: (g) => g.atendimentoQtd },
  { k: 'custoWhats', tipo: 'sub', formato: 'moeda', calc: (c) => c.custoWhats, grupo: (g) => g.custoWhats },
  { k: 'tokenIa', tipo: 'sub', formato: 'moeda', calc: (c) => c.tokenIa, grupo: (g) => g.tokenIa },

  { k: 'total', tipo: 'total', formato: 'moeda', calc: (c) => c.total, grupo: (g) => g.total },
  { k: 'trafegoMensal', tipo: 'rodape', formato: 'moeda', calc: (c) => c.trafegoMensal, grupo: (g) => g.trafegoMensal },
  { k: 'trafegoSemanal', tipo: 'rodape', formato: 'moeda', calc: (c) => c.trafegoSemanal, grupo: (g) => g.trafegoSemanal },
]

const ESTILO_LINHA = {
  secao: 'bg-rl-surface/70 font-semibold text-rl-text',
  sub: 'text-rl-subtle',
  total: 'bg-rl-purple/10 font-bold text-rl-text',
  rodape: 'text-rl-text font-medium',
}

// A coluna do grupo fica presa à direita (a partir de md) para não sumir atrás
// da rolagem quando há muitas unidades. Fundo opaco: célula presa não pode ser
// translúcida. A borda vai por sombra porque border-collapse solta a borda ao rolar.
const COLUNA_GRUPO = 'border-l border-rl-border bg-rl-card md:sticky md:right-0 md:z-10 md:shadow-[-1px_0_0_rgb(var(--rl-border))]'

const fmt = (v, formato) => (formato === 'qtd' ? qtd(v) : moeda(v))

function CabecalhoUnidade({ unidade, indice, onNome, onRemover, focar }) {
  const { t } = useI18n()
  const [confirmando, setConfirmando] = useState(false)
  const ref = useRef(null)
  useEffect(() => { if (focar) ref.current?.querySelector('input')?.focus() }, [focar])

  return (
    <th scope="col" className="group min-w-[148px] px-2 pb-2 pt-3 text-left align-bottom font-normal">
      <div ref={ref} className="flex items-center gap-1">
        <CampoTexto
          valor={unidade.nome}
          onChange={onNome}
          placeholder={t('orcamentoUnidades.tabela.nomePlaceholder')}
          rotulo={t('orcamentoUnidades.tabela.nomeDaUnidade', { n: indice + 1 })}
          className="!bg-transparent !border-transparent hover:!border-rl-border focus:!border-rl-purple font-bold uppercase tracking-wide !text-[12px]"
        />
        {confirmando ? (
          <span className="flex shrink-0 items-center gap-1 text-[11px]">
            <button type="button" onClick={onRemover} className="rounded px-1.5 py-0.5 font-semibold text-red-500 hover:bg-red-500/10">
              {t('orcamentoUnidades.tabela.sim')}
            </button>
            <button type="button" onClick={() => setConfirmando(false)} className="rounded px-1.5 py-0.5 text-rl-muted hover:bg-rl-surface">
              {t('orcamentoUnidades.tabela.nao')}
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmando(true)}
            title={t('orcamentoUnidades.tabela.remover')}
            aria-label={`${t('orcamentoUnidades.tabela.remover')}: ${unidade.nome || indice + 1}`}
            className="shrink-0 rounded p-1 text-rl-muted/50 opacity-0 transition-opacity hover:text-red-500 focus-visible:opacity-100 group-hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {confirmando && <p className="px-2 pt-0.5 text-[11px] text-red-500">{t('orcamentoUnidades.tabela.removerConfirma')}</p>}
    </th>
  )
}

export default function TabelaUnidades({ plano, calculo, onAlterar }) {
  const { t } = useI18n()
  const [recemCriada, setRecemCriada] = useState(null)
  const { unidades, grupo } = calculo

  const mudar = (id, patch) => onAlterar((p) => ({
    ...p, unidades: p.unidades.map((u) => (u.id === id ? { ...u, ...patch } : u)),
  }))

  function adicionar() {
    // A unidade nova herda as taxas da última (imposto, CPL, valor do disparo).
    const ultima = plano.unidades[plano.unidades.length - 1]
    const nova = novaUnidade('', ultima ? {
      metaImposto: ultima.metaImposto, metaCpl: ultima.metaCpl,
      googleImposto: ultima.googleImposto, googleCpl: ultima.googleCpl,
      disparoUnit: ultima.disparoUnit,
    } : {})
    setRecemCriada(nova.id)
    onAlterar((p) => ({ ...p, unidades: [...p.unidades, nova] }))
  }

  const remover = (id) => onAlterar((p) => ({ ...p, unidades: p.unidades.filter((u) => u.id !== id) }))

  const nomeDe = (u, i) => u.nome || t('orcamentoUnidades.tabela.semNome', { n: i + 1 })
  const rotuloCelula = (linha, u, i) => t('orcamentoUnidades.tabela.de', { linha: t(`orcamentoUnidades.linha.${linha.k}`), unidade: nomeDe(u, i) })

  function celula(linha, u, c, i) {
    if (linha.texto) {
      return (
        <CampoTexto
          valor={u[linha.texto]}
          onChange={(v) => mudar(u.id, { [linha.texto]: v })}
          placeholder={t('orcamentoUnidades.tabela.contaPlaceholder')}
          rotulo={rotuloCelula(linha, u, i)}
          className="!text-[12px]"
        />
      )
    }
    if (linha.campo) {
      return (
        <CampoNumero
          valor={u[linha.campo]}
          formato={linha.formato}
          onChange={(v) => mudar(u.id, { [linha.campo]: v })}
          rotulo={rotuloCelula(linha, u, i)}
          className={linha.tipo === 'secao' ? '[&_input]:font-semibold' : ''}
        />
      )
    }
    if (linha.auto) {
      // Vazio = automático (soma dos leads): o valor calculado aparece como dica.
      const manual = u[linha.auto]
      return (
        <span className="relative block" title={t('orcamentoUnidades.tabela.autoDica')}>
          <CampoNumero
            valor={manual}
            formato="qtd"
            vazioEh={null}
            placeholder={qtd(linha.calc(c))}
            onChange={(v) => mudar(u.id, { [linha.auto]: v })}
            rotulo={rotuloCelula(linha, u, i)}
          />
          {manual == null && (
            <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-rl-muted">
              {t('orcamentoUnidades.tabela.auto')}
            </span>
          )}
        </span>
      )
    }
    if (linha.pct) {
      return (
        <span className="flex items-center justify-end gap-1.5">
          <CampoNumero
            valor={u[linha.pct]}
            formato="pct"
            largura="w-[62px]"
            onChange={(v) => mudar(u.id, { [linha.pct]: v })}
            rotulo={`${t('orcamentoUnidades.linha.impostoPct')}: ${rotuloCelula(linha, u, i)}`}
          />
          <span className="min-w-0 flex-1 text-right tabular-nums">{moeda(linha.calc(c))}</span>
        </span>
      )
    }
    return <span className="block px-2 text-right tabular-nums">{fmt(linha.calc(c), linha.formato)}</span>
  }

  return (
    <div className="glass-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rl-border px-4 py-3">
        <p className="text-[11px] text-rl-muted">{t('orcamentoUnidades.tabela.legenda')}</p>
        <button type="button" onClick={adicionar} className="btn-secondary flex items-center gap-1.5 !px-3 !py-1.5 text-xs">
          <Plus className="h-3.5 w-3.5" /> {t('orcamentoUnidades.tabela.adicionar')}
        </button>
      </div>

      {plano.unidades.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <p className="text-sm font-semibold text-rl-text">{t('orcamentoUnidades.semUnidades.titulo')}</p>
          <p className="mt-1 text-xs text-rl-muted">{t('orcamentoUnidades.semUnidades.texto')}</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-rl-border">
                <th scope="col" className="sticky left-0 z-10 w-[150px] min-w-[150px] bg-rl-card" />
                {plano.unidades.map((u, i) => (
                  <CabecalhoUnidade
                    key={u.id}
                    unidade={u}
                    indice={i}
                    focar={recemCriada === u.id}
                    onNome={(v) => mudar(u.id, { nome: v })}
                    onRemover={() => remover(u.id)}
                  />
                ))}
                <th scope="col" className={`${COLUNA_GRUPO} min-w-[132px] px-4 pb-3 pt-3 text-right align-bottom text-[12px] font-bold uppercase tracking-wide text-rl-text`}>
                  {t('orcamentoUnidades.tabela.grupo')}
                </th>
              </tr>
            </thead>
            <tbody>
              {LINHAS.map((linha) => {
                const estilo = ESTILO_LINHA[linha.tipo]
                const logo = linha.canal ? channelStyle(linha.canal).logo : null
                return (
                  <tr key={linha.id || linha.k} className={`border-b border-rl-border/60 last:border-b-0 ${estilo}`}>
                    <th
                      scope="row"
                      className={`sticky left-0 z-10 whitespace-nowrap px-4 py-1.5 text-left ${
                        linha.tipo === 'sub' ? 'bg-rl-card pl-7 font-normal' : linha.tipo === 'total' ? 'bg-rl-card font-bold uppercase' : linha.tipo === 'rodape' ? 'bg-rl-card font-medium' : 'bg-rl-card font-semibold'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        {logo && <img src={logo} alt="" width="14" height="14" className="h-3.5 w-3.5" />}
                        {t(`orcamentoUnidades.linha.${linha.k}`)}
                      </span>
                    </th>
                    {plano.unidades.map((u, i) => (
                      <td key={u.id} className="px-2 py-1.5">{celula(linha, u, unidades[i], i)}</td>
                    ))}
                    <td className={`${COLUNA_GRUPO} px-4 py-1.5 text-right font-semibold tabular-nums text-rl-text`}>
                      {linha.grupo ? fmt(linha.grupo(grupo), linha.formato) : ''}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
