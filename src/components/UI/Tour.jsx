// Tour guiado: escurece a tela, destaca um elemento por passo e explica num cartão ao lado.
//   passos: [{ alvo, titulo, texto, itens?, fim? }]   alvo = valor do atributo data-tour do elemento;
//     itens = [{ nome, texto }] vira lista depois do texto, e fim é a frase depois dela
//   rotulos: { rotulo, passo, pular, anterior, proximo, concluir }
// Nada atrás do tour recebe clique nem foco, então nenhum passo dispara ação da tela.
// Setas passam os passos e Esc fecha. Sem o elemento na tela, o cartão aparece no centro.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { posicionar } from '../../lib/tour'
import Modal from './Modal'

const achar = (alvo) => document.querySelector(`[data-tour="${alvo}"]`)

export default function Tour({ passos, indice, onIr, onFechar, rotulos }) {
  const i = Math.min(indice, passos.length - 1)
  const passo = passos[i]
  const cartao = useRef(null)
  const proximo = useRef(null)
  const [pos, setPos] = useState(null)

  // o tour vive num portal fora do #root: com a página inerte, o Tab não escapa dele
  useEffect(() => {
    const raiz = document.getElementById('root')
    const antes = document.activeElement
    if (raiz) raiz.inert = true
    return () => { if (raiz) raiz.inert = false; antes?.focus?.() }
  }, [])

  useLayoutEffect(() => {
    const el = achar(passo.alvo)
    el?.scrollIntoView({ block: el.offsetHeight > window.innerHeight * 0.6 ? 'start' : 'center', inline: 'nearest' })
    proximo.current?.focus({ preventScroll: true })
    // mede a cada quadro: acompanha rolagem, animação da janela e mudança de tamanho
    let quadro
    const medir = () => {
      const r = achar(passo.alvo)?.getBoundingClientRect()
      const c = cartao.current
      const p = posicionar(r && { x: r.x, y: r.y, l: r.width, a: r.height }, { l: c.offsetWidth, a: c.offsetHeight }, { l: document.documentElement.clientWidth, a: window.innerHeight })
      setPos((a) => (JSON.stringify(a) === JSON.stringify(p) ? a : p))
      quadro = requestAnimationFrame(medir)
    }
    medir()
    return () => cancelAnimationFrame(quadro)
  }, [passo.alvo])

  const ultimo = i === passos.length - 1
  const ir = (n) => { if (n >= 0 && n < passos.length) onIr(n) }
  function tecla(e) {
    if (e.key === 'ArrowRight') ir(i + 1)
    else if (e.key === 'ArrowLeft') ir(i - 1)
    // uma janela aberta pelo próprio passo fica por cima na pilha do Modal e levaria o Esc
    else if (e.key === 'Escape') onFechar()
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  const r = pos?.recorte
  return (
    <Modal tipo="tour" acima onClose={onFechar} aria-label={rotulos.rotulo} tabIndex={-1} onKeyDown={tecla}>
      {r
        ? <div aria-hidden="true" className="absolute rounded-xl ring-2 ring-rl-purple shadow-[0_0_0_200vmax_black] shadow-black/60" style={{ left: r.x, top: r.y, width: r.l, height: r.a }} />
        : <div aria-hidden="true" className="absolute inset-0 bg-black/60" />}
      <div ref={cartao} className="absolute w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-rl-card border border-rl-border shadow-xl p-5" style={{ left: pos?.cartao.x ?? 0, top: pos?.cartao.y ?? 0 }}>
        <div aria-live="polite">
          <p className="text-xs font-semibold text-rl-muted tabular-nums">{rotulos.passo(i + 1, passos.length)}</p>
          <h2 className="text-base font-bold text-rl-text mt-1">{passo.titulo}</h2>
          <p className="text-sm text-rl-subtle mt-1.5">{passo.texto}</p>
          {passo.itens && (
            <ul className="mt-2.5 space-y-2 text-sm text-rl-subtle">
              {passo.itens.map((x) => <li key={x.nome}><strong className="font-semibold text-rl-text">{x.nome}:</strong> {x.texto}</li>)}
            </ul>
          )}
          {passo.fim && <p className="text-sm font-semibold text-rl-text mt-3">{passo.fim}</p>}
        </div>
        <div className="flex items-center gap-2 mt-4">
          {!ultimo && <button type="button" onClick={onFechar} className="btn-ghost btn-sm -ml-2">{rotulos.pular}</button>}
          <div className="ml-auto flex gap-2">
            {i > 0 && <button type="button" onClick={() => ir(i - 1)} className="btn-secondary btn-sm">{rotulos.anterior}</button>}
            <button ref={proximo} type="button" onClick={() => (ultimo ? onFechar() : ir(i + 1))} className="btn-primary btn-sm">{ultimo ? rotulos.concluir : rotulos.proximo}</button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
