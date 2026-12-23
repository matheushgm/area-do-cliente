// Leitor do portal para textos longos (produto, persona, oferta, landing page, anúncios do Google, ata):
// lista de itens + UM documento aberto, como as fichas do backoffice (Fichas/FichasModulo). Substitui os
// cartões empilhados com accordion dentro. O item aberto fica na URL (`?item=`).
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Tabs from '../UI/Tabs'

/** itens = [{ id, titulo, meta?, selo?, ...o que o documento precisar }]; children(item) desenha o documento. */
export function Leitor({ itens, label, children }) {
  const [params, setParams] = useSearchParams()
  const atual = itens.find((x) => String(x.id) === params.get('item')) || itens[0]
  const abrir = (id) => {
    setParams((p) => { const n = new URLSearchParams(p); n.set('item', id); return n }, { replace: true })
    window.scrollTo({ top: 0 }) // o documento novo começa do início, não na altura em que o anterior estava
  }
  const varios = itens.length > 1
  return (
    <div className={varios ? 'grid gap-5 xl:grid-cols-[220px_minmax(0,1fr)] items-start' : ''} style={{ '--leitura-topo': '5rem' }}>
      {varios && (
        <nav aria-label={label} className="flex xl:flex-col gap-1 overflow-x-auto -mx-1 px-1 py-1 xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto">
          {itens.map((x) => {
            const ativo = x.id === atual.id
            return (
              <button
                key={x.id} type="button" aria-current={ativo ? 'true' : undefined} onClick={() => abrir(x.id)}
                className={`text-left rounded-lg border px-3 py-2.5 min-w-[11rem] max-w-[16rem] xl:max-w-none shrink-0 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-rl-purple ${ativo ? 'bg-rl-card border-rl-border shadow-card' : 'border-transparent hover:bg-rl-surface'}`}
              >
                <span className="block text-sm font-semibold text-rl-text truncate xl:whitespace-normal xl:line-clamp-2">{x.titulo}</span>
                {x.meta && <span className="block text-xs text-rl-muted mt-0.5 truncate">{x.meta}</span>}
              </button>
            )
          })}
        </nav>
      )}
      {/* key: trocar de item recomeça a aba e a rolagem do documento */}
      <section key={atual.id} className="glass-card p-4 sm:p-6 min-w-0" aria-label={atual.titulo}>
        <header className="flex items-start justify-between gap-3 flex-wrap mb-5">
          <div className="min-w-0">
            <h3 className="text-xl font-bold text-rl-text break-words">{atual.titulo}</h3>
            {atual.meta && <p className="text-13 text-rl-muted mt-0.5">{atual.meta}</p>}
          </div>
          {atual.selo}
        </header>
        {children(atual)}
      </section>
    </div>
  )
}

/** abas = [{ id, label, n?, conteudo }]; só entram as que têm conteúdo, e com uma só não há barra. */
export function Abas({ abas, label, vazio = null }) {
  const com = abas.filter((a) => a.conteudo)
  const [aba, setAba] = useState(com[0]?.id)
  if (!com.length) return vazio
  if (com.length === 1) return com[0].conteudo
  return (
    <>
      <Tabs pequeno label={label} valor={aba} onChange={setAba} className="mb-5" opcoes={com.map(({ id, label: l, n }) => ({ id, label: l, n }))} />
      {com.find((a) => a.id === aba)?.conteudo}
    </>
  )
}

/** Pergunta à esquerda, resposta à direita, linha fina entre elas. valor = texto ou lista de textos. */
export function Linhas({ itens }) {
  return (
    <dl className="max-w-[80ch] divide-y divide-rl-border/60 text-sm leading-relaxed">
      {itens.map(({ rotulo, valor }, i) => (
        <div key={i} className="grid sm:grid-cols-[200px_minmax(0,1fr)] gap-x-6 gap-y-1 py-3">
          <dt className="text-rl-muted">{rotulo}</dt>
          <dd className="text-rl-text break-words whitespace-pre-wrap">
            {Array.isArray(valor)
              ? <ul className="space-y-1.5">{valor.map((v, j) => <li key={j}>{v}</li>)}</ul>
              : valor}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** Seção de um documento montado à mão (ata): entra no índice do ComIndice pelo `data-secao`. */
export function Secao({ titulo, children }) {
  return (
    <section data-secao className="scroll-mt-[var(--leitura-topo,1.5rem)]">
      <h4 className="text-base font-semibold text-rl-text mb-2">{titulo}</h4>
      {children}
    </section>
  )
}
