// Subtarefas no painel da tarefa: uma linha por subtarefa, com colunas editáveis na própria linha.
// - Colunas: o "+" no fim do cabeçalho escolhe quais aparecem e em que ordem (COLUNAS_SUBTAREFAS; a
//   Prioridade vem por padrão). É preferência de quem usa, a mesma em todas as tarefas.
// - Classificar: clicar no título da coluna sobe → desce → volta à ordem manual. Também é de quem usa.
// - Ordem manual: arrastar pela alça, ou ↑ ↓ com ela em foco. Grava `posicao`, então vale para o time
//   todo e para a Lista. Com uma classificação ligada, a ordem da tela vira a manual e a classificação sai.
// As células são as da Lista (Celula); `ctx.renderCelula` traz as que só existem aqui.
import { useRef, useState } from 'react'
import { GripVertical, Plus } from 'lucide-react'
import { COLUNAS_SUBTAREFAS, OCULTAS_SUBTAREFAS, colunasDaView, normalizarColunas } from '../../lib/viewsTarefas'
import { ordenarPorCampo, ordenarSubtarefas, moverSubtarefa } from '../../lib/tarefas'
import { useI18n } from '../../i18n'
import { AdicionarInline, FOCO, Popover, StatusCampo } from './Campos'
import { Celula, TituloColuna, cliqueNaCelula } from './ListaView'
import EditorColunas from './ColunasLista'

const CHAVE = 'tarefas.subtarefas'
const ler = (k) => { try { return JSON.parse(localStorage.getItem(`${CHAVE}.${k}`) || 'null') } catch { return null } }
const gravar = (k, v) => { try { if (v) localStorage.setItem(`${CHAVE}.${k}`, JSON.stringify(v)); else localStorage.removeItem(`${CHAVE}.${k}`) } catch { /* sem localStorage: vale só nesta abertura */ } }

const NOME_MIN = 180 // com as 3 colunas padrão cabe nos 480px do painel sem rolar
const SO_LEITURA = new Set(['criada', 'concluida'])
const visiveisDe = (cfg) => colunasDaView(cfg, COLUNAS_SUBTAREFAS, OCULTAS_SUBTAREFAS).filter((c) => !c.oculta)
const ordenacaoValida = (o, cols) => (o?.campo && (o.campo === 'nome' || cols.some((c) => c.k === o.campo)) ? { campo: o.campo, dir: o.dir === -1 ? -1 : 1 } : null)

function BotaoColunas({ valor, onChange }) {
  const { t } = useI18n()
  const ref = useRef(null)
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <button
        ref={ref} type="button" onClick={() => setAberto((x) => !x)} aria-expanded={aberto}
        className={`ln-iconbtn !w-6 !h-6 !rounded ${aberto ? 'bg-ln-ink/5 text-ln-t1' : 'text-ln-t3'} ${FOCO}`}
        title={t('tarefaPainel.tabelaSubs.adicionarColuna')} aria-label={t('tarefaPainel.tabelaSubs.adicionarColuna')}
      ><Plus className="w-3.5 h-3.5" /></button>
      <Popover anchorRef={ref} open={aberto} onClose={() => setAberto(false)} width={260} align="right" alturaMax={520}>
        <div className="p-1.5 overflow-y-auto">
          <p className="px-2 pt-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ln-t4">{t('tarefaPainel.tabelaSubs.colunas')}</p>
          <EditorColunas valor={valor} onChange={onChange} catalogo={COLUNAS_SUBTAREFAS} ocultasPadrao={OCULTAS_SUBTAREFAS} />
        </div>
      </Popover>
    </>
  )
}

