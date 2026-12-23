// Editores inline dos campos de uma tarefa (status, responsável, data,
// prioridade, dropdowns, estimativa), na linguagem visual do Linear (tokens
// ln-*, mesma do módulo Atividades). Todos abrem um Popover em portal, para
// não serem cortados pela rolagem da tabela.
import { useState, useEffect, useRef, useLayoutEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { Check, Search, X, Clock3, Plus, User, Flag, CalendarDays, Folder, Lock } from 'lucide-react'
import {
  PRIORIDADES, TIPOS_TAREFA, DIFICULDADES, rotuloStatus, rotuloPrioridade, rotuloTipoTarefa, rotuloDificuldade, statusInicial, pessoasDaTarefa, pessoaDoPerfil, pessoaExtra,
  fmtDataNumerica, fmtDataCurta, paraInputDate, deInputDate, fmtEstimativa, parseEstimativa, paraData, inicioDoDia, COR_NEUTRA,
} from '../../lib/tarefas'
import { PopoverCalendario } from './Calendario'
import { IconeRecorrencia } from './Recorrencia'
import { useCapacidadeResponsaveis } from '../../hooks/useCapacidadeResponsaveis'
import { useApp } from '../../context/AppContext'
import { useI18n, t as tAgora } from '../../i18n'

export const FOCO = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-ln-t2'

// Nome do status para a tela: o `label`/`key` vem do ClickUp (dado); rotuloStatus traduz os conhecidos.
const nomeStatus = (s) => rotuloStatus(s.label || s.key)

// ─── Popover ──────────────────────────────────────────────────────────────────

export function Popover({ anchorRef, open, onClose, children, width = 240, align = 'left', alturaMax: alturaPedida = 340 }) {
  const [pos, setPos] = useState(null)
  const ref = useRef(null)

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return
    const r = anchorRef.current.getBoundingClientRect()
    const vw = window.innerWidth, vh = window.innerHeight
    let left = align === 'right' ? r.right - width : r.left
    left = Math.max(8, Math.min(left, vw - width - 8))
    const alturaMax = Math.min(alturaPedida, vh - 16)
    // sem espaço embaixo (ex.: barra de seleção no rodapé): abre para cima, ancorado pela
    // base, colado no gatilho qualquer que seja a altura real do menu
    if (r.bottom + 4 + alturaMax > vh && r.top > vh - r.bottom) setPos({ left, bottom: vh - r.top + 4, maxH: Math.min(alturaPedida, r.top - 12) })
    else setPos({ left, top: r.bottom + 4, maxH: Math.min(alturaPedida, vh - r.bottom - 12) })
  }, [open, anchorRef, width, align, alturaPedida])

  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      if (ref.current?.contains(e.target)) return
      if (anchorRef.current?.contains(e.target)) return
      // clique num popover aberto de dentro deste (ex.: o calendário do editor de recorrência, que entra
      // no body depois dele) não fecha este; o de dentro continua fechando ao clicar neste
      const outro = e.target.closest?.('[data-popover]')
      if (outro && ref.current && (ref.current.compareDocumentPosition(outro) & Node.DOCUMENT_POSITION_FOLLOWING)) return
      onClose?.()
    }
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose?.() } }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true) }
  }, [open, onClose, anchorRef])

  if (!open || !pos) return null
  return createPortal(
    <div
      ref={ref}
      data-popover=""
      style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxH, width, zIndex: 90, boxShadow: 'var(--ln-shadow-panel)' }}
      className="ln bg-ln-panel border border-ln-ink/[0.08] rounded-lg overflow-hidden flex flex-col text-ln-t2"
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  )
}

export function BuscaMenu({ valor, onChange, placeholder }) {
  const { t } = useI18n()
  return (
    <div className="flex items-center gap-2 h-9 px-3 border-b border-ln-ink/5">
      <Search className="w-3.5 h-3.5 text-ln-t4 shrink-0" />
      <input
        autoFocus
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? t('comum.buscarPlaceholder')}
        className="flex-1 min-w-0 bg-transparent outline-none text-13 text-ln-t1 placeholder:text-ln-t4"
      />
    </div>
  )
}

