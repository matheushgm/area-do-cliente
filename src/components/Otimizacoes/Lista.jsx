// Coluna da esquerda: grupos com uma linha por otimização (ação, alvo e o número principal).
import { createElement, useEffect, useRef } from 'react'
import { MessageSquare } from 'lucide-react'
import { metricaPrincipal } from '../../lib/otimizacoesTela'
import { useI18n } from '../../i18n'
import { iconeDa, tituloAcao } from './comum'

function Linha({ item, ativo, porCliente, nome, nComentarios, onAbrir }) {
  const { t } = useI18n()
  const ref = useRef(null)
  useEffect(() => { if (ativo) ref.current?.scrollIntoView({ block: 'nearest' }) }, [ativo])
  const { s } = item
  const m = metricaPrincipal(s)
  const acao = tituloAcao(s, t)
  return (
    <button ref={ref} type="button" onClick={onAbrir} aria-current={ativo}
      className={`scroll-mt-9 w-full grid grid-cols-[16px_minmax(0,1fr)_auto] gap-x-2.5 gap-y-0.5 px-4 py-2.5 text-left border-b border-rl-border focus-visible:-outline-offset-2 ${ativo ? 'bg-rl-purple/10' : 'hover:bg-rl-surface'}`}>
      {createElement(iconeDa(item.regra), { className: `w-4 h-4 mt-0.5 ${s.prioridade === 'urgente' ? 'text-rl-red' : 'text-rl-muted'}` })}
      <span className="text-sm font-semibold text-rl-text leading-snug">
        {porCliente ? acao : nome}
        {s.prioridade === 'urgente' && <span className="sr-only"> ({t('otimizacoes.urgente')})</span>}
      </span>
      <span className={`text-13 font-semibold tabular-nums whitespace-nowrap ${m?.bom == null ? 'text-rl-subtle' : m.bom ? 'text-rl-green' : 'text-rl-red'}`} title={m?.label}>{m?.texto}</span>
      <span className="col-start-2 text-xs text-rl-muted truncate" title={item.alvo}>{porCliente ? item.alvo : `${acao} · ${item.alvo}`}</span>
      {nComentarios > 0 && <span className="inline-flex items-center justify-end gap-1 text-xs text-rl-muted" title={t('otimizacoes.comentarios.n', { count: nComentarios })}><MessageSquare className="w-3 h-3" /> {nComentarios}</span>}
    </button>
  )
}

/** grupos = [{ id, titulo, itens, porCliente }] */
export default function Lista({ grupos, ativoId, nomeDe, comentariosPorChave, onAbrir }) {
  return grupos.map((g) => (
    <section key={g.id} aria-label={g.titulo}>
      <h2 className="sticky top-0 z-[1] flex items-center justify-between gap-3 px-4 py-1.5 bg-rl-surface border-b border-rl-border text-xs font-semibold text-rl-subtle !font-sans !tracking-normal">
        <span className="truncate">{g.titulo}</span>
        <span className="text-rl-muted tabular-nums">{g.itens.length}</span>
      </h2>
      {g.itens.map((i) => (
        <Linha key={i.id} item={i} ativo={i.id === ativoId} porCliente={g.porCliente} nome={nomeDe(i.projectId, i)}
          nComentarios={comentariosPorChave?.get(i.id)?.length || 0} onAbrir={() => onAbrir(i.id)} />
      ))}
    </section>
  ))
}
