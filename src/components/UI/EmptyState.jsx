/**
 * EmptyState — estado vazio padronizado
 *
 * Props:
 *   icon     — ReactNode (ícone grande, ex: <Users className="w-8 h-8" />)
 *   title    — string principal
 *   subtitle — string secundária (opcional)
 *   action   — ReactNode botão/link CTA (opcional)
 *   caixa    — moldura tracejada, para a lista vazia de um módulo
 *   className — classes extras no wrapper
 */
export default function EmptyState({ icon, title, subtitle, action, caixa = false, className = '' }) {
  return (
    <div className={`flex flex-col items-center justify-center text-center ${caixa ? 'rounded-xl border border-dashed border-rl-border bg-rl-surface/30 px-6 py-10' : 'py-12'} ${className}`}>
      {icon && <div className="text-rl-muted/40 mb-3">{icon}</div>}
      <p className="text-sm font-semibold text-rl-text">{title}</p>
      {subtitle && <p className="text-xs text-rl-muted mt-1 max-w-md">{subtitle}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