export function ItemMenu({ ativo, onClick, children, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-2.5 h-8 px-2.5 text-13 text-left rounded-md transition-colors duration-150 hover:bg-ln-ink/5 ${ativo ? 'text-ln-t1' : 'text-ln-t2'} ${className}`}
    >
      {children}
      {ativo && <Check className="w-3.5 h-3.5 ml-auto text-ln-accent shrink-0" />}
    </button>
  )
}

const semAcentoLista = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Busca e escolha de lista agrupada por pasta (cliente): a pasta que bate na busca mostra
 *  todas as listas dela; senão só as listas cujo nome bate. Corpo de Popover: usado na lista
 *  da tarefa nova e no "Mover para lista" (menu ⋯ e painel da tarefa). */
export function ListasBusca({ grupos, valor, onEscolher, desabilitada }) {
  const { t } = useI18n()
  const [busca, setBusca] = useState('')
  const filtrados = useMemo(() => {
    const q = semAcentoLista(busca.trim())
    if (!q) return grupos
    return grupos
      .map((g) => (semAcentoLista(g.rotulo || g.pasta?.nome).includes(q) ? g : { ...g, listas: g.listas.filter((l) => semAcentoLista(l.nome).includes(q)) }))
      .filter((g) => g.listas.length)
  }, [grupos, busca])
  return (
    <>
      <BuscaMenu valor={busca} onChange={setBusca} placeholder={t('tarefaPainel.nova.buscarClienteLista')} />
      <div className="p-1 overflow-y-auto" role="listbox">
        {filtrados.map((g) => (
          <div key={g.pasta?.id || (g.pessoal ? 'pessoal' : 'soltas')}>
            <div className="flex items-center gap-1.5 px-2.5 pt-2 pb-1 text-2xs text-ln-t4">{g.pessoal ? <Lock className="w-3 h-3" /> : <Folder className="w-3 h-3" />}<span className="truncate">{g.rotulo || g.pasta?.nome || t('tarefaPainel.nova.semPasta')}</span></div>
            {g.listas.map((l) => (
              <ItemMenu key={l.id} ativo={l.id === valor} onClick={() => { if (l.id !== desabilitada) onEscolher(l.id) }} className={l.id === desabilitada ? 'opacity-50 cursor-default hover:!bg-transparent' : ''}>
                <span className="truncate pl-4">{l.nome}</span>
              </ItemMenu>
            ))}
          </div>
        ))}
        {!filtrados.length && <div className="px-2.5 py-3 text-xs text-ln-t4">{t('tarefaPainel.nova.nadaEncontrado')}</div>}
      </div>
    </>
  )
}

// ─── Status ───────────────────────────────────────────────────────────────────

/** Círculo de status como no Linear: vazio (aberto), meio (em andamento), check (concluído). */
export function StatusIcon({ status, statuses, size = 16, className = '' }) {
  useI18n() // redesenha o rótulo na troca de idioma
  const s = statuses?.find((x) => x.key === status) || { key: status, label: status, cor: COR_NEUTRA, tipo: 'custom' }
  const label = nomeStatus(s)
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} role="img" aria-label={label} className={`shrink-0 ${className}`} style={{ color: s.cor }}>
      <title>{label}</title>
      {s.tipo === 'closed' ? (
        <>
          <circle cx="8" cy="8" r="6.5" fill="currentColor" />
          <path d="M5 8.2l2 2 4-4.2" fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : s.tipo === 'open' ? (
        <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.2 2" />
      ) : (
        <>
          <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M8 3.5 a4.5 4.5 0 0 1 0 9 z" fill="currentColor" />
        </>
      )}
    </svg>
  )
}

export function StatusPill({ status, statuses, className = '' }) {
  useI18n()
  const s = statuses?.find((x) => x.key === status) || { key: status, label: status, cor: COR_NEUTRA, tipo: 'custom' }
  return (
    <span className={`inline-flex items-center gap-1.5 h-6 px-2 rounded-full ring-1 ring-inset ring-ln-line text-xs text-ln-t2 whitespace-nowrap max-w-full ${className}`} title={nomeStatus(s)}>
      <StatusIcon status={status} statuses={statuses} size={13} />
      <span className="truncate">{nomeStatus(s)}</span>
    </span>
  )
}

export function StatusCampo({ item, statuses, onChange, modo = 'pill', render = null, className = '' }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  return (
    <>
      <button ref={ref} type="button" onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }} className={`inline-flex items-center max-w-full rounded-md ${FOCO} ${className}`} title={t('tarefaCampos.mudarStatus')}>
        {render ? render : modo === 'icon' ? <StatusIcon status={item.status} statuses={statuses} /> : <StatusPill status={item.status} statuses={statuses} />}
      </button>
      <Popover anchorRef={ref} open={open} onClose={() => setOpen(false)} width={220}>
        <div className="p-1 overflow-y-auto">
          {statuses.map((s) => (
            <ItemMenu key={s.key} ativo={s.key === item.status} onClick={() => { setOpen(false); onChange(s) }}>
              <StatusIcon status={s.key} statuses={statuses} size={14} />
              <span className="truncate">{nomeStatus(s)}</span>
            </ItemMenu>
          ))}
        </div>
      </Popover>
    </>
  )
}

// ─── Responsáveis ─────────────────────────────────────────────────────────────

// Foto do ClickUp (profiles.foto_url / responsaveis_extra[].foto) quando houver; sem foto,
// ou se a imagem não carregar, as iniciais sobre a cor da pessoa.
export function Avatar({ pessoa, size = 20, className = '' }) {
  const fonte = Math.max(8, Math.round(size * 0.42))
  const [falhou, setFalhou] = useState(null)
  if (pessoa.foto && falhou !== pessoa.foto) {
    return (
      <img
        src={pessoa.foto} alt={pessoa.nome || ''} title={pessoa.nome} loading="lazy" referrerPolicy="no-referrer"
        onError={() => setFalhou(pessoa.foto)}
        className={`inline-block rounded-full object-cover shrink-0 ring-2 ring-ln-panel ${className}`}
        style={{ width: size, height: size, backgroundColor: pessoa.cor }}
      />
    )
  }
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full font-semibold leading-none text-white shrink-0 ring-2 ring-ln-panel ${className}`}
      style={{ width: size, height: size, backgroundColor: pessoa.cor, fontSize: fonte }}
      title={pessoa.nome}
    >
      {pessoa.iniciais}
    </span>
  )
}

