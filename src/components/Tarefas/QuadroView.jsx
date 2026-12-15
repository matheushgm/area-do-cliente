// Visualização "Quadro" (kanban) no visual do Linear: uma coluna por grupo,
// cards ln-card e arrastar entre colunas para mudar status ou prioridade. Agrupado por
// status, só aceita soltar em status que existem na lista da tarefa (ctx.statusesDe:
// Minhas/Todas juntam listas com status diferentes).
import { useState, useCallback } from 'react'
import { Plus, CornerDownRight, ListChecks, MessageSquare, Paperclip } from 'lucide-react'
import { ordenarItens, progressoChecklists, PRIORIDADES, TIPOS_TAREFA, rotuloTipoTarefa } from '../../lib/tarefas'
import { useI18n } from '../../i18n'
import { Avatares, DataCampo, limitesVencimento, propsRecorrencia, PrioridadeCampo, AdicionarInline, Chip, StatusIcon, FOCO } from './Campos'
import { MaisLinhas } from './ListaView'

const CARTOES_POR_VEZ = 50 // por coluna; o resto entra conforme a rolagem, como na Lista

function Card({ item, filhos, ctx, arrastavel, onArrastar }) {
  const { t: tr } = useI18n()
  const { membrosMap, onAbrir, onAtualizar, contagemComentarios, selecionadaId } = ctx
  const statuses = ctx.statusesDe?.(item) || ctx.statuses
  const check = progressoChecklists(item.checklists)
  const nComent = contagemComentarios?.[item.id] || 0
  const tipo = TIPOS_TAREFA.find((t) => t.key === item.tipo_tarefa)
  const selecionada = selecionadaId === item.id
  return (
    <div
      role="button"
      tabIndex={0}
      draggable={arrastavel}
      onDragStart={(e) => { e.dataTransfer.setData('text/tarefa', item.id); e.dataTransfer.effectAllowed = 'move'; onArrastar?.(item) }}
      onDragEnd={() => onArrastar?.(null)}
      onClick={() => onAbrir(item.id)}
      onKeyDown={(e) => { if (e.key === 'Enter') onAbrir(item.id) }}
      onContextMenu={ctx.onMenuTarefa ? (e) => { e.preventDefault(); ctx.onMenuTarefa(item, e.clientX, e.clientY, 'quadro') } : undefined}
      aria-current={selecionada ? 'true' : undefined}
      className={`ln-card p-3 cursor-pointer transition-colors duration-150 hover:bg-ln-ink/[0.02] ${selecionada ? '!border-ln-accent/50' : ''} ${FOCO}`}
    >
      <div className="flex items-start gap-2">
        <StatusIcon status={item.status} statuses={statuses} size={14} className="mt-0.5" />
        <p className={`text-[13px] font-medium leading-snug min-w-0 flex-1 ${item.status_tipo === 'closed' ? 'text-ln-t4 line-through' : 'text-ln-t2'}`}>{item.titulo}</p>
      </div>
      {ctx.nomePai?.(item) && (
        <p className="mt-1 pl-[22px] flex items-center gap-1 text-[11px] text-ln-t4 min-w-0" title={tr('tarefas.area.subtarefaDe', { titulo: ctx.nomePai(item) })}><CornerDownRight className="w-3 h-3 shrink-0" /><span className="truncate">{ctx.nomePai(item)}</span></p>
      )}
      {(item.tipo_tarefa || item.tags?.length > 0 || item.etiquetas?.length > 0) && (
        <div className="flex flex-wrap gap-1 mt-2">
          {item.tipo_tarefa && <Chip texto={rotuloTipoTarefa(item.tipo_tarefa)} cor={tipo?.cor} />}
          {(item.etiquetas || []).map((id) => { const e = ctx.etiquetasMap?.get(id); return e ? <Chip key={id} texto={e.nome} cor={e.cor} /> : null })}
          {(item.tags || []).map((t) => <span key={t} className="inline-flex items-center h-6 px-2 rounded-full ring-1 ring-inset ring-ln-line text-xs text-ln-t3">{t}</span>)}
        </div>
      )}
      <div className="flex items-center gap-2.5 mt-2.5 min-w-0">
        <PrioridadeCampo valor={item.prioridade} comTexto={false} onChange={(v) => onAtualizar(item.id, { prioridade: v })} />
        <DataCampo valor={item.data_vencimento} item={item} carga membrosMap={membrosMap} formato="curta" {...limitesVencimento(item)} {...propsRecorrencia(item, onAtualizar, statuses)} onChange={(v) => onAtualizar(item.id, { data_vencimento: v })} />
        <span className="flex items-center gap-2 ml-auto text-[11px] text-ln-t4 tabular">
          {filhos.length > 0 && <span className="inline-flex items-center gap-0.5" title={tr('tarefas.lista.subtarefas')}><CornerDownRight className="w-3 h-3" />{filhos.length}</span>}
          {check.total > 0 && <span className="inline-flex items-center gap-0.5" title={tr('tarefas.lista.checklist')}><ListChecks className="w-3 h-3" />{check.feitos}/{check.total}</span>}
          {nComent > 0 && <span className="inline-flex items-center gap-0.5" title={tr('tarefas.lista.comentarios')}><MessageSquare className="w-3 h-3" />{nComent}</span>}
          {(item.anexos || []).length > 0 && <span className="inline-flex items-center gap-0.5" title={tr('tarefas.quadro.anexos')}><Paperclip className="w-3 h-3" />{item.anexos.length}</span>}
        </span>
        <Avatares item={item} membrosMap={membrosMap} size={18} max={2} />
      </div>
    </div>
  )
}

