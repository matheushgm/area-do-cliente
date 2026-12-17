// Aviso da lista de clientes sobre a data fim dos programas (pedido do Matheus em
// 08/12/2026): quem termina no mês corrente, quem já passou da data fim e segue
// ativo e quantos programas ainda estão sem data fim. Clicar num cliente abre a
// página dele. Regra em src/lib/programaFim.js.
import { useState } from 'react'
import { CalendarClock, ChevronDown, ChevronUp } from 'lucide-react'
import { programasPorFim } from '../../lib/programaFim'
import { monthName } from '../../lib/growth'
import { useI18n } from '../../i18n'

function Chip({ p, rotulo, cor, onAbrir }) {
  return (
    <button
      type="button"
      onClick={() => onAbrir(p.id)}
      className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-xs font-medium transition-colors ${cor}`}
    >
      <span className="truncate max-w-[220px] text-rl-text">{p.companyName}</span>
      {rotulo && <span className="tabular-nums whitespace-nowrap">{rotulo}</span>}
    </button>
  )
}

export default function ProgramasFimBanner({ projects, onAbrir }) {
  const { t, locale } = useI18n()
  const [verSemData, setVerSemData] = useState(false)
  const { doMes, vencidos, semData } = programasPorFim(projects)
  if (doMes.length === 0 && vencidos.length === 0 && semData.length === 0) return null

  const data = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString(locale, { day: '2-digit', month: '2-digit' })
  const mes = monthName(new Date().getMonth())
  const alerta = doMes.length > 0 || vencidos.length > 0

  return (
    <div className={`glass-card border px-4 py-3 space-y-3 ${alerta ? 'border-rl-gold/40 bg-rl-gold/5' : 'border-rl-border'}`}>
      <div className="flex items-center gap-3">
        <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${alerta ? 'bg-rl-gold/15' : 'bg-rl-surface'}`}>
          <CalendarClock className={`w-4 h-4 ${alerta ? 'text-rl-gold' : 'text-rl-muted'}`} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-rl-text">
            {doMes.length > 0
              ? t('home.programasFim.terminamNoMes', { count: doMes.length, mes })
              : t('home.programasFim.nenhumNoMes', { mes })}
            {vencidos.length > 0 && (
              <span className="text-rl-red"> · {t('home.programasFim.vencidos', { count: vencidos.length })}</span>
            )}
          </p>
          <p className="text-xs text-rl-muted mt-0.5">{t('home.programasFim.dica')}</p>
        </div>
      </div>

      {doMes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {doMes.map((p) => (
            <Chip
              key={p.id}
              p={p}
              onAbrir={onAbrir}
              rotulo={p.passou
                ? t('home.programasFim.terminou', { data: data(p.fim) })
                : t('home.programasFim.termina', { data: data(p.fim) })}
              cor={p.passou
                ? 'border-rl-red/30 bg-rl-red/5 text-rl-red hover:bg-rl-red/10'
                : 'border-rl-gold/30 bg-rl-gold/5 text-rl-gold hover:bg-rl-gold/10'}
            />
          ))}
        </div>
      )}

      {vencidos.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-rl-red">{t('home.programasFim.vencidosTitulo')}</p>
          <div className="flex flex-wrap gap-2">
            {vencidos.map((p) => (
              <Chip
                key={p.id}
                p={p}
                onAbrir={onAbrir}
                rotulo={t('home.programasFim.terminou', { data: new Date(p.fim + 'T00:00:00').toLocaleDateString(locale) })}
                cor="border-rl-red/30 bg-rl-red/5 text-rl-red hover:bg-rl-red/10"
              />
            ))}
          </div>
        </div>
      )}

      {semData.length > 0 && (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => setVerSemData((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-rl-subtle hover:text-rl-text"
          >
            {t('home.programasFim.semData', { count: semData.length })}
            {verSemData ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {verSemData && (
            <div className="flex flex-wrap gap-2">
              {semData.map((p) => (
                <Chip
                  key={p.id}
                  p={p}
                  onAbrir={onAbrir}
                  cor="border-rl-border bg-rl-surface text-rl-muted hover:border-rl-purple/40"
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