export function Avatares({ item, membrosMap, size = 20, max = 3, vazio = true }) {
  const { t } = useI18n()
  const pessoas = pessoasDaTarefa(item, membrosMap)
  if (!pessoas.length) {
    return vazio ? (
      <span className="inline-flex items-center justify-center rounded-full border border-dashed border-ln-t4/60 text-ln-t4" style={{ width: size, height: size }} title={t('tarefaCampos.semResponsavel')}>
        <User style={{ width: size * 0.55, height: size * 0.55 }} />
      </span>
    ) : null
  }
  const vis = pessoas.slice(0, max)
  const resto = pessoas.length - vis.length
  return (
    <span className="inline-flex items-center -space-x-1.5">
      {vis.map((p) => <Avatar key={p.id} pessoa={p} size={size} />)}
      {resto > 0 && (
        <span className="inline-flex items-center justify-center rounded-full bg-ln-ink/10 text-ln-t3 font-medium ring-2 ring-ln-panel" style={{ width: size, height: size, fontSize: 9 }}>+{resto}</span>
      )}
    </span>
  )
}

export function ResponsavelCampo({ item, membros, membrosMap, onChange, size = 20, max = 3, comNome = false, render = null, className = '' }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [busca, setBusca] = useState('')
  const ref = useRef(null)
  const sel = new Set(item.responsaveis || [])
  const lista = membros.filter((m) => !m.disabled && m.name?.toLowerCase().includes(busca.toLowerCase()))
  const pessoas = pessoasDaTarefa(item, membrosMap)
  function toggle(id) {
    const next = sel.has(id) ? [...sel].filter((x) => x !== id) : [...sel, id]
    onChange(next)
  }
  return (
    <>
      <button ref={ref} type="button" onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }} className={`inline-flex items-center gap-1.5 rounded-md min-w-0 ${FOCO} ${className}`} title={t('tarefaCampos.responsaveis')}>
        {render || <Avatares item={item} membrosMap={membrosMap} size={size} max={max} />}
        {!render && comNome && (
          <span className={`text-xs truncate ${pessoas.length ? 'text-ln-t2' : 'text-ln-t4'}`}>
            {pessoas.length ? pessoas.map((p) => p.nome.split(' ')[0]).join(', ') : t('tarefaCampos.semResponsavelMin')}
          </span>
        )}
      </button>
      <Popover anchorRef={ref} open={open} onClose={() => { setOpen(false); setBusca('') }} width={260}>
        <BuscaMenu valor={busca} onChange={setBusca} placeholder={t('tarefaCampos.buscarPessoa')} />
        <div className="p-1 overflow-y-auto">
          {lista.map((m) => {
            const p = pessoaDoPerfil(m)
            return (
              <ItemMenu key={m.id} ativo={sel.has(m.id)} onClick={() => toggle(m.id)}>
                <Avatar pessoa={p} size={18} />
                <span className="truncate">{m.name}</span>
              </ItemMenu>
            )
          })}
          {(item.responsaveis_extra || []).length > 0 && (
            <div className="px-2.5 pt-2 pb-1 text-2xs uppercase tracking-wide text-ln-t4">{t('tarefaCampos.doClickupSemPerfil')}</div>
          )}
          {(item.responsaveis_extra || []).map((e) => (
            <div key={e.clickup_id} className="flex items-center gap-2.5 h-8 px-2.5 text-13 text-ln-t3">
              <Avatar pessoa={pessoaExtra(e)} size={18} />
              <span className="truncate flex-1">{e.nome}</span>
              <button type="button" className="ln-iconbtn !w-6 !h-6" title={t('comum.remover')} onClick={() => onChange(item.responsaveis || [], (item.responsaveis_extra || []).filter((x) => x.clickup_id !== e.clickup_id))}>
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
          {!lista.length && <div className="px-2.5 py-3 text-xs text-ln-t4">{t('tarefaCampos.ninguemEncontrado')}</div>}
        </div>
      </Popover>
    </>
  )
}

// ─── Datas ────────────────────────────────────────────────────────────────────

function corDaData(valor, item) {
  if (!valor) return 'text-ln-t4'
  if (item?.status_tipo === 'closed') return 'text-ln-t4'
  const d = inicioDoDia(paraData(valor)).getTime()
  const h = inicioDoDia().getTime()
  if (d < h) return 'text-ln-red'
  if (d === h) return 'text-ln-green'
  return 'text-ln-t3'
}

/** Calendário de uma tarefa que já existe pintado pela carga dos responsáveis dela. Só monta com o
 *  calendário aberto (a lista tem centenas de linhas: uma leitura por linha seria demais) e tira a
 *  própria tarefa da agenda, senão as horas dela contariam duas vezes. */
function PopoverCalendarioComCarga({ item, membrosMap, ...props }) {
  const { teamMembers } = useApp()
  const mapa = useMemo(() => membrosMap || new Map((teamMembers || []).map((m) => [m.id, m])), [membrosMap, teamMembers])
  const capacidade = useCapacidadeResponsaveis(item.responsaveis, mapa, item, item.id || null)
  return <PopoverCalendario {...props} capacidade={capacidade} />
}

/** `min`/`max` (datas da própria tarefa) bloqueiam no calendário os dias que deixariam o
 *  início depois do vencimento; `motivoMin`/`motivoMax` dizem por quê. `capacidade` pinta os dias
 *  pela carga dos responsáveis (ver `CalendarioPrazo`); `carga` faz o mesmo sozinho para a tarefa
 *  `item` (responsáveis, horas), lendo a carga só quando o calendário abre. */
// `recorrencia` + `onRecorrencia(regra | null, vencYmd)` (só no vencimento): "Repetir" no calendário e o ↻ ao lado da
// data (ver `propsRecorrencia`); `statuses` = os da lista, para o "Status da próxima".
export function DataCampo({ valor, onChange, item, formato = 'numerica', placeholder: placeholderPedido, render = null, limpavel = true, className = '', min = null, max = null, motivoMin = '', motivoMax = '', capacidade = null, carga = false, membrosMap = null, recorrencia = null, onRecorrencia = null, statuses = [] }) {
  const { t } = useI18n()
  const placeholder = placeholderPedido ?? t('tarefaCampos.semData')
  const ref = useRef(null)
  const [aberto, setAberto] = useState(false)
  const texto = valor ? (formato === 'curta' ? fmtDataCurta(valor) : fmtDataNumerica(valor)) : ''
  // concluída não recebe trabalho; sem responsável não há carga para mostrar
  const comCarga = carga && !capacidade && item?.responsaveis?.length > 0 && item.status_tipo !== 'closed'
  const propsCalendario = {
    anchorRef: ref, open: aberto, onClose: () => setAberto(false), valor: paraInputDate(valor), onEscolher: (v) => onChange(deInputDate(v)),
    min: paraInputDate(min), max: paraInputDate(max), motivoMin, motivoMax,
    recorrencia, onRecorrencia, statuses,
  }
  return (
    <span className={`relative inline-flex items-center gap-1 group/data min-w-0 ${className}`} onClick={(e) => e.stopPropagation()}>
      <button
        ref={ref}
        type="button"
        onClick={() => setAberto((x) => !x)}
        aria-haspopup="dialog" aria-expanded={aberto}
        className={`text-xs tabular whitespace-nowrap rounded ${render ? '' : corDaData(valor, item)} hover:text-ln-t1 ${FOCO}`}
      >
        {render ? render : (texto || placeholder || <span className="inline-block w-8 h-3 rounded bg-ln-ink/[0.04]" aria-hidden="true" />)}
      </button>
      {recorrencia && onRecorrencia && <IconeRecorrencia item={item || { recorrencia }} />}
      {texto && limpavel && (
        <button type="button" onClick={() => onChange(null)} className="opacity-0 group-hover/data:opacity-100 text-ln-t4 hover:text-ln-red transition" title={t('comum.limpar')} aria-label={t('tarefaCampos.limparData')}>
          <X className="w-3 h-3" />
        </button>
      )}
      {comCarga && aberto ? (
        <PopoverCalendarioComCarga item={item} membrosMap={membrosMap} {...propsCalendario} />
      ) : (
        <PopoverCalendario {...propsCalendario} capacidade={capacidade} />
      )}
    </span>
  )
}

/** Limites prontos para os dois campos de data de uma tarefa (ou rascunho). */
// motivo traduzido na hora da chamada (no render de quem usa)
export const limitesInicio = (x) => ({ max: x?.data_vencimento || null, motivoMax: tAgora('tarefaCampos.depoisDoVencimento') })
export const limitesVencimento = (x) => ({ min: x?.data_inicio || null, motivoMin: tAgora('tarefaCampos.antesDoInicio') })
/** Props de recorrência do vencimento de uma tarefa gravada: grava a regra (e o vencimento, se mudou no editor).
 *  Tarefa que já gerou a próxima (concluída) não recorre de novo: lá a regra é só leitura. */
export const propsRecorrencia = (item, onAtualizar, statuses = []) => ({
  recorrencia: item?.recorrencia_gerou ? null : item?.recorrencia || null,
  statuses,
  onRecorrencia: item?.recorrencia_gerou ? null : (regra, venc) => {
    const patch = { recorrencia: regra }
    if (regra && venc && venc !== paraInputDate(item.data_vencimento)) patch.data_vencimento = deInputDate(venc)
    onAtualizar(item.id, patch)
  },
})

// ─── Prioridade (bandeira na cor do ClickUp, o padrão em todo o VertaTask e no Atividades) ───

export function PrioridadeIcon({ valor, className = '' }) {
  const { t } = useI18n()
  const p = PRIORIDADES.find((x) => x.key === valor)
  const label = p ? t('tarefaCampos.prioridadeDe', { nome: rotuloPrioridade(p.key) }) : t('tarefaCampos.semPrioridade')
  return (
    <Flag role="img" aria-label={label} className={`w-3.5 h-3.5 shrink-0 ${className}`}
      style={p ? { color: p.cor, fill: p.cor } : { color: 'rgb(var(--ln-t4))' }} />
  )
}

export function PrioridadeCampo({ valor, onChange, comTexto = true, render = null, className = '' }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const p = PRIORIDADES.find((x) => x.key === valor)
  return (
    <>
      <button ref={ref} type="button" onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }} className={`inline-flex items-center gap-1.5 rounded-md text-xs ${p ? 'text-ln-t2' : 'text-ln-t4'} ${FOCO} ${className}`} title={t('tarefaCampos.prioridade')}>
        {render ? render : (<>
          <PrioridadeIcon valor={valor} />
          {comTexto && <span className="truncate">{p ? rotuloPrioridade(p.key) : t('tarefaCampos.semPrioridadeMin')}</span>}
        </>)}
      </button>
      <Popover anchorRef={ref} open={open} onClose={() => setOpen(false)} width={190}>
        <div className="p-1">
          {PRIORIDADES.map((x) => (
            <ItemMenu key={x.key} ativo={x.key === valor} onClick={() => { setOpen(false); onChange(x.key) }}>
              <PrioridadeIcon valor={x.key} />
              {rotuloPrioridade(x.key)}
            </ItemMenu>
          ))}
          <div className="border-t border-ln-ink/5 my-1" />
          <ItemMenu ativo={!valor} onClick={() => { setOpen(false); onChange(null) }}>
            <PrioridadeIcon valor={null} /> {t('tarefaCampos.semPrioridade')}
          </ItemMenu>
        </div>
      </Popover>
    </>
  )
}