function Coluna({ grupo, ctx, filhosDe, arrastando, onArrastar }) {
  const { t: tr } = useI18n()
  const [over, setOver] = useState(false)
  const [limite, setLimite] = useState(CARTOES_POR_VEZ)
  const mais = useCallback(() => setLimite((n) => n + CARTOES_POR_VEZ), [])
  const { onCriar, listaPadraoId, agrupar, statuses, onMudarStatus, itensMap, onAtualizar } = ctx
  const itens = ordenarItens(grupo.itens)
  const podeSoltar = agrupar === 'status' || agrupar === 'prioridade'
  // status que não existe na lista da tarefa arrastada: a coluna recusa o cartão
  const statusDaTarefa = (it) => ctx.statusesDe?.(it) || statuses
  const recusa = agrupar === 'status' && !!arrastando && !statusDaTarefa(arrastando).some((x) => x.key === grupo.key)

  function soltar(e) {
    e.preventDefault()
    setOver(false)
    const id = e.dataTransfer.getData('text/tarefa')
    const item = itensMap[id]
    if (!item) return
    if (agrupar === 'status') {
      const s = statusDaTarefa(item).find((x) => x.key === grupo.key)
      if (s && s.key !== item.status) onMudarStatus(item, s)
    } else if (agrupar === 'prioridade') {
      const p = PRIORIDADES.find((x) => x.key === grupo.key)
      onAtualizar(id, { prioridade: p ? p.key : null })
    }
  }

  return (
    <div
      onDragOver={(e) => { if (podeSoltar && !recusa) { e.preventDefault(); setOver(true) } else e.dataTransfer.dropEffect = 'none' }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { if (recusa) { e.preventDefault(); setOver(false); return } soltar(e) }}
      title={recusa ? tr('tarefas.quadro.statusNaoExiste') : undefined}
      className={`flex flex-col w-[300px] shrink-0 max-h-full rounded-lg transition-[background-color,opacity] duration-150 ${recusa ? 'opacity-40 bg-ln-ink/[0.04]' : over ? 'bg-ln-accent/10 ring-1 ring-ln-accent/40' : 'bg-ln-ink/[0.04]'}`}
    >
      <div className="flex items-center gap-1.5 h-9 px-3 shrink-0">
        <i className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: grupo.cor }} />
        <span className="text-[13px] font-semibold vt-display text-ln-t1 truncate">{grupo.label}</span>
        <span className="text-[13px] text-ln-t3 tabular">{itens.length}</span>
        <div className="flex-1" />
        {listaPadraoId && (
          <button type="button" onClick={() => onCriar({ lista_id: listaPadraoId, titulo: 'Nova tarefa', status: agrupar === 'status' ? grupo.key : undefined })} className="ln-iconbtn !w-6 !h-6" title={tr('tarefas.quadro.novaTarefa')} aria-label={tr('tarefas.quadro.novaTarefa')}>
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <div className="flex-1 min-h-[48px] overflow-y-auto px-2 pb-2 flex flex-col gap-2">
        {itens.slice(0, limite).map((it) => <Card key={it.id} item={it} filhos={filhosDe.get(it.id) || []} ctx={ctx} arrastavel={podeSoltar} onArrastar={onArrastar} />)}
        {itens.length > limite && <MaisLinhas restantes={itens.length - limite} onMais={mais} ctx={ctx} />}
        {listaPadraoId && (
          <AdicionarInline placeholder={tr('tarefas.lista.adicionarTarefa')} onCriar={(t) => onCriar({ lista_id: listaPadraoId, titulo: t, status: agrupar === 'status' ? grupo.key : undefined })} />
        )}
      </div>
    </div>
  )
}

export default function QuadroView({ grupos, filhosDe, ctx }) {
  const { t } = useI18n()
  const [arrastando, setArrastando] = useState(null) // tarefa no meio do arrasto
  return (
    <div className="flex gap-3 p-3 h-full overflow-x-auto items-start">
      {grupos.map((g) => <Coluna key={g.key} grupo={g} ctx={ctx} filhosDe={filhosDe} arrastando={arrastando} onArrastar={setArrastando} />)}
      {!grupos.length && <p className="text-[13px] text-ln-t4 py-10 px-2">{t('tarefas.lista.nenhumaTarefa')}</p>}
    </div>
  )
}
