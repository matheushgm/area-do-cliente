// A única janela por cima da página (docs/design-system.md, "Janelas"). Cuida do fundo escuro, do Esc,
// do clique fora e da rolagem da página atrás; quem usa só escreve o conteúdo.
//   tipo: 'centro' (padrão) | 'lado' (painel à direita, tela cheia no celular)
//       | 'gaveta' (menu à esquerda) | 'visor' (tela cheia escura: anexo, imagem, modelo de página)
//       | 'tour' (camada transparente do <Tour>, que desenha o próprio escurecimento)
//   acima: fica sobre as outras janelas, num portal, e segura o Esc antes dos atalhos da tela.
//          Use em confirmação; o visor já é assim.
// O que sobrar (role, aria-label…) vai para o painel. Janela sem título visível precisa de aria-label.
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

const MAX_WIDTH_MAP = {
  sm:  'max-w-sm',
  md:  'max-w-md',
  lg:  'max-w-lg',
  xl:  'max-w-xl',
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-3xl',
  '4xl': 'max-w-4xl',
  '6xl': 'max-w-6xl',
}

const TIPOS = {
  centro: { fundo: 'items-center justify-center p-4 bg-black/70', painel: 'glass-card w-full p-6 border border-rl-border animate-slide-up shadow-2xl' },
  lado:   { fundo: 'justify-end bg-black/30', painel: 'w-full h-full bg-rl-card shadow-xl overflow-y-auto animate-slide-in' },
  gaveta: { fundo: 'bg-black/60', painel: 'flex flex-col w-72 max-w-[85vw] h-full bg-rl-card border-r border-rl-border overflow-y-auto animate-slide-up' },
  visor:  { fundo: 'bg-black/85', painel: 'w-full h-full flex flex-col' },
  tour:   { fundo: '', painel: 'w-full h-full outline-none' },
}

// Janelas abertas, a última por cima: o Esc é só dela.
const abertas = []
let rolagemAntes = ''

export default function Modal({ onClose, tipo = 'centro', maxWidth = 'md', acima = tipo === 'visor', className = '', children, ...resto }) {
  const fechar = useRef(onClose)
  useEffect(() => { fechar.current = onClose })

  useEffect(() => {
    const eu = {}
    if (!abertas.length) { rolagemAntes = document.body.style.overflow }
    abertas.push(eu)
    // a gaveta some por CSS quando a tela alarga; travar a rolagem deixaria a página presa
    if (tipo !== 'gaveta') document.body.style.overflow = 'hidden'
    const tecla = (e) => {
      if (e.key !== 'Escape' || abertas.at(-1) !== eu) return
      if (acima) { e.stopPropagation(); e.preventDefault() }
      fechar.current?.()
    }
    window.addEventListener('keydown', tecla, acima)
    return () => {
      window.removeEventListener('keydown', tecla, acima)
      abertas.splice(abertas.indexOf(eu), 1)
      if (!abertas.length) document.body.style.overflow = rolagemAntes
    }
  }, [tipo, acima])

  const visor = tipo === 'visor'
  const largura = tipo === 'centro' || tipo === 'lado' ? MAX_WIDTH_MAP[maxWidth] : ''
  const janela = (
    // !m-0: num pai com space-y a janela herdaria a margem e não cobriria o topo
    <div className={`fixed inset-0 !m-0 ${acima ? 'z-[100]' : 'z-50'} flex ${TIPOS[tipo].fundo}`}>
      {!visor && <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />}
      {/* no visor o painel cobre o fundo: clicar fora do conteúdo (que para o clique) fecha */}
      <div role="dialog" aria-modal="true" onClick={visor ? onClose : undefined} className={`relative ${TIPOS[tipo].painel} ${largura} ${className}`} {...resto}>
        {children}
      </div>
    </div>
  )
  return acima ? createPortal(janela, document.body) : janela
}
