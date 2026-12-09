import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n'

// Campos de número do Orçamento por unidade, no jeito de planilha: caixa compacta
// alinhada à direita, formata ao sair e mostra o número cru ao entrar.
//   formato 'moeda' (2 casas, prefixo R$) · 'pct' (até 2 casas, sufixo %) · 'qtd' (inteiro)
// `vazioEh`: o que um campo vazio grava (0 por padrão; null nas quantidades automáticas).

const CASAS = { moeda: 2, pct: 2, qtd: 0 }

function formatar(valor, formato, locale) {
  if (valor == null) return ''
  return Number(valor).toLocaleString(locale, {
    minimumFractionDigits: formato === 'moeda' ? 2 : 0,
    maximumFractionDigits: CASAS[formato],
  })
}

function ler(texto, decimalPonto) {
  const limpo = decimalPonto ? texto.replace(/,/g, '') : texto.replace(/\./g, '').replace(',', '.')
  const n = parseFloat(limpo.replace(/[^\d.-]/g, ''))
  return Number.isFinite(n) && n >= 0 ? n : null
}

export function CampoNumero({
  valor, onChange, formato = 'moeda', vazioEh = 0, placeholder, rotulo, className = '', largura = 'w-full',
}) {
  const { lang, locale } = useI18n()
  const decimalPonto = lang === 'en'
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState('')

  useEffect(() => {
    if (!editando) setTexto(formatar(valor, formato, locale))
  }, [valor, formato, locale, editando])

  function aoDigitar(e) {
    const bruto = e.target.value
    setTexto(bruto)
    if (bruto.trim() === '') { onChange(vazioEh); return }
    const n = ler(bruto, decimalPonto)
    if (n != null) onChange(formato === 'qtd' ? Math.round(n) : n)
  }

  function aoFocar(e) {
    setEditando(true)
    if (valor != null) {
      const cru = String(Number(Number(valor).toFixed(CASAS[formato])))
      setTexto(decimalPonto ? cru : cru.replace('.', ','))
    }
    const alvo = e.target
    requestAnimationFrame(() => alvo?.select())
  }

  const prefixo = formato === 'moeda'
  const sufixo = formato === 'pct'

  return (
    <span className={`relative inline-flex items-center ${largura} ${className}`}>
      {prefixo && (
        <span className="absolute left-2 text-[10px] font-semibold text-rl-muted pointer-events-none">R$</span>
      )}
      <input
        type="text"
        inputMode="decimal"
        value={texto}
        aria-label={rotulo}
        placeholder={placeholder}
        onFocus={aoFocar}
        onBlur={() => setEditando(false)}
        onChange={aoDigitar}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        className={`w-full rounded-lg border border-rl-border bg-rl-surface py-1.5 text-right text-[13px] tabular-nums text-rl-text outline-none transition-colors placeholder:text-rl-muted/70 hover:border-rl-purple/40 focus:border-rl-purple focus-visible:ring-2 focus-visible:ring-rl-purple/30 ${prefixo ? 'pl-7' : 'pl-2'} ${sufixo ? 'pr-5' : 'pr-2'}`}
      />
      {sufixo && (
        <span className="absolute right-1.5 text-[11px] text-rl-muted pointer-events-none">%</span>
      )}
    </span>
  )
}

export function CampoTexto({ valor, onChange, placeholder, rotulo, className = '', alinhar = 'left' }) {
  return (
    <input
      type="text"
      value={valor}
      aria-label={rotulo}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
      className={`w-full rounded-lg border border-rl-border bg-rl-surface px-2 py-1.5 text-[13px] text-rl-text outline-none transition-colors placeholder:text-rl-muted/70 hover:border-rl-purple/40 focus:border-rl-purple focus-visible:ring-2 focus-visible:ring-rl-purple/30 ${alinhar === 'right' ? 'text-right' : ''} ${className}`}
    />
  )
}