// ─── Dropdown genérico (tipo de tarefa, dificuldade) ──────────────────────────

export function Chip({ texto, cor, className = '' }) {
  if (!texto) return null
  return (
    <span className={`inline-flex items-center gap-1.5 h-6 px-2 rounded-full ring-1 ring-inset ring-ln-line text-xs text-ln-t3 max-w-full ${className}`} title={texto}>
      <i className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cor || COR_NEUTRA }} />
      <span className="truncate">{texto}</span>
    </span>
  )
}

/** `rotulo(key)` traduz a opção para a tela; o valor gravado (`key`, do ClickUp) não muda. */
export function OpcaoCampo({ valor, opcoes, onChange, placeholder, render = null, className = '', rotulo = (k) => k, limpavel = true }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const atual = opcoes.find((o) => o.key === valor) || (valor ? { key: valor, cor: COR_NEUTRA } : null)
  return (
    <>
      <button ref={ref} type="button" onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }} className={`inline-flex items-center max-w-full rounded-md ${FOCO} ${className}`}>
        {render ? render : atual ? <Chip texto={rotulo(atual.key)} cor={atual.cor} /> : <span className="text-xs text-ln-t4">{placeholder ?? t('tarefaCampos.naoInformado')}</span>}
      </button>
      <Popover anchorRef={ref} open={open} onClose={() => setOpen(false)} width={230}>
        <div className="p-1 overflow-y-auto">
          {opcoes.map((o) => (
            <ItemMenu key={o.key} ativo={o.key === valor} onClick={() => { setOpen(false); onChange(o.key) }}>
              <i className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: o.cor }} />
              <span className="truncate">{rotulo(o.key)}</span>
            </ItemMenu>
          ))}
          {valor && !opcoes.some((o) => o.key === valor) && (
            <ItemMenu ativo onClick={() => setOpen(false)}>
              <i className="w-2 h-2 rounded-full shrink-0 bg-ln-t4" />{rotulo(valor)}
            </ItemMenu>
          )}
          {limpavel && <>
            <div className="border-t border-ln-ink/5 my-1" />
            <ItemMenu ativo={!valor} onClick={() => { setOpen(false); onChange(null) }}>
              <X className="w-3.5 h-3.5 text-ln-t4" /> {t('comum.limpar')}
            </ItemMenu>
          </>}
        </div>
      </Popover>
    </>
  )
}

