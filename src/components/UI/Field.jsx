/**
 * Field: rótulo + controle + dica (embaixo, para alinhar campos lado a lado).
 * `id` liga o rótulo ao controle. Sem id, use `envolve` quando houver UM controle
 * dentro: o rótulo passa a abraçá-lo. Com grupo de botões, deixe os dois de fora
 * (num <label>, clicar no texto acionaria o primeiro botão).
 */
export default function Field({ label, hint, required, id, envolve = false, denso = false, className = '', children }) {
  const Caixa = envolve ? 'label' : 'div'
  const Rotulo = id ? 'label' : envolve ? 'span' : 'p'
  return (
    <Caixa className={`block min-w-0 ${className}`}>
      <Rotulo htmlFor={id} className={denso ? 'ln-label' : 'label-field !mb-1.5'}>
        {label}{required && <span className="text-rl-red"> *</span>}
        {denso && hint && <span className="font-normal text-ln-t4/80"> · {hint}</span>}
      </Rotulo>
      {children}
      {!denso && hint && <span className="block text-xs text-rl-muted mt-1">{hint}</span>}
    </Caixa>
  )
}
