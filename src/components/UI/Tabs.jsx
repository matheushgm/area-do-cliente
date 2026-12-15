/**
 * Tabs: grupo de opções em que uma fica ativa (abas, modo, filtro rápido).
 * opcoes = [{ id, label, icon?: Componente, n?: contador, title? }]
 */
export default function Tabs({ opcoes, valor, onChange, label, pequeno = false, className = '' }) {
  return (
    <div role="group" aria-label={label} className={`inline-flex items-center gap-1 rounded-lg border border-rl-border bg-rl-surface p-0.5 max-w-full overflow-x-auto ${className}`}>
      {opcoes.map(({ id, label: rotulo, icon: Icon, n, title }) => {
        const ativa = id === valor
        return (
          <button
            key={id} type="button" aria-pressed={ativa} title={title} onClick={() => onChange(id)}
            className={`inline-flex items-center gap-1.5 rounded-md whitespace-nowrap font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-rl-purple ${
              pequeno ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-13'
            } ${ativa ? 'bg-rl-card text-rl-text shadow-sm ring-1 ring-rl-border' : 'text-rl-muted hover:text-rl-text'}`}
          >
            {Icon && <Icon className="w-3.5 h-3.5" />}
            {rotulo}
            {n != null && <span className="text-2xs tabular-nums text-rl-muted">{n}</span>}
          </button>
        )
      })}
    </div>
  )
}