export function TipoTarefaCampo(props) { return <OpcaoCampo opcoes={TIPOS_TAREFA} rotulo={rotuloTipoTarefa} {...props} /> }
export function DificuldadeCampo(props) { return <OpcaoCampo opcoes={DIFICULDADES} rotulo={rotuloDificuldade} {...props} /> }

// ─── Estimativa ───────────────────────────────────────────────────────────────

export function EstimativaCampo({ valor, onChange, vazio: vazioPedido, render = null, className = '' }) {
  const { t } = useI18n()
  const vazio = vazioPedido ?? t('tarefaCampos.semEstimativa')
  const [editando, setEditando] = useState(false)
  const [txt, setTxt] = useState('')
  function abrir(e) { e.stopPropagation(); setTxt(fmtEstimativa(valor)); setEditando(true) }
  function salvar() {
    setEditando(false)
    const min = parseEstimativa(txt)
    if ((min || null) !== (valor || null)) onChange(min || null)
  }
  if (editando) {
    return (
      <input
        autoFocus
        value={txt}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={salvar}
        onKeyDown={(e) => { if (e.key === 'Enter') salvar(); if (e.key === 'Escape') { e.stopPropagation(); setEditando(false) } }}
        onClick={(e) => e.stopPropagation()}
        placeholder={t('tarefaCampos.estimativaExemplo')}
        className="ln-input !w-20 !h-6 !px-1.5 !text-xs tabular"
      />
    )
  }
  return (
    <button type="button" onClick={abrir} className={`inline-flex items-center gap-1.5 text-xs tabular whitespace-nowrap rounded ${valor ? 'text-ln-t3' : 'text-ln-t4'} hover:text-ln-t1 ${FOCO} ${className}`} title={t('tarefaCampos.estimativaTempo')}>
      {render || (<>
        {(valor || vazio) && <Clock3 className="w-3.5 h-3.5 text-ln-t4" />}
        {valor ? fmtEstimativa(valor) : vazio}
      </>)}
    </button>
  )
}

