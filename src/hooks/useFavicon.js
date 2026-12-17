import { useEffect } from 'react'

// Troca o favicon enquanto a tela está montada e devolve o anterior ao sair.
// O padrão do app está no index.html (<link rel="icon">).
export function useFavicon(href, type = 'image/svg+xml') {
  useEffect(() => {
    const link = document.querySelector('link[rel="icon"]')
    if (!link || !href) return
    const antes = { href: link.getAttribute('href'), type: link.getAttribute('type') }
    link.setAttribute('href', href)
    link.setAttribute('type', type)
    return () => {
      link.setAttribute('href', antes.href)
      if (antes.type) link.setAttribute('type', antes.type)
      else link.removeAttribute('type')
    }
  }, [href, type])
}

export const FAVICON_VERTATASK = '/vertatask-icone.svg'
