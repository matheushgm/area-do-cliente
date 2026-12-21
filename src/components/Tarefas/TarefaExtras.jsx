// Extras do painel da tarefa no VertaTask: relações entre tarefas,
// histórico de atividade e seguir/deixar de seguir.
import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { Bell, BellOff, Loader2, MoreHorizontal, LayoutTemplate, Trash2, History, Archive, ArchiveRestore, Link2, ExternalLink, Pencil, Copy, FolderInput, ChevronLeft, CornerDownRight, CornerLeftUp, Search } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { fmtDataHora, fmtDataNumerica, rotuloStatus, rotuloPrioridade } from '../../lib/tarefas'
import { useI18n } from '../../i18n'
import { Popover, ItemMenu, ListasBusca, FOCO } from './Campos'
import { ListaRelacoes, Achado } from './SecoesTarefa'
import { useBuscaRelacao } from '../../hooks/useBuscaRelacao'

// ── Relações ────────────────────────────────────────────────────────────────

// 'bloqueada' só existe no formulário: grava "alvo bloqueia esta tarefa" (linhaRelacao).
// Os `label` ficam em português (são também o identificador do ícone em IconeRelacao); a tela
// traduz pelo `value` / pelo rótulo (rotuloRelacao, em SecoesTarefa).
export const TIPOS_RELACAO = [
  { value: 'bloqueada', label: 'Bloqueada por' }, { value: 'bloqueia', label: 'Bloqueia' },
  { value: 'relacionada', label: 'Relacionada a' }, { value: 'duplica', label: 'Duplicada de' },
]
export const ROTULO_DIRETO = { bloqueia: 'Bloqueia', duplica: 'Duplicada de', relacionada: 'Relacionada a', bloqueada: 'Bloqueada por' }
/** Linha de tarefas_relacoes para o tipo escolhido no formulário (quem bloqueia fica em tarefa_id). */
export const linhaRelacao = (tarefaId, tipo, alvoId) => (tipo === 'bloqueada'
  ? { tarefa_id: alvoId, relacionada_id: tarefaId, tipo: 'bloqueia' }
  : { tarefa_id: tarefaId, relacionada_id: alvoId, tipo })
const ROTULO_INVERSO = { bloqueia: 'Bloqueada por', duplica: 'Tem a duplicata', relacionada: 'Relacionada a' }

// `onMudou`: chamado depois de criar ou apagar, para a fila ir ao ClickUp (migration 126)
export function RelacoesSecao({ tarefaId, user, onAbrir, onErro, onMudou, membrosMap }) {
  const { t } = useI18n()
  const busca = useBuscaRelacao({ tarefaId })
  const [linhas, setLinhas] = useState([])
  const [titulos, setTitulos] = useState({})

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('tarefas_relacoes').select('*').or(`tarefa_id.eq.${tarefaId},relacionada_id.eq.${tarefaId}`)
    const rows = data || []
    setLinhas(rows)
    const ids = [...new Set(rows.flatMap((r) => [r.tarefa_id, r.relacionada_id]).filter((id) => id !== tarefaId))]
    if (ids.length) {
      const { data: ts } = await supabase.from('tarefas_itens').select('id,titulo,status_tipo').in('id', ids)
      setTitulos(Object.fromEntries((ts || []).map((t) => [t.id, t])))
    } else setTitulos({})
  }, [tarefaId])
  useEffect(() => { carregar() }, [carregar])

  async function adicionar(tipo, alvo) {
    const { error } = await supabase.from('tarefas_relacoes').insert({ ...linhaRelacao(tarefaId, tipo, alvo.id), criado_por: user?.id || null })
    if (error) { onErro?.(error.code === '23505' ? t('tarefaPainel.relacaoJaExiste') : error.message); return false }
    onMudou?.()
    carregar()
    return true
  }
  async function remover(id) {
    const { error } = await supabase.from('tarefas_relacoes').delete().eq('id', id)
    if (error) onErro?.(error.message); else { setLinhas((l) => l.filter((x) => x.id !== id)); onMudou?.() }
  }

  return (
    <ListaRelacoes
      linhas={linhas.map((r) => {
        const direto = r.tarefa_id === tarefaId
        const outro = titulos[direto ? r.relacionada_id : r.tarefa_id]
        return {
          key: r.id, rotulo: (direto ? ROTULO_DIRETO : ROTULO_INVERSO)[r.tipo], titulo: outro?.titulo, concluida: outro?.status_tipo === 'closed',
          onAbrir: outro ? () => onAbrir(outro.id) : undefined, onRemover: () => remover(r.id),
        }
      })}
      tipos={TIPOS_RELACAO}
      buscar={busca.buscar} escopo={busca.escopo} placeholder={busca.placeholder} membrosMap={membrosMap} onAdicionar={adicionar}
    />
  )
}

