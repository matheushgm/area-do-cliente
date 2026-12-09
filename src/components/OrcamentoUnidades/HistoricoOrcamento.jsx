import { useMemo, useState } from 'react'
import { ChevronDown, History, RotateCcw } from 'lucide-react'
import { useI18n } from '../../i18n'
import { fmtCurrency, fmtNum, initials } from '../../lib/utils'
import { diferencas } from '../../lib/orcamentoUnidades'

// Histórico do mês: quem alterou, quando e o que mudou (antes → depois). As
// entradas vêm do banco (gatilho da migration 164); o texto de cada mudança é
// montado aqui a partir do antes/depois.

const VISIVEIS = 6

function useFormatos() {
  const { t, locale } = useI18n()
  return useMemo(() => {
    const valor = (v, formato) => {
      if (formato === 'moeda') return fmtCurrency(v, 2)
      if (formato === 'pct') return `${Number(v).toLocaleString(locale, { maximumFractionDigits: 2 })}%`
      if (formato === 'qtd') return v == null ? t('orcamentoUnidades.historico.automatico') : fmtNum(v)
      return v ? String(v) : t('orcamentoUnidades.historico.vazioValor')
    }
    const frase = (d) => {
      if (d.tipo === 'criado') return t('orcamentoUnidades.historico.criado')
      const unidade = d.unidade || t('orcamentoUnidades.historico.semNome')
      if (d.tipo === 'unidadeNova') return t('orcamentoUnidades.historico.unidadeNova', { unidade })
      if (d.tipo === 'unidadeRemovida') return t('orcamentoUnidades.historico.unidadeRemovida', { unidade })
      if (d.tipo === 'ordem') return t('orcamentoUnidades.historico.ordem')
      const campo = t(`orcamentoUnidades.campo.${d.campo}`)
      return t('orcamentoUnidades.historico.mudou', {
        campo: d.unidade != null ? `${unidade} · ${campo}` : campo,
        de: valor(d.de, d.formato),
        para: valor(d.para, d.formato),
      })
    }
    const data = (iso) => new Date(iso).toLocaleString(locale, {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    })
    return { frase, data }
  }, [t, locale])
}

function Entrada({ entrada, atual, onRestaurar }) {
  const { t } = useI18n()
  const { frase, data } = useFormatos()
  const [tudo, setTudo] = useState(false)
  const mudancas = useMemo(() => diferencas(entrada.antes, entrada.depois), [entrada.antes, entrada.depois])
  const lista = tudo ? mudancas : mudancas.slice(0, VISIVEIS)
  const resto = mudancas.length - VISIVEIS

  return (
    <li className="flex gap-3 px-4 py-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rl-purple/10 text-[11px] font-bold text-rl-purple">
        {initials(entrada.nome) || '?'}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <p className="text-sm font-semibold text-rl-text">{entrada.nome}</p>
          <time dateTime={entrada.em} className="text-xs tabular-nums text-rl-muted">{data(entrada.em)}</time>
          {atual && (
            <span className="rounded-full bg-rl-green/10 px-2 py-0.5 text-[10px] font-semibold text-rl-green">
              {t('orcamentoUnidades.historico.atual')}
            </span>
          )}
        </div>
        <ul className="mt-1 space-y-0.5">
          {lista.map((d, i) => (
            <li key={i} className="text-xs tabular-nums text-rl-subtle">{frase(d)}</li>
          ))}
        </ul>
        {resto > 0 && (
          <button type="button" onClick={() => setTudo((v) => !v)} className="mt-1 text-[11px] font-medium text-rl-purple hover:underline">
            {tudo ? t('orcamentoUnidades.historico.menos') : t('orcamentoUnidades.historico.mais', { count: resto })}
          </button>
        )}
      </div>
      {!atual && (
        <button
          type="button"
          onClick={() => onRestaurar(entrada, data(entrada.em))}
          title={t('orcamentoUnidades.historico.restaurar')}
          className="flex h-8 shrink-0 items-center gap-1.5 self-start rounded-lg border border-rl-border px-2.5 text-[11px] font-medium text-rl-muted transition-colors hover:border-rl-purple/40 hover:text-rl-text"
        >
          <RotateCcw className="h-3 w-3" />
          <span className="hidden sm:inline">{t('orcamentoUnidades.historico.restaurar')}</span>
        </button>
      )}
    </li>
  )
}

export default function HistoricoOrcamento({ historico, onRestaurar }) {
  const { t } = useI18n()
  const [aberto, setAberto] = useState(true)
  const total = historico?.length ?? 0

  return (
    <section className="glass-card overflow-hidden">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rl-purple/10">
          <History className="h-[18px] w-[18px] text-rl-purple" />
        </span>
        <h3 className="flex-1 text-base font-bold text-rl-text">
          {t('orcamentoUnidades.historico.titulo')}
          {total > 0 && <span className="ml-2 text-xs font-medium tabular-nums text-rl-muted">{total}</span>}
        </h3>
        <ChevronDown className={`h-4 w-4 text-rl-muted transition-transform ${aberto ? 'rotate-180' : ''}`} />
      </button>
      {aberto && (
        historico == null ? (
          <p className="border-t border-rl-border px-4 py-5 text-sm text-rl-muted">{t('orcamentoUnidades.historico.carregando')}</p>
        ) : total === 0 ? (
          <p className="border-t border-rl-border px-4 py-5 text-sm text-rl-muted">{t('orcamentoUnidades.historico.vazio')}</p>
        ) : (
          <ul className="divide-y divide-rl-border/70 border-t border-rl-border">
            {historico.map((h, i) => (
              <Entrada key={h.id} entrada={h} atual={i === 0} onRestaurar={onRestaurar} />
            ))}
          </ul>
        )
      )}
    </section>
  )
}
