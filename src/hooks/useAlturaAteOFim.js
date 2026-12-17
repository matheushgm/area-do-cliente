import { useLayoutEffect, useState } from 'react'

const MARGEM_INFERIOR = 24 // a mesma do py-6 da página do cliente
const ALTURA_MIN = 480

/** Altura que leva o elemento do ponto onde ele começa na página até o fim da tela. */
export function useAlturaAteOFim(ref) {
  const [altura, setAltura] = useState(null)
  useLayoutEffect(() => {
    const medir = () => {
      const el = ref.current
      if (!el) return
      const topo = el.getBoundingClientRect().top + window.scrollY
      setAltura(Math.max(ALTURA_MIN, Math.round(window.innerHeight - topo - MARGEM_INFERIOR)))
    }
    medir()
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  }, [ref])
  return altura
}