// ── Histórico ───────────────────────────────────────────────────────────────

export function HistoricoSecao({ tarefaId, versao, membrosMap }) {
  const { t, locale } = useI18n()
  const [linhas, setLinhas] = useState(null)
  useEffect(() => {
    let vivo = true
    supabase.from('tarefas_atividade').select('*').eq('tarefa_id', tarefaId).order('created_at', { ascending: false }).limit(40)
      .then(({ data }) => { if (vivo) setLinhas(data || []) })
    return () => { vivo = false }
  }, [tarefaId, versao])

  const nomes = useCallback((csv) => {
    if (!csv) return t('tarefaPainel.hist.ninguem')
    return csv.split(',').map((id) => membrosMap.get(id)?.name || '?').join(', ')
  }, [membrosMap, t])

  const texto = useMemo(() => (a) => {
    const de = a.valor_antigo, para = a.valor_novo
    switch (a.campo) {
      case 'criada': return t('tarefaPainel.hist.criou')
      case 'titulo': return t('tarefaPainel.hist.renomeou', { titulo: para })
      case 'status': return t('tarefaPainel.hist.status', { de: rotuloStatus(de), para: rotuloStatus(para) })
      case 'prioridade': return t('tarefaPainel.hist.prioridade', { nome: rotuloPrioridade(para) || t('tarefaCampos.semPrioridadeMin') })
      case 'data_inicio': return para ? t('tarefaPainel.hist.inicio', { data: fmtDataNumerica(para) }) : t('tarefaPainel.hist.semInicio')
      case 'data_vencimento': return para ? t('tarefaPainel.hist.vencimento', { data: fmtDataNumerica(para) }) : t('tarefaPainel.hist.semVencimento')
      case 'estimativa_min': return para ? t('tarefaPainel.hist.estimou', { horas: (Math.round(Number(para) / 6) / 10).toLocaleString(locale) }) : t('tarefaPainel.hist.semEstimativa')
      case 'responsaveis': return t('tarefaPainel.hist.responsaveis', { nomes: nomes(para) })
      default: return t('tarefaPainel.hist.alterou', { campo: a.campo })
    }
  }, [nomes, t, locale])

  if (linhas === null) return <div className="py-2 text-ln-t4"><Loader2 className="w-3.5 h-3.5 animate-spin" /></div>
  if (!linhas.length) return <p className="text-xs text-ln-t4">{t('tarefaPainel.hist.vazio')}</p>
  return (
    <ol className="flex flex-col gap-1.5">
      {linhas.map((a) => (
        <li key={a.id} className="flex items-baseline gap-2 text-13 text-ln-t3">
          <i className="w-1.5 h-1.5 rounded-full bg-ln-t4 shrink-0 translate-y-[-2px]" />
          <span className="min-w-0"><b className="font-semibold text-ln-t2">{a.ator_nome || t('tarefaPainel.alguem')}</b> {texto(a)}</span>
          <span className="ml-auto text-2xs text-ln-t4 whitespace-nowrap tabular">{fmtDataHora(a.created_at)}</span>
        </li>
      ))}
    </ol>
  )
}

// ── Seguir ──────────────────────────────────────────────────────────────────

/** Quem segue a tarefa: estado e alternar (tarefas_seguidores). */
function useSeguir(tarefaId, user) {
  const [seguindo, setSeguindo] = useState(false)
  const [total, setTotal] = useState(0)
  useEffect(() => {
    let vivo = true
    supabase.from('tarefas_seguidores').select('user_id').eq('tarefa_id', tarefaId).then(({ data }) => {
      if (!vivo) return
      setTotal((data || []).length)
      setSeguindo((data || []).some((r) => r.user_id === user?.id))
    })
    return () => { vivo = false }
  }, [tarefaId, user?.id])
  async function alternar() {
    if (!user?.id) return
    if (seguindo) {
      await supabase.from('tarefas_seguidores').delete().eq('tarefa_id', tarefaId).eq('user_id', user.id)
      setSeguindo(false); setTotal((n) => Math.max(0, n - 1))
    } else {
      await supabase.from('tarefas_seguidores').insert({ tarefa_id: tarefaId, user_id: user.id })
      setSeguindo(true); setTotal((n) => n + 1)
    }
  }
  return { seguindo, total, alternar }
}

const BOTAO_TOPO = `inline-flex items-center justify-center gap-1.5 h-7 px-1 rounded-md border border-ln-ink/[0.1] text-xs text-ln-t2 whitespace-nowrap hover:bg-ln-ink/[0.04] hover:text-ln-t1 ${FOCO}`

/** Itens do menu de uma tarefa (⋯ do painel e clique direito na Lista, Quadro e
 *  Calendário). `acoes` traz as funções, cada uma recebe a tarefa; a que faltar some.
 *  Arquivar e excluir pedem confirmação em quem os passa (useConfirmar). */
