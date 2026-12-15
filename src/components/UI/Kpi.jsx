import { ArrowRight } from 'lucide-react'

const TIPO = {
  cartao: { caixa: 'glass-card p-4', label: 'text-xs', valor: 'text-xl sm:text-2xl font-bold' },
  interno: { caixa: 'rounded-xl bg-rl-surface p-3', label: 'text-xs', valor: 'text-xl font-bold' },
  denso: { caixa: 'ln-card min-h-[64px] px-3 py-2.5', label: 'text-2xs', valor: 'text-xl font-semibold' },
}
// .ln-card é declarado depois das utilities no index.css: o estado ativo vai inline.
const ATIVO = { borderColor: 'rgb(var(--rl-purple) / 0.5)', backgroundColor: 'rgb(var(--rl-purple) / 0.05)' }

/**
 * Número com rótulo. tipo: 'cartao' (solto na página), 'interno' (dentro de um cartão) ou
 * 'denso' (VertaTask / Atividades). `extra` fica ao lado do número (variação, "de 10"), `sub` na
 * linha de baixo, `children` é livre. `cor` = classe de texto do valor. Com `onClick` vira botão.
 */
export default function Kpi({ icon: Icon, label, valor, extra, sub, cor = 'text-rl-text', tipo = 'cartao', title, ariaLabel, onClick, ativo, acao, children }) {
  const t = TIPO[tipo]
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined} onClick={onClick} title={title} aria-label={ariaLabel}
      aria-pressed={onClick && ativo !== undefined ? ativo : undefined} style={ativo ? ATIVO : undefined}
      className={`${t.caixa} min-w-0 flex flex-col text-left ${onClick ? 'group/kpi transition-colors hover:border-rl-purple/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rl-purple' : ''}`}
    >
      <span className={`flex items-center gap-1.5 text-rl-muted ${t.label}`}>
        {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
        <span className="truncate">{label}</span>
      </span>
      <span className="flex items-baseline gap-x-2 flex-wrap mt-0.5 min-w-0">
        <span className={`tabular-nums leading-tight truncate ${t.valor} ${cor}`}>{valor}</span>
        {extra != null && <span className="text-xs text-rl-muted">{extra}</span>}
      </span>
      {sub && <span className="text-2xs text-rl-muted truncate mt-0.5" title={typeof sub === 'string' ? sub : undefined}>{sub}</span>}
      {children && <div className="text-xs text-rl-muted mt-1">{children}</div>}
      {acao && (
        <span className="mt-auto pt-2 inline-flex items-center gap-1 text-xs font-semibold text-rl-purple">
          {acao}<ArrowRight className="w-3.5 h-3.5 transition-transform group-hover/kpi:translate-x-0.5" />
        </span>
      )}
    </Tag>
  )
}