// ─── Linha "+ Adicionar" ──────────────────────────────────────────────────────

// Com `campos` ({ statuses, membros, membrosMap, padrao }) a linha também escolhe status,
// responsáveis, vencimento e prioridade antes de salvar, como no ClickUp; `padrao` vem do
// grupo em que se está criando. onCriar(titulo, extras) recebe esses campos no 2º argumento.
export function AdicionarInline({ onCriar, placeholder: placeholderPedido, className = '', autoFocus = false, campos = null }) {
  const { t } = useI18n()
  const placeholder = placeholderPedido ?? t('tarefaCampos.adicionarTarefa')
  const [aberto, setAberto] = useState(autoFocus)
  const [titulo, setTitulo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const inicial = () => ({ status: null, responsaveis: [], data_vencimento: null, prioridade: null, ...(campos?.padrao || {}) })
  const [extras, setExtras] = useState(inicial)
  const wrap = useRef(null)
  const input = useRef(null)
  const mudar = (patch, focar = true) => {
    setExtras((x) => ({ ...x, ...patch }))
    if (focar) requestAnimationFrame(() => input.current?.focus())
  }
  function fechar() { setAberto(false); setTitulo(''); setExtras(inicial()) }
  async function salvar(continuar) {
    const nome = titulo.trim()
    if (!nome) { fechar(); return }
    setSalvando(true)
    const limpos = campos ? Object.fromEntries(Object.entries(extras).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length))) : undefined
    const r = await onCriar(nome, limpos)
    setSalvando(false)
    // voltou na confirmação (tarefa sem vencimento): a linha fica como estava, para pôr a data
    if (r?.cancelada) { requestAnimationFrame(() => input.current?.focus()); return }
    setTitulo('')
    setExtras(inicial())
    if (!continuar) setAberto(false)
    else requestAnimationFrame(() => input.current?.focus())
  }
  if (!aberto) {
    return (
      <button type="button" onClick={() => { setExtras(inicial()); setAberto(true) }} className={`inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs text-ln-t4 hover:text-ln-t2 hover:bg-ln-ink/[0.03] transition-colors ${FOCO} ${className}`}>
        <Plus className="w-3.5 h-3.5" /> {placeholder}
      </button>
    )
  }
  const statuses = campos?.statuses || []
  const statusAtual = extras.status || statusInicial(statuses)?.key
  const comPessoa = (extras.responsaveis || []).length > 0
  return (
    <div ref={wrap} className={`flex items-center gap-2 ${campos ? 'w-full max-w-[860px] pr-2' : ''} ${className}`} onClick={(e) => e.stopPropagation()}>
      {campos && statuses.length > 0 && (
        <StatusCampo item={{ status: statusAtual }} statuses={statuses} modo="icon" onChange={(s) => mudar({ status: s.key })} />
      )}
      <input
        ref={input}
        autoFocus
        value={titulo}
        disabled={salvando}
        onChange={(e) => setTitulo(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.keyCode === 13) { e.preventDefault(); salvar(true) }
          if (e.key === 'Escape') { e.stopPropagation(); fechar() }
        }}
        onBlur={(e) => {
          // foco indo para um dos campos ou para o menu deles (portal) não fecha a linha
          const alvo = e.relatedTarget
          if (alvo && (wrap.current?.contains(alvo) || alvo.closest?.('[data-popover]'))) return
          if (!titulo.trim()) fechar()
        }}
        placeholder={t('tarefaCampos.nomeTarefaEnter')}
        className="ln-input !h-7 flex-1 min-w-0"
      />
      {campos && (
        <div className="flex items-center gap-1 shrink-0">
          <ResponsavelCampo
            item={{ responsaveis: extras.responsaveis }} membros={campos.membros || []} membrosMap={campos.membrosMap || new Map()}
            onChange={(ids) => mudar({ responsaveis: ids }, false)}
            render={comPessoa ? <Avatares item={{ responsaveis: extras.responsaveis }} membrosMap={campos.membrosMap || new Map()} size={20} max={2} /> : <BotaoCampo titulo={t('tarefaCampos.responsavel')}><User className="w-3.5 h-3.5" /></BotaoCampo>}
          />
          <DataCampo
            valor={extras.data_vencimento} onChange={(v) => mudar({ data_vencimento: v })} formato="curta" limpavel={false}
            render={extras.data_vencimento
              ? <span className="inline-flex items-center h-7 px-2 rounded-md border border-ln-ink/[0.08] text-xs text-ln-t2">{fmtDataCurta(extras.data_vencimento)}</span>
              : <BotaoCampo titulo={t('tarefaCampos.dataVencimento')}><CalendarDays className="w-3.5 h-3.5" /></BotaoCampo>}
          />
          <PrioridadeCampo
            valor={extras.prioridade} onChange={(v) => mudar({ prioridade: v })}
            render={<BotaoCampo titulo={t('tarefaCampos.prioridade')}><PrioridadeIcon valor={extras.prioridade} /></BotaoCampo>}
          />
        </div>
      )}
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={fechar} className="ln-pill shrink-0">{t('comum.cancelar')}</button>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => salvar(false)} disabled={salvando || !titulo.trim()} className="ln-primary shrink-0">{t('comum.salvar')}</button>
    </div>
  )
}

function BotaoCampo({ titulo, children }) {
  return (
    <span title={titulo} aria-label={titulo} className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-ln-ink/[0.08] text-ln-t4 hover:text-ln-t1 hover:bg-ln-ink/[0.03]">
      {children}
    </span>
  )
}
