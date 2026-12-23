// Coluna da esquerda: grupos com uma linha por otimização (caixa de seleção, ação, alvo e o número principal).
import { createElement, useEffect, useRef } from 'react'
import { MessageSquare } from 'lucide-react'
import { metricaPrincipal, temDecisaoEmMassa } from '../../lib/otimizacoesTela'
import { useI18n } from '../../i18n'
import { iconeDa, tituloAcao } from './comum'

/** Caixa que marca uma ou várias linhas; com só parte delas marcada, fica no meio-termo. */
export function Marca({ ids, marcados, onMarcar, disabled, className = '', children, ...resto }) {
  const n = ids.filter((id) => marcados.has(id)).length
  return (
    <label className={`flex cursor-pointer ${className}`}>
      <input type="checkbox" checked={n > 0 && n === ids.length} disabled={disabled} onChange={() => onMarcar(ids, n < ids.length)}
        ref={(el) => { if (el) el.indeterminate = n > 0 && n < ids.length }} className="w-4 h-4 shrink-0 accent-rl-purple cursor-pointer" {...resto} />
      {children}
    </label>
  )
}

function Linha({ item, ativo, porCliente, nome, nComentarios, onAbrir, marca }) {
  const { t } = useI18n()
  const ref = useRef(null)
  useEffect(() => { if (ativo) ref.current?.scrollIntoView({ block: 'nearest' }) }, [ativo])
  const { s } = item
  const m = metricaPrincipal(s)
  const acao = tituloAcao(s, t)
  return (
    <div ref={ref} className={`scroll-mt-9 flex border-b border-rl-border ${ativo ? 'bg-rl-purple/10' : 'hover:bg-rl-surface'}`}>
      {marca && temDecisaoEmMassa(item) && <Marca ids={[item.id]} {...marca} className="pl-4 pr-1 pt-3" aria-label={t('otimizacoes.massa.marcar', { item: `${nome}, ${acao}, ${item.alvo}` })} />}
      <button type="button" onClick={onAbrir} aria-current={ativo}
        className="flex-1 min-w-0 grid grid-cols-[16px_minmax(0,1fr)_auto] gap-x-2.5 gap-y-0.5 pl-2.5 pr-4 py-2.5 text-left focus-visible:-outline-offset-2">
      {createElement(iconeDa(item.regra), { className: `w-4 h-4 mt-0.5 ${s.prioridade === 'urgente' ? 'text-rl-red' : 'text-rl-muted'}` })}
      <span className="text-sm font-semibold text-rl-text leading-snug">
        {porCliente ? acao : nome}
        {s.prioridade === 'urgente' && <span className="sr-only"> ({t('otimizacoes.urgente')})</span>}
      </span>
      <span className={`text-13 font-semibold tabular-nums whitespace-nowrap ${m?.bom == null ? 'text-rl-subtle' : m.bom ? 'text-rl-green' : 'text-rl-red'}`} title={m?.label}>{m?.texto}</span>
      <span className="col-start-2 text-xs text-rl-muted truncate" title={item.alvo}>{porCliente ? item.alvo : `${acao} · ${item.alvo}`}</span>
      {nComentarios > 0 && <span className="inline-flex items-center justify-end gap-1 text-xs text-rl-muted" title={t('otimizacoes.comentarios.n', { count: nComentarios })}><MessageSquare className="w-3 h-3" /> {nComentarios}</span>}
      </button>
    </div>
  )
}

/** grupos = [{ id, titulo, itens, porCliente }]; marca = { marcados, onMarcar, disabled } da seleção em massa. */
export default function Lista({ grupos, ativoId, nomeDe, comentariosPorChave, onAbrir, marca }) {
  const { t } = useI18n()
  const marcaveis = (g) => g.itens.filter(temDecisaoEmMassa).map((i) => i.id)
  return grupos.map((g) => (
    <section key={g.id} aria-label={g.titulo}>
      <h2 className="sticky top-0 z-[1] flex items-center justify-between gap-3 px-4 py-1.5 bg-rl-surface border-b border-rl-border text-xs font-semibold text-rl-subtle !font-sans !tracking-normal">
        {marcaveis(g).length > 0
          ? <Marca ids={marcaveis(g)} {...marca} className="min-w-0 flex-1 items-center gap-2.5" aria-label={t('otimizacoes.massa.marcarGrupo', { grupo: g.titulo })}><span className="truncate">{g.titulo}</span></Marca>
          : <span className="truncate">{g.titulo}</span>}
        <span className="text-rl-muted tabular-nums">{g.itens.length}</span>
      </h2>
      {g.itens.map((i) => (
        <Linha key={i.id} item={i} ativo={i.id === ativoId} porCliente={g.porCliente} nome={nomeDe(i.projectId, i)}
          nComentarios={comentariosPorChave?.get(i.id)?.length || 0} onAbrir={() => onAbrir(i.id)} marca={marca} />
      ))}
    </section>
  ))
}
