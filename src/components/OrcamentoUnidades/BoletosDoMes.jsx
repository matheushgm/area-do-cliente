import { useState } from 'react'
import { Check, Copy, Receipt } from 'lucide-react'
import { useI18n } from '../../i18n'
import { fmtCurrency } from '../../lib/utils'
import { channelStyle } from '../CampaignPlanner/campaignHelpers'

// Quanto de boleto / Pix gerar em cada conta de anúncio no mês. Meta = uma conta
// para todas as unidades; Google = uma linha por conta (`boletosDoMes`).

const moeda = (v) => fmtCurrency(v, 2)
const CANAL = { meta: 'Meta Ads', google: 'Google Ads' }

function Linha({ linha }) {
  const { t, locale } = useI18n()
  const [copiado, setCopiado] = useState(false)
  const estilo = channelStyle(CANAL[linha.canal])

  function copiar() {
    // O número sem "R$", do jeito que o campo de valor do boleto aceita.
    const texto = linha.valor.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    navigator.clipboard?.writeText(texto).then(() => {
      setCopiado(true)
      setTimeout(() => setCopiado(false), 1800)
    }).catch(() => {})
  }

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rl-surface" style={{ boxShadow: `inset 3px 0 0 ${estilo.color}` }}>
        {estilo.logo && <img src={estilo.logo} alt="" width="16" height="16" className="h-4 w-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-rl-text">
          {CANAL[linha.canal]}
          <span className="font-normal text-rl-muted"> · {linha.conta || t('orcamentoUnidades.boletos.semConta')}</span>
          {linha.canal === 'meta' && (
            <span className="ml-2 rounded-full bg-rl-purple/10 px-2 py-0.5 text-[10px] font-semibold text-rl-purple">
              {t('orcamentoUnidades.boletos.contaUnica')}
            </span>
          )}
        </p>
        <p className="truncate text-[11px] text-rl-muted">
          {linha.unidades.map((u) => `${u.nome || '?'} ${moeda(u.valor)}`).join(' + ')}
        </p>
      </div>
      <div className="text-right">
        <p className="text-base font-bold tabular-nums text-rl-text">{moeda(linha.valor)}</p>
        <p className="text-[11px] tabular-nums text-rl-muted">
          {t('orcamentoUnidades.boletos.credito', { plataforma: moeda(linha.plataforma), imposto: moeda(linha.imposto) })}
        </p>
      </div>
      <button
        type="button"
        onClick={copiar}
        title={copiado ? t('orcamentoUnidades.boletos.copiado') : t('orcamentoUnidades.boletos.copiar')}
        aria-label={`${t('orcamentoUnidades.boletos.copiar')}: ${CANAL[linha.canal]} ${linha.conta}`}
        className="shrink-0 rounded-lg border border-rl-border p-2 text-rl-muted transition-colors hover:border-rl-purple/40 hover:text-rl-text"
      >
        {copiado ? <Check className="h-3.5 w-3.5 text-rl-green" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </li>
  )
}

export default function BoletosDoMes({ boletos, rotuloDoMes }) {
  const { t } = useI18n()
  return (
    <section className="glass-card overflow-hidden">
      <header className="flex items-start gap-3 border-b border-rl-border px-4 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rl-green/10">
          <Receipt className="h-[18px] w-[18px] text-rl-green" />
        </span>
        <div className="min-w-0">
          <h3 className="text-base font-bold leading-tight text-rl-text">{t('orcamentoUnidades.boletos.titulo', { mes: rotuloDoMes })}</h3>
          <p className="text-xs text-rl-muted">{t('orcamentoUnidades.boletos.subtitulo')}</p>
        </div>
      </header>

      {boletos.linhas.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-rl-muted">{t('orcamentoUnidades.boletos.vazio')}</p>
      ) : (
        <>
          <ul className="divide-y divide-rl-border/70">
            {boletos.linhas.map((l) => <Linha key={l.id} linha={l} />)}
          </ul>
          <footer className="border-t border-rl-border bg-rl-surface/60 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-rl-text">{t('orcamentoUnidades.boletos.total')}</p>
              <p className="text-lg font-bold tabular-nums text-rl-green">{moeda(boletos.total)}</p>
            </div>
            {boletos.fora.total > 0 && (
              <p className="mt-1 text-[11px] text-rl-muted">
                {t('orcamentoUnidades.boletos.fora', {
                  valor: moeda(boletos.fora.total),
                  disparo: moeda(boletos.fora.disparo),
                  whats: moeda(boletos.fora.custoWhats),
                  token: moeda(boletos.fora.tokenIa),
                })}
              </p>
            )}
          </footer>
        </>
      )}
    </section>
  )
}