function ItensMenuTarefa({ item, user, acoes, fechar }) {
  const { t } = useI18n()
  const { seguindo, total, alternar } = useSeguir(item.id, user)
  const rodar = (fn) => () => { fechar(); fn(item) }
  const sep = <div className="border-t border-ln-ink/5 my-1" />
  const clickup = !!(acoes.abrirClickup && item.clickup_url)
  // mover de lista: só tarefa de topo (a subtarefa vai junto com o pai)
  const podeMover = !!(acoes.moverLista && acoes.gruposListas?.length && !item.parent_id)
  const [movendo, setMovendo] = useState(false)
  const [escolhendoMae, setEscolhendoMae] = useState(false)
  const voltar = (titulo, fn) => (
    <div className="flex items-center gap-1 h-9 px-1.5 border-b border-ln-ink/5">
      <button type="button" onClick={() => fn(false)} className={`ln-iconbtn !w-6 !h-6 ${FOCO}`} aria-label={t('comum.voltar')} title={t('comum.voltar')}><ChevronLeft className="w-3.5 h-3.5" /></button>
      <span className="text-13 text-ln-t1 font-medium">{titulo}</span>
    </div>
  )
  if (movendo) {
    return (
      <>
        {voltar(t('tarefaPainel.menu.moverPara'), setMovendo)}
        <ListasBusca grupos={acoes.gruposListas} valor={item.lista_id} desabilitada={item.lista_id} onEscolher={(id) => { fechar(); acoes.moverLista(item, id) }} />
      </>
    )
  }
  if (escolhendoMae) {
    return (
      <>
        {voltar(t('tarefaPainel.menu.subtarefaDe'), setEscolhendoMae)}
        <EscolherMae item={item} membrosMap={acoes.membrosMap} onEscolher={(pai) => { fechar(); acoes.converterSubtarefa(item, pai) }} />
      </>
    )
  }
  return (
    <div className="p-1" role="menu">
      {/* topo em dois botões, como no ClickUp; sem vínculo com o ClickUp o link ocupa a linha toda */}
      {(acoes.copiarLink || clickup) && (
        <div className={`grid ${acoes.copiarLink && clickup ? 'grid-cols-2' : 'grid-cols-1'} gap-1 p-0.5 pb-1`}>
          {acoes.copiarLink && <button type="button" role="menuitem" onClick={rodar(acoes.copiarLink)} className={BOTAO_TOPO}><Link2 className="w-3.5 h-3.5 text-ln-t4" /> {t('tarefaPainel.menu.copiarLink')}</button>}
          {clickup && <button type="button" role="menuitem" onClick={rodar(acoes.abrirClickup)} className={BOTAO_TOPO} title={t('tarefaPainel.menu.abrirClickup')}><ExternalLink className="w-3.5 h-3.5 text-ln-t4" /> ClickUp</button>}
        </div>
      )}
      {(acoes.copiarLink || clickup) && sep}
      {acoes.renomear && <ItemMenu onClick={rodar(acoes.renomear)}><Pencil className="w-3.5 h-3.5 text-ln-t4" /> {t('tarefaPainel.menu.renomear')}</ItemMenu>}
      <ItemMenu onClick={() => { fechar(); alternar() }}>
        {seguindo ? <BellOff className="w-3.5 h-3.5 text-ln-t4" /> : <Bell className="w-3.5 h-3.5 text-ln-t4" />}
        <span className="flex-1">{seguindo ? t('tarefaPainel.menu.deixarSeguir') : t('tarefaPainel.menu.seguir')}</span>
        {total > 0 && <span className="text-2xs text-ln-t4 tabular" title={t('tarefaPainel.menu.seguindo', { count: total })}>{total}</span>}
      </ItemMenu>
      {podeMover && <ItemMenu onClick={() => setMovendo(true)}><FolderInput className="w-3.5 h-3.5 text-ln-t4" /> {t('tarefaPainel.menu.moverLista')}</ItemMenu>}
      {acoes.converterSubtarefa && !item.parent_id && <ItemMenu onClick={() => setEscolhendoMae(true)}><CornerDownRight className="w-3.5 h-3.5 text-ln-t4" /> {t('tarefaPainel.menu.converterSubtarefa')}</ItemMenu>}
      {acoes.converterTarefa && item.parent_id && <ItemMenu onClick={rodar(acoes.converterTarefa)}><CornerLeftUp className="w-3.5 h-3.5 text-ln-t4" /> {t('tarefaPainel.menu.converterTarefa')}</ItemMenu>}
      {acoes.duplicar && <ItemMenu onClick={rodar(acoes.duplicar)}><Copy className="w-3.5 h-3.5 text-ln-t4" /> {t('tarefaPainel.menu.duplicar')}</ItemMenu>}
      {acoes.salvarTemplate && <ItemMenu onClick={rodar(acoes.salvarTemplate)}><LayoutTemplate className="w-3.5 h-3.5 text-ln-t4" /> {t('tarefaPainel.menu.salvarTemplate')}</ItemMenu>}
      {acoes.historico && <ItemMenu onClick={rodar(acoes.historico)}><History className="w-3.5 h-3.5 text-ln-t4" /> {t('tarefaPainel.menu.historicoSync')}</ItemMenu>}
      {(acoes.arquivar || acoes.desarquivar || acoes.excluir) && sep}
      {item.arquivada
        ? acoes.desarquivar && <ItemMenu onClick={rodar(acoes.desarquivar)}><ArchiveRestore className="w-3.5 h-3.5 text-ln-t4" /> {t('tarefaPainel.menu.desarquivar')}</ItemMenu>
        : acoes.arquivar && <ItemMenu onClick={rodar(acoes.arquivar)}><Archive className="w-3.5 h-3.5 text-ln-t4" /> {t('tarefaPainel.menu.arquivar')}</ItemMenu>}
      {acoes.excluir && <ItemMenu onClick={rodar(acoes.excluir)} className="!text-ln-red"><Trash2 className="w-3.5 h-3.5" /> {t('comum.excluir')}</ItemMenu>}
    </div>
  )
}

