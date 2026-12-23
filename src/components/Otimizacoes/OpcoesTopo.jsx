// Troca do vídeo de topo: os Reels do cliente que o agente separou, do melhor gancho para o pior.
// A pessoa marca um e aprova; o id vai em payload.substituto_escolhido (src/lib/topoSubstituto.js).
import { useState } from 'react'
import { ExternalLink, Film } from 'lucide-react'
import { opcaoMarcada, opcoesDe } from '../../lib/topoSubstituto'
import { linkSeguro } from '../../lib/otimizacoesTela'
import { useI18n } from '../../i18n'

// A capa vem do Instagram e o endereço vence depois de alguns dias: sem ela, fica o ícone.
function Capa({ src }) {
  const [falhou, setFalhou] = useState(false)
  return (
    <span className="relative w-16 sm:w-20 aspect-[9/16] shrink-0 rounded-lg overflow-hidden bg-rl-surface grid place-items-center text-rl-muted">
      {linkSeguro(src) && !falhou
        ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFalhou(true)} className="absolute inset-0 w-full h-full object-cover" />
        : <Film className="w-5 h-5" />}
    </span>
  )
}

export default function OpcoesTopo({ d, escolha, onEscolher }) {
  const { t, locale } = useI18n()
  const marcada = opcaoMarcada(d, escolha)
  const { busca } = d.payload
  const decidido = !onEscolher
  const n = (v, casas = 0) => Number(v).toLocaleString(locale, { maximumFractionDigits: casas })
  const lista = decidido ? [marcada] : opcoesDe(d)
  return (
    <section>
      <h3 className="text-13 font-semibold text-rl-text">{t(decidido ? 'otimizacoes.troca.escolhido' : 'otimizacoes.troca.titulo')}</h3>
      {!decidido && busca?.corte != null && <p className="text-xs text-rl-muted mt-0.5">{t('otimizacoes.troca.explica', { perfil: busca.perfil || '-', corte: n(busca.corte) })}</p>}
      <div role={decidido ? undefined : 'radiogroup'} aria-label={t('otimizacoes.troca.titulo')} className="mt-3 space-y-2">
        {lista.map((o) => {
          const ativa = o.id === marcada.id
          return (
            <div key={o.id} className={`rounded-xl border p-3 transition-colors ${ativa && !decidido ? 'border-rl-purple bg-rl-purple/5' : 'border-rl-border'}`}>
              <label className={`flex gap-3 ${decidido ? '' : 'cursor-pointer'}`}>
                {!decidido && <input type="radio" name={`troca-${d.id}`} checked={ativa} onChange={() => onEscolher(o.id)} className="mt-1 accent-rl-purple shrink-0" />}
                <Capa src={o.capa} />
                <span className="min-w-0 flex-1 text-13">
                  <span className="block font-semibold text-rl-text tabular-nums">{t('otimizacoes.troca.gancho', { pct: n(o.gancho) })}</span>
                  <span className="block text-xs text-rl-muted tabular-nums">
                    {t('otimizacoes.troca.numeros', { views: n(o.views), data: new Date(o.publicado_em).toLocaleDateString(locale, { day: '2-digit', month: '2-digit' }) })}
                    {o.tempo_medio != null && ` · ${t('otimizacoes.troca.tempo', { s: n(o.tempo_medio, 1) })}`}
                  </span>
                  {o.porque && <span className="block text-rl-subtle mt-1.5 [overflow-wrap:anywhere]">{o.porque}</span>}
                  {o.legenda && <span className="line-clamp-2 text-xs text-rl-muted mt-1 [overflow-wrap:anywhere]">{o.legenda}</span>}
                </span>
              </label>
              {linkSeguro(o.permalink) && (
                <a href={o.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-13 font-semibold text-rl-purple hover:underline mt-2">
                  {t('otimizacoes.troca.abrir')} <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )
        })}
      </div>
      {!decidido && busca?.botao && <p className="text-xs text-rl-muted mt-2">{t('otimizacoes.troca.semBotao')}</p>}
    </section>
  )
}
