import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Info } from 'lucide-react'

// Peças do bento, usadas pelas duas visualizações da Inicial (Resultados e Colaboradores):
// fundo navy da Verta, cartões neutros (`CARTAO`) e cartões coloridos (`COR`), só com tokens rl-*.
// `sobre` diz onde a peça está: 'claro' (cartão neutro) | 'cor' (cartão com texto branco) |
// 'amarelo' (cartão com texto navy) | 'navy' (fundo da página).

export const FUNDO = {
  className: 'bg-rl-navy text-white',
  style: { backgroundImage: 'radial-gradient(1100px 520px at 12% -8%, rgb(var(--rl-fill) / .38), transparent 62%), radial-gradient(900px 480px at 100% 0%, rgb(var(--rl-fill) / .16), transparent 60%)' },
}

export const CARTAO = 'rounded-2xl bg-rl-card text-rl-text border border-rl-border shadow-card'
export const FRACO = 'text-rl-muted'
export const LINHA = 'bg-rl-surface hover:bg-rl-border/60 border-rl-border'
export const DIVISOR = 'border-rl-border'
export const BOTAO_NAVY = 'inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/15 hover:border-white/25 transition disabled:opacity-60'

export const COR = {
  azul: 'bg-rl-fill text-white',
  vermelho: 'bg-rl-red-fill text-white',
  verde: 'bg-rl-green-fill text-white',
  amarelo: 'bg-rl-yellow text-rl-navy',
}

const SEGMENTO = {
  claro: { caixa: 'bg-rl-surface border-rl-border', on: 'bg-rl-text text-rl-card', off: 'text-rl-muted hover:text-rl-text' },
  cor: { caixa: 'bg-black/15 border-white/20', on: 'bg-white text-rl-navy', off: 'text-white/85 hover:text-white' },
  amarelo: { caixa: 'bg-rl-navy/10 border-rl-navy/15', on: 'bg-rl-navy text-white', off: 'text-rl-navy/75 hover:text-rl-navy' },
  navy: { caixa: 'bg-white/10 border-white/15', on: 'bg-white text-rl-navy', off: 'text-white/75 hover:text-white' },
}

/** Seletor em pílulas. */
export function Segmento({ opcoes, valor, onChange, sobre = 'claro', rotulo }) {
  const c = SEGMENTO[sobre]
  return (
    <div role="radiogroup" aria-label={rotulo} className={`inline-flex items-center rounded-full border p-0.5 text-2xs font-medium ${c.caixa}`}>
      {opcoes.map((o) => (
        <button
          key={o.v} type="button" role="radio" aria-checked={valor === o.v} onClick={() => onChange(o.v)}
          className={`px-2.5 py-1 rounded-full transition whitespace-nowrap ${valor === o.v ? c.on : c.off}`}
        >
          {o.l}
        </button>
      ))}
    </div>
  )
}

const CHIP_INFO = {
  claro: 'bg-rl-surface border-rl-border text-rl-muted',
  cor: 'bg-white/15 border-white/25 text-white',
  amarelo: 'bg-rl-navy/10 border-rl-navy/15 text-rl-navy',
}

/** Ícone "i": abre a explicação da regra. Fecha no clique fora e no Esc. */
export function InfoRegra({ titulo, itens, rodape, rotuloBotao, sobre = 'claro' }) {
  const [aberto, setAberto] = useState(false)
  const [desloca, setDesloca] = useState(0)
  const ref = useRef(null)
  const caixa = useRef(null)
  // A caixa nasce alinhada ao ícone e anda para a esquerda o necessário para caber
  // na tela (perto da borda direita, e no celular), sem passar da borda esquerda.
  useLayoutEffect(() => {
    if (!aberto || !caixa.current || !ref.current) return
    const x = ref.current.getBoundingClientRect().left
    // No celular a própria caixa alarga o layout (innerWidth cresce): vale a área visível.
    const tela = Math.min(window.innerWidth, window.visualViewport?.width || Infinity, document.documentElement.clientWidth)
    const alvo = Math.max(8, Math.min(x, tela - 8 - caixa.current.offsetWidth))
    setDesloca(alvo - x)
  }, [aberto])
  useEffect(() => {
    if (!aberto) return undefined
    const fora = (e) => { if (ref.current && !ref.current.contains(e.target)) setAberto(false) }
    const esc = (e) => { if (e.key === 'Escape') setAberto(false) }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc) }
  }, [aberto])
  return (
    <span ref={ref} className="relative inline-flex">
      <button
        type="button" onClick={() => setAberto((v) => !v)} aria-label={rotuloBotao} aria-expanded={aberto} title={rotuloBotao}
        className={`grid place-items-center w-5 h-5 rounded-full border transition hover:scale-105 ${CHIP_INFO[sobre]}`}
      >
        <Info className="w-3 h-3" />
      </button>
      {aberto && (
        <span ref={caixa} role="dialog" style={{ left: desloca }} className="absolute top-7 z-30 w-[min(360px,80vw)] rounded-2xl border border-rl-border bg-rl-card p-4 text-left normal-case tracking-normal shadow-xl">
          <span className="block text-xs font-semibold text-rl-text">{titulo}</span>
          <span className="mt-2.5 block space-y-2.5">
            {itens.map((it) => (
              <span key={it.nome} className="block">
                <span className="block text-xs font-medium text-rl-text">{it.nome}</span>
                <span className="block text-2xs font-normal leading-relaxed text-rl-muted">{it.regra}</span>
              </span>
            ))}
          </span>
          {rodape && <span className="mt-3 block border-t border-rl-border pt-2.5 text-2xs leading-relaxed text-rl-muted">{rodape}</span>}
        </span>
      )}
    </span>
  )
}

export function Esqueleto({ className = '' }) {
  return <div className={`rounded-2xl bg-white/[.07] border border-white/10 animate-pulse ${className}`} />
}
