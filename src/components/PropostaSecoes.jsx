import { PROPOSTA_SECTIONS, PROPOSTA_DEFAULTS } from '../lib/propostaComercial'
import { useI18n } from '../i18n'

// Seções do roteiro da Proposta Comercial, usadas pelo módulo interno
// (PropostaComercialModule) e pelo link do cliente (/proposta/:token).
// Sem AppContext de propósito: a página pública não carrega o estado do app.

// Monta o estado inicial: valor salvo tem prioridade; se o campo nunca foi
// salvo (undefined), usa a fala-modelo (default). String vazia salva é mantida,
// permitindo que o usuário apague um default propositalmente.
export function propostaInicial(saved = {}) {
  const out = {}
  for (const sec of PROPOSTA_SECTIONS) {
    for (const f of sec.campos) {
      out[f.id] = saved[f.id] ?? PROPOSTA_DEFAULTS[f.id] ?? ''
    }
  }
  return out
}

export default function PropostaSecoes({ data, onChange }) {
  const { t } = useI18n()
  return PROPOSTA_SECTIONS.map((sec) => {
    const isSlide = sec.tipo === 'SLIDE'
    return (
      <div key={sec.n} className="glass-card p-5 space-y-4">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="text-sm font-extrabold text-rl-cyan tabular-nums">
            {String(sec.n).padStart(2, '0')}
          </span>
          <h3 className="text-base font-bold text-rl-text">{sec.titulo}</h3>
          <span
            className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
              isSlide
                ? 'bg-rl-purple/15 text-rl-purple border-rl-purple/30'
                : 'bg-rl-surface text-rl-muted border-rl-border/50'
            }`}
          >
            {isSlide ? t('proposta.slide') : t('proposta.momento')}
          </span>
        </div>

        {sec.descricao && (
          <p className="text-xs text-rl-muted -mt-2 leading-snug">{sec.descricao}</p>
        )}

        <div className="space-y-4">
          {sec.campos.map((f) => (
            <div key={f.id}>
              <label className="label-field mb-1.5">
                {f.label}
                {f.hint && (
                  <span className="ml-2 text-[10px] text-rl-muted font-normal normal-case">
                    {f.hint}
                  </span>
                )}
              </label>
              {f.tipo === 'textarea' ? (
                <textarea
                  value={data[f.id] || ''}
                  onChange={(e) => onChange(f.id, e.target.value)}
                  rows={f.rows || 3}
                  className="input-field w-full text-sm resize-none leading-relaxed"
                />
              ) : (
                <input
                  type="text"
                  value={data[f.id] || ''}
                  onChange={(e) => onChange(f.id, e.target.value)}
                  className="input-field w-full text-sm"
                />
              )}
            </div>
          ))}
        </div>
      </div>
    )
  })
}
