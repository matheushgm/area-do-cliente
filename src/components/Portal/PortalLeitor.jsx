// Leitor do portal para textos longos (produto, persona, oferta, landing page, anúncios do Google, ata):
// UM documento aberto por vez, como as fichas do backoffice (Fichas/FichasModulo); troca-se de item pelo
// TrocaItem do cabeçalho, sem coluna de lista. O item aberto fica na URL (`?item=`).
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Tabs from '../UI/Tabs'
import TrocaItem from '../UI/TrocaItem'

/** itens = [{ id, titulo, meta?, selo?, ...o que o documento precisar }]; children(item) desenha o documento. */
export function Leitor({ itens, label, children }) {
  const [params, setParams] = useSearchParams()
  const atual = itens.find((x) => String(x.id) === params.get('item')) || itens[0]
  const abrir = (id) => {
    setParams((p) => { const n = new URLSearchParams(p); n.set('item', id); return n }, { replace: true })
    window.scrollTo({ top: 0 }) // o documento novo começa do início, não na altura em que o anterior estava
  }
  return (
    // key: trocar de item recomeça a aba do documento
    <section key={atual.id} className="glass-card p-4 sm:p-6 min-w-0" aria-label={atual.titulo} style={{ '--leitura-topo': '5rem' }}>
      <header className="mb-5">
        <TrocaItem rotulo={label} itens={itens.map((x) => ({ id: x.id, titulo: x.titulo, detalhe: x.meta }))} atual={atual.id} onIr={abrir} />
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h3 className="text-xl font-bold text-rl-text break-words">{atual.titulo}</h3>
            {atual.meta && <p className="text-13 text-rl-muted mt-0.5">{atual.meta}</p>}
          </div>
          {atual.selo}
        </div>
      </header>
      {children(atual)}
    </section>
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