/** itens: subtarefas da mesma mãe; ctx: { statuses, membros, membrosMap, ciclos, etiquetasMap, onAtualizar, onMudarStatus, renderCelula }. */
export default function SubtarefasTabela({ itens, ctx, onAbrir, onAdicionar }) {
  const { t } = useI18n()
  const [colunas, setColunas] = useState(() => normalizarColunas(ler('colunas'), COLUNAS_SUBTAREFAS, OCULTAS_SUBTAREFAS))
  const [ordenarPedido, setOrdenar] = useState(() => ler('ordenar'))
  const [arrastando, setArrastando] = useState(null) // id da linha em movimento
  const [sobre, setSobre] = useState(null) // índice onde ela vai cair
  const movendo = useRef(null) // o mesmo id e o índice de queda, sem esperar o render (dragover e drop podem vir antes)
  const raiz = useRef(null)

  const cols = visiveisDe(colunas)
  const ordenar = ordenacaoValida(ordenarPedido, cols)
  const lista = ordenar ? ordenarPorCampo(itens, ordenar, ctx, ordenarSubtarefas) : ordenarSubtarefas(itens)
  const mudarOrdenar = (o) => { setOrdenar(o); gravar('ordenar', o) }
  const mudarColunas = (c) => {
    setColunas(c); gravar('colunas', c)
    if (!ordenacaoValida(ordenarPedido, visiveisDe(c))) mudarOrdenar(null) // ocultou a coluna da classificação
  }

  const mover = (de, para) => {
    const patches = moverSubtarefa(lista, de, para, { congelar: !!ordenar })
    for (const p of patches) ctx.onAtualizar(p.id, { posicao: p.posicao })
    if (ordenar && de !== para && lista[para]) mudarOrdenar(null)
  }
  const largar = () => { movendo.current = null; setArrastando(null); setSobre(null) }
  const soltar = () => {
    const { id, alvo } = movendo.current
    const de = lista.findIndex((x) => x.id === id)
    if (de >= 0 && alvo !== null) mover(de, alvo > de ? alvo - 1 : alvo)
    largar()
  }
  const teclaNaAlca = (e, i) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault(); e.stopPropagation()
    const id = lista[i].id
    mover(i, i + (e.key === 'ArrowUp' ? -1 : 1))
    // a linha muda de lugar no DOM e perderia o foco
    requestAnimationFrame(() => raiz.current?.querySelector(`[data-alca="${CSS.escape(id)}"]`)?.focus())
  }

  const grade = { gridTemplateColumns: `minmax(${NOME_MIN}px, 1fr) ${cols.map((c) => `${c.w}px`).join(' ')} 28px` }
  const larguraMin = NOME_MIN + cols.reduce((a, c) => a + c.w, 0) + 28
  const ctxCab = { ordenar, onOrdenar: mudarOrdenar }

  return (
    <div className="flex flex-col">
      {lista.length > 0 && (
        <div ref={raiz} className="-mx-2 overflow-x-auto" role="table" aria-label={t('tarefaPainel.secao.subtarefas')}>
          <div style={{ minWidth: larguraMin }}>
            <div role="row" className="grid items-center h-7 border-b border-ln-line/70 text-[11px] text-ln-t4" style={grade}>
              <span role="columnheader" className="sticky left-0 z-[1] bg-ln-panel h-full flex items-center pl-[42px] pr-2 min-w-0"><TituloColuna k="nome" label={t('tarefas.colunas.nome')} ctx={ctxCab} /></span>
              {cols.map((c) => <span key={c.k} role="columnheader" className="px-1.5 min-w-0 flex"><TituloColuna k={c.k} label={c.label} ctx={ctxCab} /></span>)}
              <span className="sticky right-0 z-[1] bg-ln-panel h-full inline-flex items-center justify-center"><BotaoColunas valor={colunas} onChange={mudarColunas} /></span>
            </div>
            <div
              role="rowgroup"
              onDragOver={(e) => { if (movendo.current) e.preventDefault() }}
              onDrop={(e) => { if (movendo.current) { e.preventDefault(); soltar() } }}
            >
              {lista.map((s, i) => (
                <div
                  key={s.id} role="row" tabIndex={0} data-subtarefa={s.id}
                  onClick={() => onAbrir(s.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onAbrir(s.id) }}
                  onDragOver={(e) => { if (!movendo.current) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); const alvo = e.clientY < r.top + r.height / 2 ? i : i + 1; movendo.current.alvo = alvo; setSobre(alvo) }}
                  className={`group/sub relative grid items-stretch min-h-[34px] border-b border-ln-line/50 cursor-pointer hover:bg-ln-level2/60 ${arrastando === s.id ? 'opacity-40' : ''} ${FOCO}`}
                  style={grade}
                >
                  {arrastando && sobre === i && <span aria-hidden="true" className="absolute inset-x-0 -top-px h-0.5 z-[2] bg-ln-accent" />}
                  {arrastando && sobre === i + 1 && i === lista.length - 1 && <span aria-hidden="true" className="absolute inset-x-0 -bottom-px h-0.5 z-[2] bg-ln-accent" />}
                  <span role="cell" className="sticky left-0 z-[1] bg-ln-panel flex items-center gap-1 min-w-0 pr-2 py-1">
                    <span aria-hidden="true" className="absolute inset-0 -z-10 group-hover/sub:bg-ln-level2/60" />
                    <span // span e não button: o Firefox não arrasta <button>
                      role="button" tabIndex={0} draggable data-alca={s.id}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => teclaNaAlca(e, i)}
                      onDragStart={(e) => {
                        e.stopPropagation()
                        movendo.current = { id: s.id, alvo: null }
                        setArrastando(s.id)
                        e.dataTransfer.effectAllowed = 'move'
                        e.dataTransfer.setData('text/plain', s.id)
                        e.dataTransfer.setDragImage(e.currentTarget.closest('[role="row"]'), 12, 16)
                      }}
                      onDragEnd={largar}
                      className={`inline-flex items-center justify-center w-4 h-6 shrink-0 rounded text-ln-t4 opacity-40 group-hover/sub:opacity-100 focus-visible:opacity-100 hover:text-ln-t2 cursor-grab active:cursor-grabbing ${FOCO}`}
                      title={ordenar ? t('tarefaPainel.tabelaSubs.arrasteOrdenada') : t('tarefaPainel.tabelaSubs.arraste')}
                      aria-label={t('tarefaPainel.tabelaSubs.mover', { titulo: s.titulo || t('tarefaPainel.semTitulo') })}
                    ><GripVertical className="w-3.5 h-3.5" /></span>
                    <span className="inline-flex shrink-0" onClick={(e) => e.stopPropagation()}><StatusCampo item={s} statuses={ctx.statuses} modo="icon" onChange={(st) => ctx.onMudarStatus(s, st)} /></span>
                    <span className={`text-[13px] leading-[17px] flex-1 min-w-0 line-clamp-2 break-words ml-0.5 ${s.status_tipo === 'closed' ? 'line-through text-ln-t4' : 'text-ln-t2'}`} title={s.titulo || undefined}>{s.titulo || t('tarefaPainel.semTitulo')}</span>
                  </span>
                  {cols.map((c) => {
                    const editavel = !SO_LEITURA.has(c.k)
                    return (
                      <span
                        key={c.k} role="cell" onClick={(e) => cliqueNaCelula(e, editavel)}
                        className={`px-1.5 min-w-0 flex items-center overflow-hidden ${editavel ? 'hover:bg-ln-ink/[0.04]' : ''}`}
                      ><Celula k={c.k} item={s} ctx={ctx} /></span>
                    )
                  })}
                  <span aria-hidden="true" />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {!lista.length && !onAdicionar && <p className="text-xs text-ln-t4">{t('tarefaPainel.nenhumaSubtarefa')}</p>}
      {onAdicionar && <div className="-mx-2 mt-0.5"><AdicionarInline placeholder={t('tarefaPainel.adicionarSubtarefa')} onCriar={onAdicionar} /></div>}
    </div>
  )
}
