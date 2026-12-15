/** Cartão com título. `denso` = cartão do VertaTask / Atividades (dentro do escopo .ln). */
export default function Section({ title, subtitle, right, denso = false, className = '', children }) {
  return (
    <section className={`${denso ? 'ln-card p-4' : 'glass-card p-5'} min-w-0 ${className}`}>
      {(title || right) && (
        <div className={`flex items-start justify-between gap-3 flex-wrap ${denso ? 'mb-3' : 'mb-4'}`}>
          <div className="min-w-0">
            {title && <h3 className={`${denso ? 'text-13' : 'text-sm'} font-semibold text-rl-text`}>{title}</h3>}
            {subtitle && <p className="text-xs text-rl-muted mt-0.5">{subtitle}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  )
}