const LARGURA_MENU = 264

/** Busca da tarefa-mãe do "Converter em subtarefa": a mesma busca das Relações (título, link ou
 *  ID; "Só deste cliente" ligado), sem a própria tarefa. */
function EscolherMae({ item, membrosMap, onEscolher }) {
  const { t } = useI18n()
  const { buscar, escopo, placeholder } = useBuscaRelacao({ tarefaId: item.id })
  const [q, setQ] = useState('')
  const [achados, setAchados] = useState([])
  useEffect(() => {
    if (q.trim().length < 2) { setAchados([]); return undefined } // eslint-disable-line react-hooks/set-state-in-effect
    let vivo = true
    const h = setTimeout(async () => { const r = await buscar(q.trim()); if (vivo) setAchados(r || []) }, 250)
    return () => { vivo = false; clearTimeout(h) }
  }, [q, buscar])
  return (
    <div className="p-1.5 flex flex-col gap-1.5">
      <div className="ln-input !h-8 flex items-center gap-1.5">
        <Search className="w-3.5 h-3.5 text-ln-t4" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="flex-1 min-w-0 bg-transparent outline-none text-xs" />
      </div>
      {escopo && (
        <label className="self-start inline-flex items-center gap-1.5 text-2xs text-ln-t3 cursor-pointer select-none">
          <input type="checkbox" checked={escopo.ativo} onChange={escopo.alternar} className="accent-[rgb(var(--ln-accent))]" />
          {escopo.rotulo}
        </label>
      )}
      {achados.map((a) => <Achado key={a.id} a={a} membrosMap={membrosMap} onEscolher={() => onEscolher(a)} />)}
      {q.trim().length >= 2 && !achados.length && <p className="px-2 text-xs text-ln-t4">{t('tarefaPainel.busca.nadaEncontrado')}</p>}
    </div>
  )
}

/** Botão ⋯ do painel da tarefa com o menu de ações. */
export function MenuTarefa({ item, user, acoes }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  return (
    <>
      <button ref={ref} type="button" onClick={() => setOpen((v) => !v)} className={`ln-iconbtn ${open ? 'bg-ln-ink/[0.08] text-ln-t1' : ''} ${FOCO}`} aria-label={t('tarefaPainel.menu.maisAcoes')} title={t('tarefaPainel.menu.maisAcoes')} aria-haspopup="menu" aria-expanded={open}>
        <MoreHorizontal className="w-4 h-4" />
      </button>
      <Popover anchorRef={ref} open={open} onClose={() => setOpen(false)} width={LARGURA_MENU} align="right" alturaMax={520}>
        <ItensMenuTarefa item={item} user={user} acoes={acoes} fechar={() => setOpen(false)} />
      </Popover>
    </>
  )
}

/** O mesmo menu aberto pelo clique direito, na posição do cursor (`menu = { item, x, y }`). */
export function MenuContextoTarefa({ menu, user, acoes, onFechar }) {
  // âncora de tamanho zero no ponto do clique: o Popover posiciona e inverte como sempre
  const ancora = useMemo(() => ({
    current: { getBoundingClientRect: () => ({ left: menu.x, right: menu.x, top: menu.y, bottom: menu.y, width: 0, height: 0 }), contains: () => false },
  }), [menu.x, menu.y])
  return (
    <Popover anchorRef={ancora} open onClose={onFechar} width={LARGURA_MENU} alturaMax={520}>
      <ItensMenuTarefa item={menu.item} user={user} acoes={acoes} fechar={onFechar} />
    </Popover>
  )
}

