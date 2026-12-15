// Área de tarefas do VertaTask: tudo o que fica à direita da coluna de pastas. Abas de
// visualização, barra de ferramentas, Lista/Quadro/Calendário/Gantt, sidebars da view
// (configurações, nova, filtros), seleção em massa, "Aplicar template" e o painel da tarefa.
//
// É a MESMA tela em dois lugares, então qualquer mudança aqui aparece nos dois:
//   - /tarefas (src/pages/Tarefas.jsx), que põe em volta a coluna de pastas, o cabeçalho
//     e as seções próprias do VertaTask (Intake, Cycles, Templates, Pages, Analytics);
//   - aba Tarefas do hub da página do cliente (TarefasDoCliente.jsx), travada na pasta dele.
//
// Quem usa passa os hooks de dados (t = useTarefas, vt = useVertaTask) e a seleção (sel). A
// view ativa (?view=) e a tarefa aberta (?tarefa=) ficam na URL da página onde a área está.
// Ganchos: `cabecalho(api)` (topo da coluna), `secao(api)` (conteúdo no lugar das views:
// Intake, Templates…), `antesDaView` (acima da view: Cycles), `largura` (largura do quadro
// medida por quem usa; sem ela a área mede a si mesma), `atalhoCriar` (tecla C),
// `onIrParaLista(listaId, tarefaId)` (depois de aplicar um template) e `onAbrirTemplate(id)`.
import { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef, useDeferredValue, startTransition, lazy, Suspense } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import {
  ChevronRight, X, Loader2, Maximize2, Minimize2, CalendarDays, CircleDot, Users, Flag, Hourglass,
  Shapes, CalendarClock, CornerDownRight, CloudUpload, Archive, ArchiveRestore,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { AbasViews, FerramentasView } from './BarraViews'
import { PainelConfigView, PainelNovaView } from './PainelView'
import PainelFiltros from './PainelFiltros'
import { escopoDaSelecao, chaveEscopo, viewsDoEscopo, igualConfig, passaResponsaveis, nomeResponsavelFiltro, patchColunas, normalizarLarguraNome, subtarefasEmVigor } from '../../lib/viewsTarefas'
import { passaFiltros, contarRegras, periodoConclusao } from '../../lib/filtrosTarefas'
import { statusDaLista, statusDasListas, agruparItens, filtrarItens, STATUSES_PADRAO, novoId, rotuloStatus, paraInputDate } from '../../lib/tarefas'
import { fmtCurto } from './Calendario'
import { useI18n } from '../../i18n'
import ListaView from './ListaView'
import QuadroView from './QuadroView'
import TarefaPanel from './TarefaPanel'
import NovaTarefaPanel from './NovaTarefaPanel'
import CalendarioView from './CalendarioView'
import AplicarTemplateView from './AplicarTemplateView'
import { templateDaTarefa } from '../../lib/templates'
import { FOCO, StatusCampo, DataCampo, PrioridadeCampo, TipoTarefaCampo, EstimativaCampo } from './Campos'
import BarraSelecao, { BotaoBarra, ResponsaveisEmMassa, aplicarDiferenca } from './BarraSelecao'
import { contarTarefas, useConfirmar } from './Confirmacao'
import { useDesfazer } from './Desfazer'
import { useCascata, carregarGrafoCascata } from '../../hooks/useCascata'
import { useBloqueios } from '../../hooks/useBloqueios'
import EntregaPainel from './EntregaPainel'
import IndicadoresTarefas from './IndicadoresTarefas'
import { ID_RASCUNHO_TEMPLATE, guardarRascunhoTemplate } from '../../lib/rascunhoTemplate'
import { MenuTarefa, MenuContextoTarefa, linhaRelacao } from './TarefaExtras'

export const PAINEL_LARGURA = 480 // padrão do painel da tarefa; quem usa arrasta a borda esquerda (tarefas.larguraPainel)
const PAINEL_MIN = 380
const PAINEL_MAX = 1000
export const limitarPainel = (w) => (Number.isFinite(w) ? Math.round(Math.min(PAINEL_MAX, Math.max(PAINEL_MIN, w))) : PAINEL_LARGURA)

/** Alça na borda esquerda do painel da tarefa: arrastar, ← → de 20 px com foco, duplo clique volta ao padrão. */
export function AlcaPainel({ largura, onLargura }) {
  const { t } = useI18n()
  const [arrastando, setArrastando] = useState(false)
  const iniciar = (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    const x0 = e.clientX
    setArrastando(true)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    const mover = (ev) => onLargura(limitarPainel(largura + x0 - ev.clientX))
    const soltar = () => {
      window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar)
      document.body.style.cursor = ''; document.body.style.userSelect = ''
      setArrastando(false)
    }
    window.addEventListener('pointermove', mover); window.addEventListener('pointerup', soltar)
  }
  const teclado = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    onLargura(limitarPainel(largura + (e.key === 'ArrowLeft' ? 20 : -20)))
  }
  return (
    <span
      role="separator" aria-orientation="vertical" aria-label={t('tarefas.area.larguraPainelAria')} tabIndex={0}
      title={t('tarefas.area.larguraPainelTitulo')}
      onPointerDown={iniciar} onKeyDown={teclado} onDoubleClick={() => onLargura(PAINEL_LARGURA)}
      className={`absolute -left-1.5 inset-y-0 z-10 w-3 flex justify-center cursor-col-resize group/alcap ${FOCO}`}
    >
      <span className={`w-0.5 h-full transition-colors ${arrastando ? 'bg-ln-accent' : 'bg-transparent group-hover/alcap:bg-ln-accent/70 group-focus-visible/alcap:bg-ln-accent'}`} />
    </span>
  )
}
// O painel da tarefa fica sempre por cima da lista; abaixo desta largura ganha um fundo escuro
// que fecha ao clicar. Acima, a lista continua clicável (clicar em outra linha troca a tarefa).
const FUNDO_ATE = 1200

export function lerPref(chave, padrao) {
  try { const v = localStorage.getItem(`tarefas.${chave}`); return v == null ? padrao : JSON.parse(v) } catch { return padrao }
}
export function gravarPref(chave, v) {
  try { localStorage.setItem(`tarefas.${chave}`, JSON.stringify(v)) } catch { /* noop */ }
}

export function useLarguraDoConteudo(ref) {
  const [w, setW] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1440))
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => setW(entries[0]?.contentRect?.width || window.innerWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return w
}

export function estaDigitando() {
  const el = document.activeElement
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

// a biblioteca do Gantt (~40 kB gzip) só baixa quando alguém abre a aba Gantt
const GanttView = lazy(() => import('./GanttView'))

const SEM_FILHOS = new Map() // subtarefas "Separar": cada uma vira linha própria, sem aninhar
const SEM_PERIODO = [-Infinity, Infinity]
// shortcut: a biblioteca do Gantt trava ~18 s com 14 mil barras; sem filtro de data de conclusão, "Todas" desenha lá
// só as concluídas destes dias. Tirar quando o Gantt aguentar o volume.
const DIAS_CONCLUIDAS_GANTT = 30

// ── Desfazer (Desfazer.jsx) ──
const CHAVES_DATA = ['data_inicio', 'data_vencimento']
const statusDe = (it) => ({ status: it.status, status_tipo: it.status_tipo, data_conclusao: it.data_conclusao ?? null })
// concluir uma recorrente cria a próxima ou reabre esta com datas novas (trigger da migration 152): o Desfazer
// volta também as datas e a regra (a próxima criada é apagada à parte, `apagarGeradas`)
const voltaConclusao = (it) => (it.recorrencia ? {
  ...statusDe(it), data_inicio: it.data_inicio ?? null, data_vencimento: it.data_vencimento ?? null,
  recorrencia: it.recorrencia, recorrencia_gerou: it.recorrencia_gerou ?? null,
} : statusDe(it))
/** A tarefa que o trigger criou ao concluir `antes` (resposta da gravação em `r.data`), ou null. */
const geradaAoConcluir = (antes, r) => {
  const g = r?.data?.recorrencia_gerou
  return g && g !== antes?.recorrencia_gerou ? g : null
}
const soData = (patch) => Object.fromEntries(CHAVES_DATA.map((k) => [k, patch[k] ?? null]))
/** "Vencimento removido: Título", "Início alterado: Título" ou "Datas de 4 tarefas alteradas". */
function mensagemData(tr, antes, patch, n) {
  if (n > 1) return tr('tarefas.desfazer.datasN', { n })
  const campo = 'data_vencimento' in patch ? 'vencimento' : 'inicio'
  const k = campo === 'vencimento' ? 'data_vencimento' : 'data_inicio'
  const acao = patch[k] == null ? 'Removido' : 'Alterado'
  return tr(`tarefas.desfazer.${campo}${acao}`, { titulo: antes?.titulo || '' })
}

/** Listas onde a tarefa nova cai: a lista escolhida; na pasta, a "Geral" (onde Intake e templates já criam). */
function listaPadraoDe(sel, listasEscopo, t) {
  if (sel.tipo === 'lista') return sel.id
  if (sel.tipo === 'pasta') return (listasEscopo.find((l) => l.nome === 'Geral') || listasEscopo[0])?.id || null
  const ult = lerPref('sel', null)
  if (ult?.tipo === 'lista' && t.listasMap.has(ult.id)) return ult.id
  if (ult?.tipo === 'pasta') { const ls = t.listas.filter((l) => l.pasta_id === ult.id); return (ls.find((l) => l.nome === 'Geral') || ls[0])?.id || null }
  return null
}

export default function AreaTarefas({
  t, vt, sel, user, projects, teamMembers, squads, showToast,
  largura: larguraExterna = null, recarregarTick = 0, cabecalho = null, secao = null, antesDaView = null,
  semRolagem = false, atalhoCriar = true, onIrParaLista, onAbrirTemplate,
}) {
  const [params, setParams] = useSearchParams()
  const { t: tr, lang } = useI18n() // `t` é o useTarefas (prop)
  const navigate = useNavigate()
  const areaRef = useRef(null)
  const larguraPropria = useLarguraDoConteudo(areaRef)
  const largura = larguraExterna ?? larguraPropria

  const [busca, setBusca] = useState('')
  const [rascunhoView, setRascunhoView] = useState(null) // { chave, config }: o que mudou na tela e não foi salvo
  const [painelView, setPainelView] = useState(null) // null | 'config' | 'nova' | 'filtros' (sidebar à direita)
  const [painelExpandido, setPainelExpandido] = useState(false)
  const [selecionadas, setSelecionadas] = useState(() => new Set()) // seleção da Lista (barra no rodapé)
  const [menuTarefa, setMenuTarefa] = useState(null) // clique direito: { item, x, y, origem }
  const [renomeandoId, setRenomeandoId] = useState(null) // "Renomear" na própria linha da Lista
  const [emMassa, setEmMassa] = useState(false)
  const [confirmar, dialogoConfirmar] = useConfirmar()
  // "Desfazer" por 10 s depois de concluir, excluir, arquivar e mudar/tirar data (Desfazer.jsx)
  const [oferecerDesfazer, avisoDesfazer] = useDesfazer({ avisar: showToast })
  const [aplicandoTpl, setAplicandoTpl] = useState(null) // { template, listaId }: tela "Aplicar template"
  const [novaInicial, setNovaInicial] = useState(null) // rascunho de tarefa nova no painel lateral (NovaTarefaPanel)
  // largura da coluna Nome da Lista: preferência local, a mesma em todas as views
  const [larguraNome, setLarguraNome] = useState(() => normalizarLarguraNome(lerPref('larguraNome', null)))
  useEffect(() => gravarPref('larguraNome', larguraNome), [larguraNome])
  const [larguraPainel, setLarguraPainel] = useState(() => limitarPainel(lerPref('larguraPainel', PAINEL_LARGURA)))
  useEffect(() => gravarPref('larguraPainel', larguraPainel), [larguraPainel])

  const tarefaAbertaId = params.get('tarefa')
  const abrirTemplate = useCallback((id) => {
    if (onAbrirTemplate) onAbrirTemplate(id)
    else navigate(`/tarefas?aba=templates${id ? `&template=${id}` : ''}`)
  }, [onAbrirTemplate, navigate])

  // ── Visualizações: abas da pasta (ou de Minhas/Todas), src/lib/viewsTarefas.js ──
  // A tela mostra o rascunho da view ativa; a barra mexe no rascunho e "Salvar
  // visualização" grava. A sidebar de configurações grava na hora.
  const mostrarViews = !secao
  const escopoViews = useMemo(() => escopoDaSelecao(sel, t.listasMap), [sel, t.listasMap])
  const chaveEsc = chaveEscopo(escopoViews)
  const persistente = !!escopoViews
  const { padrao: viewsPadrao, salvas: viewsSalvas } = useMemo(() => viewsDoEscopo(vt.views, escopoViews, user?.id), [vt.views, escopoViews, user?.id, lang]) // eslint-disable-line react-hooks/exhaustive-deps
  const viewParam = params.get('view')
  const viewAtiva = useMemo(() => {
    const todasV = [...viewsPadrao, ...viewsSalvas]
    return todasV.find((v) => v.chave === viewParam) || todasV.find((v) => v.chave === lerPref(`viewAtiva.${chaveEsc}`, null)) || viewsPadrao[0]
  }, [viewsPadrao, viewsSalvas, viewParam, chaveEsc])
  const chaveRascunho = `${chaveEsc}|${viewAtiva.chave}`
  const configAtual = rascunhoView?.chave === chaveRascunho ? rascunhoView.config : viewAtiva.config
  const alterada = persistente && !igualConfig(viewAtiva.config, configAtual)
  // A barra e os painéis usam `configAtual`/`busca` (respondem no clique); filtros, grupos e a view
  // usam `tela`, que o React atualiza logo depois, sem travar o clique nem a digitação. Enquanto
  // isso `atualizando` esmaece a view. Trocar de pasta não adia: a view antiga não serve para ela.
  const chaveSel = `${sel.tipo}:${sel.id || ''}`
  const telaAtual = useMemo(() => ({ chaveSel, chave: chaveRascunho, config: configAtual, busca }), [chaveSel, chaveRascunho, configAtual, busca])
  const telaAdiada = useDeferredValue(telaAtual)
  const tela = telaAdiada.chaveSel === chaveSel ? telaAdiada : telaAtual
  const atualizando = tela !== telaAtual
  const config = tela.config
  // compartilhada (pública) = qualquer pessoa edita nome e configuração; quem vê e excluir ficam com o dono
  const souDonoView = viewAtiva.donoId === user?.id
  const podeEditarView = persistente && (viewAtiva.padrao || souDonoView || viewAtiva.acesso === 'publica')
  const view = config.tipo
  const agrupar = config.agrupar
  // "Arquivadas" da barra (pasta, lista ou Minhas): a área passa a mostrar só as arquivadas do
  // escopo, concluídas incluídas. É da tela, não da view, e volta ao normal ao trocar de escopo.
  const podeVerArquivadas = sel.tipo === 'lista' || sel.tipo === 'pasta' || sel.tipo === 'minhas'
  const [verArquivadasEm, setVerArquivadasEm] = useState(null)
  const verArquivadas = podeVerArquivadas && verArquivadasEm === chaveSel
  const [lendoArquivadas, setLendoArquivadas] = useState(false)
  // filtrar por data de conclusão já pede as concluídas, mesmo com o botão da barra desligado
  const periodoFiltro = useMemo(() => periodoConclusao(config.filtros), [config.filtros])
  const mostrarConcluidas = config.concluidas || verArquivadas || !!periodoFiltro
  // em "Minhas tarefas" o responsável é sempre a pessoa logada: o filtro da barra fica travado
  const respBloqueado = sel.tipo === 'minhas'
  const respFiltro = useMemo(() => (respBloqueado ? [] : config.responsaveis), [respBloqueado, config.responsaveis])

  const editarView = useCallback((patch) => {
    setRascunhoView((prev) => ({ chave: chaveRascunho, config: { ...(prev?.chave === chaveRascunho ? prev.config : viewAtiva.config), ...patch } }))
  }, [chaveRascunho, viewAtiva])
  const gravarView = useCallback((patch) => (viewAtiva.padrao
    ? vt.salvarViewPadrao({ escopo: escopoViews, tipo: viewAtiva.chave, nome: viewAtiva.nome, patch })
    : vt.atualizarView(viewAtiva.row.id, patch)), [viewAtiva, escopoViews, vt])
  const salvarVisualizacao = useCallback(async () => {
    if (!podeEditarView || !alterada) return
    const r = await gravarView({ config: configAtual })
    if (r.error) showToast(r.error, 'error'); else { setRascunhoView(null); showToast(tr('tarefas.area.viewSalva', { nome: viewAtiva.rotulo ?? viewAtiva.nome })) }
  }, [podeEditarView, alterada, gravarView, configAtual, viewAtiva.rotulo, viewAtiva.nome, showToast, tr])
  const reverterView = useCallback(() => { setRascunhoView(null); showToast(tr('tarefas.area.alteracoesRevertidas')) }, [showToast, tr])
  // sidebar de configurações: grava na hora (levando junto o que estava pendente na barra)
  const editarViewNaSidebar = useCallback(async (patch) => {
    const novo = { ...configAtual, ...patch }
    setRascunhoView({ chave: chaveRascunho, config: novo })
    if (!podeEditarView) return
    const r = await gravarView({ config: novo })
    if (r.error) showToast(r.error, 'error')
  }, [configAtual, chaveRascunho, podeEditarView, gravarView, showToast])
  const metaView = useCallback(async (patch) => {
    const r = await gravarView(patch)
    if (r.error) showToast(r.error, 'error')
    else if (patch.acesso) showToast(patch.acesso === 'privada' ? tr('tarefas.area.soVoceVeAgora') : tr('tarefas.area.compartilhadaTime'))
  }, [gravarView, showToast, tr])
  const abrirView = useCallback((v) => {
    gravarPref(`viewAtiva.${chaveEsc}`, v.chave)
    setRascunhoView(null)
    setPainelView((p) => (p === 'nova' ? null : p))
    const p = new URLSearchParams(params)
    p.set('view', v.chave)
    setParams(p)
  }, [chaveEsc, params, setParams])
  const criarVisualizacao = useCallback(async ({ nome, publica, cfg = configAtual }) => {
    const r = await vt.criarView({ nome, config: cfg, acesso: publica ? 'publica' : 'privada', escopo: escopoViews })
    if (r.error) { showToast(r.error, 'error'); return r }
    abrirView({ chave: r.data.id })
    setPainelView('config')
    showToast(tr('tarefas.area.viewCriada', { nome }))
    return r
  }, [vt, configAtual, escopoViews, abrirView, showToast, tr])
  const excluirVisualizacao = useCallback(async () => {
    if (viewAtiva.padrao) return
    const r = await vt.excluirView(viewAtiva.row.id)
    if (r.error) { showToast(r.error, 'error'); return }
    setPainelView(null)
    abrirView(viewsPadrao[0])
    showToast(tr('tarefas.area.viewExcluida'))
  }, [vt, viewAtiva, viewsPadrao, abrirView, showToast, tr])

  // abre no construtor um rascunho com a tarefa e as subtarefas; nada é gravado até o
  // Salvar de lá, onde nome, prazos e responsáveis são ajustados
  const salvarComoModelo = useCallback((item, subs = []) => {
    guardarRascunhoTemplate({ nome: item.titulo?.trim() || tr('templates.novoTemplate'), itens: templateDaTarefa(item, subs) })
    abrirTemplate(ID_RASCUNHO_TEMPLATE)
  }, [abrirTemplate, tr])

  const abrirTarefa = useCallback((id) => {
    if (id) { setPainelView(null); setNovaInicial(null) }
    const p = new URLSearchParams(params)
    if (id) p.set('tarefa', id); else p.delete('tarefa')
    setParams(p, { replace: !!params.get('tarefa') })
  }, [params, setParams])
  const fecharPainel = useCallback(() => { setPainelExpandido(false); abrirTarefa(null) }, [abrirTarefa])
  const abrirPainelView = useCallback((qual) => {
    if (qual && tarefaAbertaId) abrirTarefa(null)
    setPainelView(qual)
  }, [tarefaAbertaId, abrirTarefa])

  // ── Escopo: listas da seleção ────────────────────────────────────────────
  // Lista pessoal (só a do usuário vem do banco): grupo próprio no topo dos seletores de lista
  const grupoPessoal = useMemo(() => (t.listaPessoal ? [{ pasta: null, rotulo: tr('horas.pessoal.grupoBusca'), pessoal: true, listas: [t.listaPessoal] }] : []), [t.listaPessoal, tr])
  const naListaPessoal = !!(sel.tipo === 'lista' && t.listaPessoal && sel.id === t.listaPessoal.id)
  const listasEscopo = useMemo(() => {
    if (sel.tipo === 'lista') { const l = t.listasMap.get(sel.id); return l ? [l] : [] }
    if (sel.tipo === 'pasta') return t.listas.filter((l) => l.pasta_id === sel.id)
    return []
  }, [sel, t.listas, t.listasMap])

  useEffect(() => {
    if (t.loadingEstrutura) return
    const force = recarregarTick > 0
    if (sel.tipo === 'minhas') t.carregarMinhas({ force })
    else if (sel.tipo === 'todas') t.carregarAbertas({ force })
    else if (sel.tipo === 'ciclo' && sel.id) t.carregarPorCampo('ciclo_id', sel.id, { force })
    else if (listasEscopo.length) t.carregarListas(listasEscopo.map((l) => l.id), { force })
  }, [sel.tipo, sel.id, t.carregarPorCampo, t.carregarAbertas, listasEscopo, t.loadingEstrutura, t.carregarMinhas, t.carregarListas, recarregarTick]) // eslint-disable-line react-hooks/exhaustive-deps

  // Tarefa aberta (uma vez por tarefa): carregarTarefa traz a tarefa, as subtarefas, os pais até
  // a raiz e as irmãs. O escopo não basta: "Minhas" só carrega o que é da pessoa e "Todas" só as
  // abertas, então o painel mostraria parte das subtarefas e da Hierarquia. Se a tarefa sair da
  // memória com o painel aberto (excluída por outra pessoa, por exemplo), lê de novo; se não
  // existir mais, o painel diz isso em vez de ficar carregando.
  const hierarquiaLida = useRef(new Set())
  const [naoAchadas, setNaoAchadas] = useState(() => new Set())
  const abertaPresente = !!(tarefaAbertaId && t.itens[tarefaAbertaId])
  useEffect(() => {
    if (!tarefaAbertaId) return
    if (abertaPresente && hierarquiaLida.current.has(tarefaAbertaId)) return
    hierarquiaLida.current.add(tarefaAbertaId)
    const id = tarefaAbertaId
    t.carregarTarefa(id).then((row) => {
      setNaoAchadas((prev) => {
        if (!row === prev.has(id)) return prev
        const n = new Set(prev)
        if (row) n.delete(id); else n.add(id)
        return n
      })
    })
  }, [tarefaAbertaId, abertaPresente]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!verArquivadas) return
    let vivo = true
    setLendoArquivadas(true)
    t.carregarArquivadas(sel.tipo === 'minhas' ? { responsavel: user?.id } : { listaIds: listasEscopo.map((l) => l.id) }).then((r) => {
      if (!vivo) return
      setLendoArquivadas(false)
      if (r.error) showToast(r.error, 'error')
    })
    return () => { vivo = false }
  }, [verArquivadas, sel.tipo, listasEscopo, user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // "Todas" só carrega as abertas; as concluídas (~14 mil) vêm à parte quando a tela as mostra:
  // só o período do filtro de data de conclusão ou, sem ele, todas.
  const concluidasEmTodas = sel.tipo === 'todas' && mostrarConcluidas
  const [concluidasDe, concluidasAte] = periodoFiltro || SEM_PERIODO
  const [lendoConcluidas, setLendoConcluidas] = useState(false)
  useEffect(() => {
    if (!concluidasEmTodas) return
    let vivo = true
    setLendoConcluidas(true)
    t.carregarConcluidas([concluidasDe, concluidasAte], { force: recarregarTick > 0 }).then((r) => {
      if (!vivo) return
      startTransition(() => setLendoConcluidas(false)) // some junto com a entrada das tarefas (useTarefas)
      if (r.error) showToast(r.error, 'error')
    })
    return () => { vivo = false }
  }, [concluidasEmTodas, concluidasDe, concluidasAte, recarregarTick]) // eslint-disable-line react-hooks/exhaustive-deps

  const recarregar = useCallback(() => {
    if (listasEscopo.length) t.carregarListas(listasEscopo.map((l) => l.id), { force: true })
    else if (sel.tipo === 'todas') {
      t.carregarAbertas({ force: true })
      if (concluidasEmTodas) t.carregarConcluidas([concluidasDe, concluidasAte], { force: true })
    }
    else if (sel.tipo === 'minhas') t.carregarMinhas({ force: true })
    else if (sel.tipo === 'ciclo' && sel.id) t.carregarPorCampo('ciclo_id', sel.id, { force: true })
  }, [t, listasEscopo, sel.tipo, sel.id, concluidasEmTodas, concluidasDe, concluidasAte])

  const statuses = useMemo(() => {
    if (sel.tipo === 'lista') return listasEscopo[0] ? statusDaLista(listasEscopo[0]) : STATUSES_PADRAO
    if (sel.tipo === 'pasta') return listasEscopo.length ? statusDasListas(listasEscopo) : STATUSES_PADRAO
    return statusDasListas(t.listas)
  }, [sel.tipo, listasEscopo, t.listas])

  const membrosMap = useMemo(() => new Map((teamMembers || []).map((m) => [m.id, m])), [teamMembers])

  // ── Itens do escopo ──────────────────────────────────────────────────────
  // Arquivadas ficam na memória só quando abertas pelo link ou pedidas pelo "Arquivadas": a área
  // mostra ou só as arquivadas ou só as que não estão.
  const todos = useMemo(() => Object.values(t.itens).filter((it) => !!it.arquivada === verArquivadas), [t.itens, verArquivadas])
  const itensEscopo = useMemo(() => {
    if (sel.tipo === 'minhas') return todos.filter((it) => (it.responsaveis || []).includes(user?.id))
    if (sel.tipo === 'todas') return todos
    if (sel.tipo === 'ciclo') return todos.filter((it) => it.ciclo_id === sel.id)
    const ids = new Set(listasEscopo.map((l) => l.id))
    return todos.filter((it) => ids.has(it.lista_id))
  }, [todos, sel.tipo, sel.id, listasEscopo, user?.id])

  const filhosDe = useMemo(() => {
    const m = new Map()
    for (const it of todos) {
      if (!it.parent_id) continue
      if (!m.has(it.parent_id)) m.set(it.parent_id, [])
      m.get(it.parent_id).push(it)
    }
    return m
  }, [todos])

  const topo = useMemo(() => {
    // em "Todas", com as concluídas escondidas, a subtarefa aberta de uma mãe concluída continua no topo
    const soAbertas = sel.tipo === 'todas' && !mostrarConcluidas
    const ids = new Set(itensEscopo.filter((i) => !soAbertas || i.status_tipo !== 'closed').map((i) => i.id))
    return itensEscopo.filter((it) => !it.parent_id || !ids.has(it.parent_id))
  }, [itensEscopo, sel.tipo, mostrarConcluidas])

  // Recolhidas/Expandidas: filtra e agrupa só as tarefas de cima (as subtarefas vêm junto do
  // pai). Separar: cada tarefa e subtarefa é avaliada e agrupada pelos próprios campos.
  // Filtros da barra (busca, responsáveis, concluídas) E filtros avançados da sidebar.
  // Filtro por data de conclusão separa sempre (subtarefasEmVigor).
  const modoSubtarefas = subtarefasEmVigor(config)
  const separar = modoSubtarefas === 'separar'
  const baseFiltro = separar ? itensEscopo : topo
  // squad do cliente de cada lista (lista → pasta → projeto), para o campo Squad dos filtros
  const squadDaLista = useMemo(() => {
    const doProjeto = new Map((projects || []).map((p) => [p.id, p.squad || null]))
    const daPasta = new Map(t.pastas.map((p) => [p.id, p.project_id ? doProjeto.get(p.project_id) || null : null]))
    return new Map(t.listas.map((l) => [l.id, daPasta.get(l.pasta_id) || null]))
  }, [projects, t.pastas, t.listas])
  const filtrados = useMemo(() => {
    const resp = respFiltro
    const ctxFiltro = { squadDe: (it) => squadDaLista.get(it.lista_id) }
    return filtrarItens(baseFiltro, { busca: tela.busca, mostrarConcluidas })
      .filter((it) => passaResponsaveis(it, resp))
      .filter((it) => passaFiltros(it, config.filtros, ctxFiltro))
  }, [baseFiltro, tela.busca, mostrarConcluidas, respFiltro, config.filtros, squadDaLista])
  // filtrando por conclusão, a mãe pode não ter sido lida (concluída fora do período, ou de outra
  // pessoa em "Minhas"): busca uma vez cada, para o "↳ mãe" ao lado da subtarefa
  const maesPedidas = useRef(new Set())
  useEffect(() => {
    if (!periodoFiltro) return
    const faltam = [...new Set(filtrados.map((it) => it.parent_id))].filter((id) => id && !t.itens[id] && !maesPedidas.current.has(id))
    if (!faltam.length) return
    for (const id of faltam) maesPedidas.current.add(id)
    t.carregarPorIds(faltam)
  }, [periodoFiltro, filtrados]) // eslint-disable-line react-hooks/exhaustive-deps
  const ganttRecente = view === 'gantt' && concluidasEmTodas && !periodoFiltro
  const itensGantt = useMemo(() => {
    if (!ganttRecente) return filtrados
    const desde = new Date().setHours(0, 0, 0, 0) - DIAS_CONCLUIDAS_GANTT * 86400000
    return filtrados.filter((it) => it.status_tipo !== 'closed' || new Date(it.data_conclusao) >= desde)
  }, [ganttRecente, filtrados])
  // Indicadores do topo: os mesmos filtros da tela, sempre com as concluídas (IndicadoresTarefas.jsx)
  const filtrarParaIndicadores = useCallback((linhas) => {
    const ctxFiltro = { squadDe: (it) => squadDaLista.get(it.lista_id) }
    return filtrarItens(linhas, { busca: tela.busca, mostrarConcluidas: true })
      .filter((it) => separar || !it.parent_id)
      .filter((it) => passaResponsaveis(it, respFiltro))
      .filter((it) => passaFiltros(it, config.filtros, ctxFiltro))
  }, [tela.busca, separar, respFiltro, config.filtros, squadDaLista])
  const itensIndicadores = useMemo(() => {
    const ctxFiltro = { squadDe: (it) => squadDaLista.get(it.lista_id) }
    return filtrarItens(baseFiltro, { busca: tela.busca, mostrarConcluidas: true })
      .filter((it) => passaResponsaveis(it, respFiltro))
      .filter((it) => passaFiltros(it, config.filtros, ctxFiltro))
  }, [baseFiltro, tela.busca, respFiltro, config.filtros, squadDaLista])
  const idsEscopo = useMemo(() => new Set(itensEscopo.map((i) => i.id)), [itensEscopo])
  // Em "Minhas" a lista só tem as subtarefas da pessoa; o painel recebe filhosDe, com todas
  // (sem isso, abrir uma tarefa traria para a lista as subtarefas dos outros).
  const filhosVisao = useMemo(() => {
    if (separar) return SEM_FILHOS
    if (sel.tipo !== 'minhas') return filhosDe
    const m = new Map()
    for (const it of itensEscopo) {
      if (!it.parent_id) continue
      if (!m.has(it.parent_id)) m.set(it.parent_id, [])
      m.get(it.parent_id).push(it)
    }
    return m
  }, [separar, sel.tipo, filhosDe, itensEscopo])

  const grupos = useMemo(() => {
    const g = agruparItens(filtrados, agrupar, { statuses, membrosMap, listasMap: t.listasMap, ciclosMap: vt.ciclosMap })
    if (agrupar === 'status' && view === 'quadro') {
      const existentes = new Map(g.map((x) => [x.key, x]))
      return statuses
        .filter((s) => mostrarConcluidas || s.tipo !== 'closed')
        .map((s) => existentes.get(s.key) || { key: s.key, label: rotuloStatus(s.label || s.key), cor: s.cor, itens: [] })
    }
    return g
  }, [filtrados, agrupar, statuses, membrosMap, t.listasMap, vt.ciclosMap, view, mostrarConcluidas, lang]) // eslint-disable-line react-hooks/exhaustive-deps

  const contagemComentarios = useMemo(() => {
    const m = {}
    for (const [id, arr] of Object.entries(t.comentarios)) m[id] = arr.length
    return m
  }, [t.comentarios])

  const listaPadraoId = useMemo(() => listaPadraoDe(sel, listasEscopo, t), [sel, listasEscopo, t])

  // ── Ações ────────────────────────────────────────────────────────────────
  const onCriar = useCallback(async (payload) => {
    // dentro de um cycle, a tarefa nova já nasce nele
    const escopo = payload.parent_id ? {} : { ciclo_id: sel.tipo === 'ciclo' ? sel.id : undefined }
    const r = await t.criarTarefa({ ...payload, ...escopo })
    if (r.error) showToast(r.error, 'error')
    return r
  }, [t, sel, showToast])
  // Desfazer de data: durante um onAtualizar que mexe em data, guarda como cada tarefa gravada
  // (a escolhida e as que a cascata levou) estava antes, para regravar tudo de volta.
  const registroDatas = useRef(null) // null | [{ id, patch }]
  // mexer numa data passa pela cascata (dependentes andam junto, pai recalculado; src/lib/cascata.js)
  const gravarCascata = useCallback(async (id, patch) => {
    const reg = registroDatas.current
    if (reg && !reg.some((g) => g.id === id)) {
      const chaves = [...new Set([...Object.keys(patch), ...CHAVES_DATA])]
      let antes = t.itens[id]
      if (!antes) {
        const { data } = await supabase.from('tarefas_itens').select(chaves.join(',')).eq('id', id).maybeSingle()
        antes = data
      }
      if (antes) reg.push({ id, patch: Object.fromEntries(chaves.map((k) => [k, antes[k] ?? null])) })
    }
    if (t.itens[id]) return t.atualizarTarefa(id, patch)
    // dependente fora da tela (outra lista, "Minhas"): grava sem pôr na tela
    const { error } = await supabase.from('tarefas_itens').update(patch).eq('id', id)
    if (error) return { error: error.message }
    t.agendarPush()
    return {}
  }, [t])
  const carregarGrafo = useCallback((id) => carregarGrafoCascata(supabase, id, t.itens), [t.itens])
  const atualizarComCascata = useCascata({ carregarGrafo, gravar: gravarCascata, confirmar, avisar: showToast })
  /** Desfazer: regrava cada tarefa como estava, sem cascata (volta exatamente ao anterior). */
  const regravar = useCallback(async (antes) => {
    let falhas = 0
    for (const { id, patch } of antes) { const r = await gravarCascata(id, patch); if (r?.error) falhas++ }
    return falhas ? { error: tr('tarefas.desfazer.falhou', { n: falhas }) } : {}
  }, [gravarCascata, tr])
  const onAtualizar = useCallback(async (id, patch) => {
    if (!CHAVES_DATA.some((k) => k in patch)) {
      const r = await atualizarComCascata(id, patch)
      if (r?.error) showToast(r.error, 'error')
      return r // a descrição usa o resultado para apagar o rascunho local só depois de gravado
    }
    const antes = t.itens[id]
    registroDatas.current = []
    let r, gravadas
    try { r = await atualizarComCascata(id, patch) } finally { gravadas = registroDatas.current; registroDatas.current = null }
    if (r?.error) showToast(r.error, 'error')
    // cancelou na cascata ou deu erro antes de gravar: sem o que desfazer
    if (!gravadas.length) return
    // escolheu a mesma data que já estava
    const igual = gravadas.length === 1 && CHAVES_DATA.every((k) => !(k in patch) || (patch[k] ?? null) === (antes?.[k] ?? null))
    if (igual) return
    oferecerDesfazer({ mensagem: mensagemData(tr, antes, patch, gravadas.length), desfazer: () => regravar(gravadas) })
  }, [atualizarComCascata, showToast, t.itens, oferecerDesfazer, regravar, tr])
  // Desfazer de uma conclusão recorrente: apaga a próxima que o banco criou (e as subtarefas dela, em cascata);
  // a exclusão segue para o ClickUp pela outbox (ou só cancela a criação que ainda não foi)
  const { carregarPorIds } = t
  const apagarGeradas = useCallback(async (ids) => {
    if (!ids.length) return {}
    const { error } = await supabase.from('tarefas_itens').delete().in('id', ids)
    if (error) return { error: error.message }
    t.agendarPush()
    return {}
  }, [t])
  const onMudarStatus = useCallback(async (item, s) => {
    const antes = t.itens[item.id] || item
    const r = await t.mudarStatus(item, s)
    if (r.error) { showToast(r.error, 'error'); return }
    if (s.tipo === 'closed' && antes.status_tipo !== 'closed') {
      const gerada = geradaAoConcluir(antes, r)
      const reabriu = !gerada && antes.recorrencia && r.data && r.data.status_tipo !== 'closed'
      let mensagem = tr('tarefas.desfazer.concluida', { titulo: antes.titulo })
      if (gerada) {
        // a próxima já aparece (o realtime também traria, mas só se ela couber no que está carregado)
        await carregarPorIds([gerada])
        const { data: prox } = await supabase.from('tarefas_itens').select('data_vencimento').eq('id', gerada).maybeSingle()
        mensagem = tr('tarefas.desfazer.concluidaProxima', { titulo: antes.titulo, data: (prox?.data_vencimento ? fmtCurto(paraInputDate(prox.data_vencimento)) : '') })
      } else if (reabriu) {
        mensagem = tr('tarefas.desfazer.recorreu', { titulo: antes.titulo, data: (r.data.data_vencimento ? fmtCurto(paraInputDate(r.data.data_vencimento)) : '') })
      }
      oferecerDesfazer({
        mensagem,
        desfazer: async () => {
          const x = gerada ? await apagarGeradas([gerada]) : {}
          const y = await regravar([{ id: item.id, patch: voltaConclusao(antes) }])
          return x.error ? x : y
        },
      })
    }
  }, [t, showToast, oferecerDesfazer, regravar, tr, carregarPorIds, apagarGeradas])
  // "+ Tarefa" / C abrem o rascunho; a tarefa só é criada no "Criar tarefa". Em Minhas/Todas
  // a lista é escolhida no rascunho (a última visitada vem marcada) e, em Minhas, o responsável é você.
  const novaTarefa = useCallback(() => {
    if (tarefaAbertaId) abrirTarefa(null)
    setPainelView(null)
    const eu = user?.id
    setNovaInicial({ lista_id: listaPadraoId, responsaveis: (sel.tipo === 'minhas' || naListaPessoal) && eu ? [eu] : [] })
  }, [tarefaAbertaId, abrirTarefa, listaPadraoId, sel.tipo, user, naListaPessoal])
  const gruposNova = useMemo(() => {
    const ativas = (ls) => ls.filter((l) => !l.arquivada && !l.dono_id).sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || a.nome.localeCompare(b.nome, 'pt-BR'))
    if (listasEscopo.length && !naListaPessoal) return [{ pasta: t.pastasMap.get(listasEscopo[0].pasta_id) || null, listas: ativas(sel.tipo === 'pasta' ? listasEscopo : t.listas.filter((l) => l.pasta_id === listasEscopo[0].pasta_id)) }]
    return [...grupoPessoal, ...t.pastas.filter((p) => !p.arquivada)
      .map((p) => ({ pasta: p, listas: ativas(t.listas.filter((l) => l.pasta_id === p.id)) }))
      .filter((g) => g.listas.length)
      .sort((a, b) => a.pasta.nome.localeCompare(b.pasta.nome, 'pt-BR'))]
  }, [listasEscopo, sel.tipo, t.pastas, t.listas, t.pastasMap, naListaPessoal, grupoPessoal])
  // todas as pastas com as listas ativas: destino do "Mover para lista" (pode ir para outro cliente)
  const gruposTodas = useMemo(() => {
    const ativas = (ls) => ls.filter((l) => !l.arquivada).sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || a.nome.localeCompare(b.nome, 'pt-BR'))
    return [...grupoPessoal, ...t.pastas.filter((p) => !p.arquivada)
      .map((p) => ({ pasta: p, listas: ativas(t.listas.filter((l) => l.pasta_id === p.id)) }))
      .filter((g) => g.listas.length)
      .sort((a, b) => a.pasta.nome.localeCompare(b.pasta.nome, 'pt-BR'))]
  }, [t.pastas, t.listas, grupoPessoal])
  const moverParaLista = useCallback(async (it, listaId) => {
    if (!listaId || listaId === it.lista_id) return
    const r = await t.moverTarefa(it.id, listaId)
    if (r?.error) { showToast(r.error, 'error'); return }
    const pasta = t.pastasMap.get(r.lista.pasta_id)
    const destino = pasta ? `${pasta.nome} / ${r.lista.nome}` : r.lista.nome
    oferecerDesfazer({
      mensagem: tr('tarefas.area.movidaPara', { titulo: it.titulo, destino }),
      desfazer: async () => {
        let falhas = 0
        for (const { id, patch } of r.antes) { const x = await t.atualizarTarefa(id, patch); if (x?.error) falhas++ }
        return falhas ? { error: tr('tarefas.desfazer.falhou', { n: falhas }) } : {}
      },
    })
  }, [t, showToast, oferecerDesfazer, tr])
  // arrastar uma subtarefa na Lista e soltar em outra tarefa: ela passa a ser subtarefa dela
  // (vai para a lista da nova mãe, se for outra) e as subtarefas dela vão junto
  const mudarPai = useCallback(async (sub, paiId) => {
    const pai = t.itens[paiId]
    if (!pai || paiId === sub.parent_id || paiId === sub.id) return
    const r = await t.moverTarefa(sub.id, pai.lista_id, { parentId: paiId })
    if (r?.error === 'status_incompativel') {
      showToast(tr('tarefas.area.subStatusIncompativel', { lista: r.lista.nome, status: r.statusFaltando.map((x) => rotuloStatus(x)).join(', ') }), 'error')
      return
    }
    if (r?.error) { showToast(r.error, 'error'); return }
    if (!r?.n) return
    oferecerDesfazer({
      mensagem: tr('tarefas.area.subMovidaPara', { titulo: sub.titulo, pai: pai.titulo }),
      desfazer: async () => {
        let falhas = 0
        for (const { id, patch } of r.antes) { const x = await t.atualizarTarefa(id, patch); if (x?.error) falhas++ }
        return falhas ? { error: tr('tarefas.desfazer.falhou', { n: falhas }) } : {}
      },
    })
  }, [t, showToast, oferecerDesfazer, tr])
  const agendarPush = t.agendarPush
  // cria a tarefa e, depois, as subtarefas (na mesma lista) e as relações do rascunho
  const criarDoRascunho = useCallback(async ({ subtarefas = [], relacoes = [], ...payload }) => {
    const r = await onCriar(payload)
    if (!r?.data) return r
    const id = r.data.id
    let falhas = 0
    for (const s of subtarefas) {
      const rs = await onCriar({ lista_id: r.data.lista_id, parent_id: id, titulo: s.titulo, responsaveis: payload.responsaveis })
      if (rs?.error) falhas++
    }
    if (relacoes.length) {
      const { error } = await supabase.from('tarefas_relacoes').insert(relacoes.map((x) => ({ ...linhaRelacao(id, x.tipo, x.alvo.id), criado_por: user?.id || null })))
      if (error) falhas += relacoes.length
      else agendarPush?.()
    }
    setNovaInicial(null)
    abrirTarefa(id)
    showToast(falhas ? tr('tarefas.area.tarefaCriadaFalhas', { n: falhas }) : tr('tarefas.area.tarefaCriada'), falhas ? 'error' : undefined)
    return r
  }, [onCriar, abrirTarefa, showToast, user, agendarPush, tr])

  // `intake`: pedido do Intake que originou a aplicação (o pedido vai para a descrição da tarefa
  // raiz e sai da fila como aceito).
  const usarModelo = useCallback((m, listaId = listaPadraoId, intake = null) => setAplicandoTpl({ template: m, listaId, intake }), [listaPadraoId])

  /** Cria as tarefas do plano (pais antes dos filhos) e as dependências como "bloqueia". */
  const aplicarTemplate = useCallback(async ({ listaId, plano, onProgresso }) => {
    const intake = aplicandoTpl?.intake
    const mapa = new Map()
    const base = Date.now()
    for (const [i, l] of plano.entries()) {
      const parent_id = l.paiId ? mapa.get(l.paiId) : null
      if (l.paiId && !parent_id) continue
      const it = l.item
      const descricao = intake && !l.paiId ? [intake.descricao, l.descricao].filter(Boolean).join('\n\n---\n\n') : l.descricao
      const r = await t.criarTarefa({
        lista_id: listaId, parent_id, titulo: l.titulo, descricao, posicao: base + i,
        prioridade: it.prioridade, estimativa_min: it.estimativa_min, tipo_tarefa: it.tipo_tarefa, dificuldade: it.dificuldade,
        departamento: it.departamento, etiquetas: it.etiquetas, responsaveis: l.responsaveis,
        data_inicio: l.data_inicio, data_vencimento: l.data_vencimento,
        checklists: it.checklists.map((c) => ({ ...c, id: novoId(), itens: (c.itens || []).map((x) => ({ ...x, id: novoId(), feito: false })) })),
      })
      if (r.error) {
        showToast(tr('tarefas.area.parouEm', { titulo: l.titulo, erro: r.error, n: mapa.size }), 'error')
        return { error: r.error }
      }
      mapa.set(it.id, r.data.id)
      onProgresso?.(mapa.size)
    }
    const relacoes = plano.flatMap((l) => l.item.depende_de.filter((d) => mapa.has(d) && mapa.has(l.item.id))
      .map((d) => ({ tarefa_id: mapa.get(d), relacionada_id: mapa.get(l.item.id), tipo: 'bloqueia', criado_por: user?.id || null })))
    if (relacoes.length) {
      const { error } = await supabase.from('tarefas_relacoes').insert(relacoes)
      if (error) showToast(tr('tarefas.area.dependenciasFalharam', { erro: error.message }), 'error')
      else t.agendarPush?.()
    }
    const raizes = plano.filter((l) => !l.paiId)
    if (intake) {
      const d = await vt.decidirIntake(intake.id, { status: 'aceito', tarefa_id: mapa.get(raizes[0]?.item.id) || null })
      if (d.error) showToast(tr('tarefas.area.pedidoNaoSaiu', { erro: d.error }), 'error')
    }
    setAplicandoTpl(null)
    const tarefaId = raizes.length === 1 ? mapa.get(raizes[0].item.id) || null : null
    if (onIrParaLista) onIrParaLista(listaId, tarefaId)
    else if (tarefaId) abrirTarefa(tarefaId)
    showToast(tr('tarefas.area.criadasDoTemplate', { count: mapa.size }))
    return {}
  }, [t, vt, aplicandoTpl, user?.id, showToast, onIrParaLista, abrirTarefa, tr])

  // Atalhos: C cria, Esc fecha o painel (fora de campos de texto).
  useEffect(() => {
    const h = (e) => {
      // Ctrl+Enter salva a visualização (fora de campos, para não brigar com comentários)
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && mostrarViews && alterada && podeEditarView && !estaDigitando()) { e.preventDefault(); salvarVisualizacao(); return }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape' && novaInicial && !estaDigitando()) { e.preventDefault(); setNovaInicial(null); return }
      if (e.key === 'Escape' && painelView && !estaDigitando()) { e.preventDefault(); setPainelView(null); return }
      if (e.key === 'Escape' && tarefaAbertaId && !estaDigitando()) { e.preventDefault(); if (painelExpandido) setPainelExpandido(false); else fecharPainel(); return }
      if (e.key === 'Escape' && selecionadas.size && !aplicandoTpl && !estaDigitando()) { e.preventDefault(); setSelecionadas(new Set()) }
      if ((e.key === 'c' || e.key === 'C') && atalhoCriar && !estaDigitando() && !aplicandoTpl && !novaInicial) { e.preventDefault(); novaTarefa() }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [tarefaAbertaId, painelExpandido, fecharPainel, novaTarefa, atalhoCriar, aplicandoTpl, selecionadas.size, mostrarViews, alterada, podeEditarView, salvarVisualizacao, painelView, novaInicial])

  // quem bloqueia cada tarefa carregada (ícone de bloqueada na Lista)
  const bloqueadasPor = useBloqueios(supabase, t.itens)
  // listas que existem no ClickUp: só nelas uma tarefa sem clickup_task_id está "aguardando ClickUp"
  const listasComClickup = useMemo(() => new Set(t.listas.filter((l) => l.clickup_list_id).map((l) => l.id)), [t.listas])
  // "Adicionar tarefa" da Lista: em Minhas tarefas o responsável já é você
  const euId = user?.id
  const responsaveisPadrao = useMemo(() => ((sel.tipo === 'minhas' || naListaPessoal) && euId ? [euId] : []), [sel.tipo, euId, naListaPessoal])
  const ctx = useMemo(() => ({
    statuses, membros: teamMembers || [], membrosMap, itensMap: t.itens, listaPadraoId, agrupar, contagemComentarios, selecionadaId: tarefaAbertaId,
    onAbrir: abrirTarefa, onAtualizar, onMudarStatus, onCriar, etiquetasMap: vt.etiquetasMap, listasComClickup,
    responsaveisPadrao, bloqueadasPor, onMudarPai: mudarPai,
    // clique direito numa tarefa (Lista, Quadro, Calendário) e "Renomear" na linha
    onMenuTarefa: (item, x, y, origem) => setMenuTarefa({ item, x, y, origem }),
    renomeandoId, onFimRenomear: () => setRenomeandoId(null),
    // cada tarefa só oferece os status da própria lista (Minhas/Todas misturam listas)
    statusesDe: (it) => { const l = t.listasMap.get(it.lista_id); return l ? statusDaLista(l) : statuses },
    // colunas Cliente e Sprints da Lista (estilo ClickUp)
    listas: t.listas, pastas: t.pastas, projetos: projects || [], ciclos: vt.ciclos || [],
    // subtarefas: Expandidas abre todas; Separar mostra "↳ pai" ao lado do título
    expandirTudo: modoSubtarefas === 'expandidas',
    // ordenação pelos cabeçalhos da Lista (rascunho da view, como a barra)
    ordenar: config.ordenar, onOrdenar: (ordenar) => editarView({ ordenar }),
    calendario: config.calendario, onCalendario: (calendario) => editarView({ calendario }),
    // largura do Nome arrastada na alça do cabeçalho (rascunho da view)
    larguraNome, onLarguraNome: setLarguraNome,
    // colunas da Lista: ordem e visibilidade (rascunho da view; o "+" do cabeçalho abre o editor)
    colunas: config.colunas, onColunas: (colunas) => editarView(patchColunas(colunas, { ordenar: config.ordenar })),
    // colunas da lista de tarefas do Gantt (rascunho da view, como as da Lista)
    colunasGantt: config.colunasGantt, onColunasGantt: (colunasGantt) => editarView({ colunasGantt }),
    // Separar: nome da tarefa-pai para Quadro, Calendário e Gantt
    nomePai: separar ? (it) => (it.parent_id ? t.itens[it.parent_id]?.titulo || null : null) : undefined,
    rotuloPai: separar ? (it) => (it.parent_id && t.itens[it.parent_id] ? (
      <span className="inline-flex items-center gap-1 ml-1.5 min-w-0 text-[11px] text-ln-t4" title={tr('tarefas.area.subtarefaDe', { titulo: t.itens[it.parent_id].titulo })}>
        <CornerDownRight className="w-3 h-3 shrink-0" /><span className="truncate max-w-[220px]">{t.itens[it.parent_id].titulo}</span>
      </span>
    ) : null) : undefined,
  }), [vt.etiquetasMap, vt.ciclos, statuses, teamMembers, membrosMap, t.itens, t.listas, t.pastas, projects, listaPadraoId, agrupar, contagemComentarios, tarefaAbertaId, abrirTarefa, onAtualizar, onMudarStatus, onCriar, modoSubtarefas, separar, t.listasMap, config.ordenar, config.calendario, config.colunas, config.colunasGantt, larguraNome, editarView, listasComClickup, responsaveisPadrao, renomeandoId, bloqueadasPor, mudarPai, tr])

  // ── Seleção da Lista e ações em massa (BarraSelecao) ─────────────────────
  // a seleção vale para o que está na tela: trocar de pasta, lista, seção ou visão limpa
  useEffect(() => { setSelecionadas(new Set()) }, [sel.tipo, sel.id, mostrarViews, view])
  const selecao = useMemo(() => ({
    ids: selecionadas,
    alternar: (id) => setSelecionadas((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n }),
    definir: (ids, marcar) => setSelecionadas((p) => { const n = new Set(p); for (const id of ids) { if (marcar) n.add(id); else n.delete(id) } return n }),
  }), [selecionadas])
  const itensSel = useMemo(() => [...selecionadas].map((id) => t.itens[id]).filter(Boolean), [selecionadas, t.itens])
  // subtarefa cujo pai também está selecionado vai junto com o pai (duplicar/excluir)
  const raizesSel = useMemo(() => itensSel.filter((it) => !(it.parent_id && selecionadas.has(it.parent_id))), [itensSel, selecionadas])

  /** Roda fn em cada selecionada, uma de cada vez; fn devolve null para "pulada". campo = chave em tarefas.area.campo.
   *  `desfazer(it)` (opcional): o patch que volta a tarefa ao que era antes; com ele o resumo vira o aviso com Desfazer. */
  const emLote = useCallback(async (fn, campo, desfazer = null, depoisDesfazer = null) => {
    const rotulo = tr(`tarefas.area.campo.${campo}`)
    setEmMassa(true)
    let ok = 0, puladas = 0, falhas = 0, ajustadas = 0
    const antes = []
    for (const it of itensSel) {
      const volta = desfazer?.(it) // lido antes de gravar
      const r = await fn(it)
      if (r === null) puladas++
      else if (r?.error) falhas++
      else { ok++; if (r?.ajustou) ajustadas++; if (volta) antes.push({ id: it.id, patch: volta }) }
    }
    setEmMassa(false)
    const extra = [
      ajustadas && tr(campo === 'inicio' ? 'tarefas.area.loteAjustadasVenc' : 'tarefas.area.loteAjustadasIni', { n: ajustadas }),
      puladas && tr('tarefas.area.lotePuladas', { n: puladas }), falhas && tr('tarefas.area.loteFalhas', { n: falhas }),
    ].filter(Boolean).join(', ')
    const resumo = tr('tarefas.area.loteResumo', { rotulo, count: ok })
    const texto = extra ? tr('tarefas.area.loteResumoExtra', { resumo, extra }) : resumo
    if (antes.length) {
      oferecerDesfazer({ mensagem: texto, desfazer: async () => { const r = await regravar(antes); if (depoisDesfazer) await depoisDesfazer(); return r } })
      if (falhas) showToast(texto, 'error')
    } else showToast(texto, falhas ? 'error' : undefined)
  }, [itensSel, showToast, tr, oferecerDesfazer, regravar])
  const atualizarSel = useCallback((patch, campo, desfazer) => emLote((it) => t.atualizarTarefa(it.id, typeof patch === 'function' ? patch(it) : patch), campo, desfazer), [emLote, t])

  const copiaDe = (it, extra) => ({
    lista_id: it.lista_id, parent_id: it.parent_id, titulo: it.titulo, descricao: it.descricao, status: it.status, prioridade: it.prioridade,
    responsaveis: it.responsaveis, data_inicio: it.data_inicio, data_vencimento: it.data_vencimento, estimativa_min: it.estimativa_min,
    tipo_tarefa: it.tipo_tarefa, dificuldade: it.dificuldade, departamento: it.departamento, tags: it.tags, etiquetas: it.etiquetas,
    checklists: it.checklists, ciclo_id: it.ciclo_id, posicao: (Number(it.posicao) || 0) + 0.5, ...extra,
  })
  // duplica as tarefas com as subtarefas; devolve { n, falhas }
  const duplicarTarefas = useCallback(async (tarefas) => {
    let n = 0, falhas = 0
    for (const it of tarefas) {
      const r = await t.criarTarefa(copiaDe(it))
      if (r.error) { falhas++; continue }
      n++
      for (const f of filhosDe.get(it.id) || []) {
        const rf = await t.criarTarefa(copiaDe(f, { parent_id: r.data.id, lista_id: r.data.lista_id }))
        if (rf.error) falhas++; else n++
      }
    }
    return { n, falhas }
  }, [filhosDe, t])
  const duplicarSel = useCallback(async () => {
    setEmMassa(true)
    const { n, falhas } = await duplicarTarefas(raizesSel)
    setEmMassa(false)
    setSelecionadas(new Set())
    showToast(`${tr('tarefas.area.duplicadas', { count: n })}${falhas ? tr('tarefas.area.comErroSufixo', { n: falhas }) : ''}`, falhas ? 'error' : undefined)
  }, [raizesSel, duplicarTarefas, showToast, tr])
  // diálogo de arquivar/excluir (menu ⋯ do painel e barra de seleção)
  const pedirConfirmacao = useCallback((qual, tarefas) => {
    const nSubs = tarefas.reduce((a, it) => a + (filhosDe.get(it.id) || []).length, 0)
    const qtd = tarefas.length === 1 ? (nSubs ? tr('tarefas.area.estaTarefaESub', { count: nSubs }) : tr('tarefas.area.estaTarefa')) : contarTarefas(tarefas.length, nSubs)
    const itens = tarefas.map((it) => it.titulo)
    if (qual === 'excluir') {
      return confirmar({
        perigo: true, titulo: tr('tarefas.area.excluirQtd', { qtd }), acao: tr('comum.excluir'),
        texto: tr('tarefas.area.excluirTexto'),
        rotuloItens: tarefas.length === 1 ? tr('tarefas.area.tarefaASerExcluida') : tr('tarefas.area.tarefasASeremExcluidas'), itens,
      })
    }
    return confirmar({
      titulo: tr('tarefas.area.arquivarQtd', { qtd }), acao: tr('tarefas.area.arquivar'),
      texto: tr('tarefas.area.arquivarTexto'),
      rotuloItens: tarefas.length === 1 ? tr('tarefas.area.tarefaASerArquivada') : tr('tarefas.area.tarefasASeremArquivadas'), itens,
    })
  }, [confirmar, filhosDe, tr])
  /** Excluir/arquivar com Desfazer: as tarefas (e subtarefas) somem da tela na hora e só são
   *  apagadas/arquivadas no banco, e daí no ClickUp, quando o prazo de 10 s acaba. Desfazer só as traz de volta. */
  const removerComDesfazer = useCallback((qual, tarefas) => {
    const blocos = tarefas.map((it) => ({ it, oculto: t.ocultarLocal([it.id]) }))
    const fora = new Set(blocos.flatMap((b) => b.oculto.ids))
    if (tarefaAbertaId && fora.has(tarefaAbertaId)) fecharPainel()
    setSelecionadas((p) => { const n = new Set([...p].filter((id) => !fora.has(id))); return n.size === p.size ? p : n })
    const n = tarefas.length
    const mensagem = n === 1
      ? tr(qual === 'excluir' ? 'tarefas.desfazer.excluida' : 'tarefas.desfazer.arquivada', { titulo: tarefas[0].titulo })
      : tr(qual === 'excluir' ? 'tarefas.area.excluidas' : 'tarefas.area.arquivadas', { count: n })
    oferecerDesfazer({
      mensagem,
      desfazer: () => { for (const b of blocos) t.reexibirLocal(b.oculto); return {} },
      confirmar: async () => {
        let falhas = 0, erro = null
        for (const b of blocos) {
          const r = qual === 'excluir' ? await t.excluirTarefa(b.it.id) : await t.arquivarTarefa(b.it.id)
          if (r.error) { falhas++; erro = erro || r.error; t.reexibirLocal(b.oculto) } else t.soltarOcultas(b.oculto)
        }
        if (!falhas) return {}
        return { error: n === 1 ? erro : `${tr(qual === 'excluir' ? 'tarefas.area.excluidas' : 'tarefas.area.arquivadas', { count: n - falhas })}${tr('tarefas.area.comErroSufixo', { n: falhas })}` }
      },
    })
  }, [t, tarefaAbertaId, fecharPainel, oferecerDesfazer, tr])
  const excluirSel = useCallback(async () => {
    if (!(await pedirConfirmacao('excluir', raizesSel))) return
    removerComDesfazer('excluir', raizesSel)
    setSelecionadas(new Set())
  }, [raizesSel, pedirConfirmacao, removerComDesfazer])
  const arquivarSel = useCallback(async () => {
    if (!(await pedirConfirmacao('arquivar', raizesSel))) return
    removerComDesfazer('arquivar', raizesSel)
    setSelecionadas(new Set())
  }, [raizesSel, pedirConfirmacao, removerComDesfazer])
  // ── Menu de uma tarefa (⋯ do painel e clique direito) ──────────────────
  const copiar = useCallback(async (texto, ok) => {
    try { await navigator.clipboard.writeText(texto); showToast(ok) } catch { showToast(tr('tarefas.area.naoCopiou'), 'error') }
  }, [showToast, tr])
  // título do painel em foco e selecionado (Renomear no Quadro, Calendário e no ⋯ do painel)
  const focarTituloPainel = useCallback((id) => {
    let tentativas = 20
    const passo = () => {
      const el = document.querySelector(`[data-titulo-tarefa="${id}"]`)
      if (el) { el.focus(); el.select() } else if (tentativas-- > 0) requestAnimationFrame(passo)
    }
    requestAnimationFrame(passo)
  }, [])
  const desarquivar = useCallback(async (it) => {
    const r = await t.desarquivarTarefa(it.id)
    if (r.error) showToast(r.error, 'error')
    else showToast(r.n > 1 ? tr('tarefas.arquivadas.desarquivadaComSub', { titulo: it.titulo, count: r.n - 1 }) : tr('tarefas.arquivadas.desarquivada', { titulo: it.titulo }))
  }, [t, showToast, tr])
  const tirarDaTela = useCallback((it) => {
    if (tarefaAbertaId === it.id) fecharPainel()
    setSelecionadas((p) => { if (!p.has(it.id)) return p; const n = new Set(p); n.delete(it.id); return n })
  }, [tarefaAbertaId, fecharPainel])
  const acoesTarefa = (origem) => ({
    copiarLink: (it) => copiar(`${window.location.origin}/tarefas?tarefa=${it.id}`, tr('tarefas.area.linkCopiado')),
    abrirClickup: (it) => window.open(it.clickup_url, '_blank', 'noopener'),
    renomear: (it) => {
      if (origem === 'lista') { setRenomeandoId(it.id); return }
      if (tarefaAbertaId !== it.id) abrirTarefa(it.id)
      focarTituloPainel(it.id)
    },
    duplicar: async (it) => {
      const { n, falhas } = await duplicarTarefas([it])
      showToast(falhas ? tr('tarefas.area.criadasComErro', { n, falhas }) : tr('tarefas.area.tarefaDuplicada'), falhas ? 'error' : undefined)
    },
    gruposListas: gruposTodas,
    moverLista: (it, listaId) => moverParaLista(it, listaId),
    // usuário só VertaTask não tem Templates nem o painel Sincronização
    salvarTemplate: user?.restrito ? null : (it) => salvarComoModelo(it, filhosDe.get(it.id) || []),
    historico: user?.restrito ? null : (it) => navigate(`/tarefas?aba=sincronizacao&sync_tarefa=${it.id}`),
    desarquivar: (it) => desarquivar(it),
    arquivar: async (it) => {
      if (!(await pedirConfirmacao('arquivar', [it]))) return
      tirarDaTela(it)
      removerComDesfazer('arquivar', [it])
    },
    excluir: async (it) => {
      if (!(await pedirConfirmacao('excluir', [it]))) return
      tirarDaTela(it)
      removerComDesfazer('excluir', [it])
    },
  })
  const statusComum = itensSel.length && itensSel.every((i) => i.status === itensSel[0].status) ? itensSel[0].status : null

  // ── Painel ───────────────────────────────────────────────────────────────
  const totalAbertas = itensEscopo.filter((i) => i.status_tipo !== 'closed' && !i.parent_id).length
  // na fila do push (ainda sem clickup_task_id, em lista que existe no ClickUp); o realtime
  // zera quando o vínculo é gravado. Listas sem clickup_list_id (ex.: "🤖 Agentes") ficam fora.
  const aguardandoClickup = itensEscopo.filter((i) => !i.clickup_task_id && !i.arquivada && listasComClickup.has(i.lista_id)).length
  const tarefaAberta = tarefaAbertaId ? t.itens[tarefaAbertaId] : null
  const listaDaAberta = tarefaAberta ? t.listasMap.get(tarefaAberta.lista_id) : null
  const pastaDaAberta = listaDaAberta ? t.pastasMap.get(listaDaAberta.pasta_id) : null
  const paiDaAberta = tarefaAberta?.parent_id ? t.itens[tarefaAberta.parent_id] : null
  // Hierarquia do painel: pais da raiz até o pai direto, e as irmãs (incluindo a própria).
  const ancestraisDaAberta = useMemo(() => {
    const r = []
    const vistos = new Set()
    for (let p = tarefaAberta?.parent_id; p && t.itens[p] && !vistos.has(p); p = t.itens[p].parent_id) { vistos.add(p); r.unshift(t.itens[p]) }
    return r
  }, [tarefaAberta, t.itens])
  const irmasDaAberta = tarefaAberta?.parent_id ? (filhosDe.get(tarefaAberta.parent_id) || [tarefaAberta]).filter((s) => !s.arquivada) : null
  const statusesDaAberta = listaDaAberta ? statusDaLista(listaDaAberta) : statuses
  const painelComFundo = largura < FUNDO_ATE
  const comTopo = !!antesDaView // cabeçalho acima da view: a página rola inteira

  // o que a moldura (cabeçalho, seções) pode usar
  const api = { listaPadraoId, totalAbertas, aguardandoClickup, novaTarefa, recarregar, abrirTarefa, usarModelo, todos, mostrarViews }

  // Enquanto atualiza, devolve o mesmo elemento de antes: o React pula a view inteira nessa passada.
  const conteudoAnterior = useRef(null)
  const conteudoView = atualizando ? conteudoAnterior.current : view === 'calendario' ? (
      <CalendarioView itens={filtrados} ctx={ctx} />
    ) : view === 'gantt' ? (
      <Suspense fallback={<div className="flex items-center justify-center py-20 text-ln-t4 text-[13px] gap-2"><Loader2 className="w-4 h-4 animate-spin" /> {tr('tarefas.area.carregando')}</div>}>
        <GanttView
          itens={itensGantt} ctx={ctx} filhosDe={filhosVisao} mostrarConcluidas={mostrarConcluidas} altura={comTopo ? 560 : '100%'}
          userId={user?.id || null} agendarPush={t.agendarPush} avisar={showToast}
        />
      </Suspense>
    ) : view === 'quadro' ? (
      <div className={comTopo ? 'h-[560px]' : 'h-full'}><QuadroView grupos={grupos} filhosDe={filhosVisao} ctx={ctx} /></div>
    ) : (
      <ListaView key={`${tela.chave}:${modoSubtarefas}`} grupos={grupos} filhosDe={filhosVisao} ctx={{ ...ctx, selecao }} mostrarConcluidas={mostrarConcluidas} />
    )
  useLayoutEffect(() => { conteudoAnterior.current = conteudoView })

  return (
    <div ref={areaRef} className="relative flex-1 min-w-0 h-full min-h-0 flex">
      {dialogoConfirmar}
      {avisoDesfazer(mostrarViews && view === 'lista' && itensSel.length > 0)}
      {menuTarefa && (
        <MenuContextoTarefa
          key={`${menuTarefa.item.id}:${menuTarefa.x}:${menuTarefa.y}`}
          menu={{ ...menuTarefa, item: t.itens[menuTarefa.item.id] || menuTarefa.item }} user={user}
          acoes={acoesTarefa(menuTarefa.origem)} onFechar={() => setMenuTarefa(null)}
        />
      )}
      <div className="relative flex-1 min-w-0 flex flex-col">
        {cabecalho?.(api)}

        {/* Visualizações: abas (padrão + salvas do escopo) e ferramentas */}
        {mostrarViews && (<>
          <AbasViews
            padrao={viewsPadrao} salvas={viewsSalvas} ativaChave={viewAtiva.chave} tipoAtivo={configAtual.tipo} alterada={alterada}
            onAbrir={abrirView} onNova={persistente ? () => abrirPainelView('nova') : null}
          />
          <FerramentasView
            config={configAtual} onEditar={editarView} alterada={alterada} podeEditar={podeEditarView} persistente={persistente}
            onSalvar={salvarVisualizacao} onSalvarNova={() => abrirPainelView('nova')} onReverter={reverterView}
            busca={busca} onBusca={setBusca} membros={teamMembers || []} respBloqueado={respBloqueado}
            nFiltros={contarRegras(configAtual.filtros)} filtrosAlterados={persistente && JSON.stringify(configAtual.filtros) !== JSON.stringify(viewAtiva.config.filtros)}
            painel={painelView} onPainel={abrirPainelView}
            modelos={vt.modelos} onUsarModelo={usarModelo} onGerenciarModelos={() => abrirTemplate(null)} onNovaTarefa={novaTarefa}
            arquivadas={podeVerArquivadas ? verArquivadas : null} onArquivadas={() => setVerArquivadasEm(verArquivadas ? null : chaveSel)}
          />
          {verArquivadas && (
            <div className="h-9 shrink-0 flex items-center gap-2 px-4 border-b border-ln-ink/5 bg-ln-yellow/10 text-xs text-ln-t2">
              <Archive className="w-3.5 h-3.5 text-ln-t3 shrink-0" />
              <span className="truncate">
                {lendoArquivadas ? tr('tarefas.arquivadas.lendo') : tr('tarefas.arquivadas.faixa', { count: topo.length })}
              </span>
              <button type="button" onClick={() => setVerArquivadasEm(null)} className={`ml-auto shrink-0 text-ln-accent hover:underline rounded ${FOCO}`}>{tr('tarefas.arquivadas.voltar')}</button>
            </div>
          )}
          {concluidasEmTodas && (lendoConcluidas || ganttRecente) && (
            <div className="h-9 shrink-0 flex items-center gap-2 px-4 border-b border-ln-ink/5 text-xs text-ln-t3" role="status">
              {lendoConcluidas && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
              <span className="truncate">{lendoConcluidas ? tr('tarefas.area.lendoConcluidas') : tr('tarefas.area.ganttRecentes', { dias: DIAS_CONCLUIDAS_GANTT })}</span>
            </div>
          )}
          {!verArquivadas && sel.tipo !== 'ciclo' && !t.loadingEstrutura && (
            <IndicadoresTarefas
              itens={itensIndicadores} sel={sel} userId={user?.id || null} membros={teamMembers || []}
              respFiltro={respFiltro} idsEscopo={idsEscopo} filtrarLinhas={filtrarParaIndicadores}
            />
          )}
        </>)}

        {/* Conteúdo rolável */}
        {atualizando && mostrarViews && <div className="relative h-0 z-10" aria-hidden="true"><div className="ln-progresso" /></div>}
        <div aria-busy={atualizando} className={`flex-1 min-h-0 bg-ln-bg transition-opacity ${atualizando && mostrarViews ? 'opacity-50 duration-150 delay-150' : 'duration-0'} ${((view === 'quadro' || view === 'gantt') && !comTopo && mostrarViews) || semRolagem ? 'overflow-hidden' : 'overflow-auto'}`}>
          {t.loadingEstrutura || vt.loading ? (
            <div className="flex items-center justify-center py-20 text-ln-t4 text-[13px] gap-2"><Loader2 className="w-4 h-4 animate-spin" /> {tr('tarefas.area.carregando')}</div>
          ) : secao ? secao(api) : (
            <>
              {antesDaView}
              {conteudoView}
            </>
          )}
        </div>

        {mostrarViews && view === 'lista' && (
          <BarraSelecao n={itensSel.length} onLimpar={() => setSelecionadas(new Set())} onDuplicar={duplicarSel} onArquivar={verArquivadas ? null : arquivarSel} onExcluir={excluirSel} ocupado={emMassa}>
            <StatusCampo
              item={{ status: statusComum }} statuses={statuses}
              onChange={(s) => {
                const geradas = [] // próximas criadas por tarefas recorrentes concluídas aqui (o Desfazer apaga)
                emLote(
                  async (it) => {
                    const st = statusDaLista(t.listasMap.get(it.lista_id)).find((x) => x.key === s.key)
                    if (!st) return null
                    const r = await t.mudarStatus(it, st)
                    const g = geradaAoConcluir(it, r)
                    if (g) geradas.push(g)
                    return r
                  },
                  'status',
                  // concluir em massa ganha o Desfazer (as que já estavam concluídas ficam como estão)
                  s.tipo === 'closed' ? (it) => (it.status_tipo !== 'closed' ? voltaConclusao(it) : null) : null,
                  () => apagarGeradas(geradas),
                ).then(() => { if (geradas.length) carregarPorIds(geradas) })
              }}
              render={<BotaoBarra icon={CircleDot}>{tr('tarefas.area.campo.status')}</BotaoBarra>}
            />
            <ResponsaveisEmMassa listas={itensSel.map((i) => i.responsaveis)} membros={teamMembers || []} membrosMap={membrosMap} icon={Users}
              onAplicar={(d) => atualizarSel((it) => ({ responsaveis: aplicarDiferenca(it.responsaveis, d) }), 'responsaveis')} />
            <DataCampo valor={null} onChange={(v) => atualizarSel({ data_inicio: v }, 'inicio', soData)} render={<BotaoBarra icon={CalendarDays}>{tr('tarefas.area.campo.inicio')}</BotaoBarra>} />
            <DataCampo valor={null} onChange={(v) => atualizarSel({ data_vencimento: v }, 'vencimento', soData)} render={<BotaoBarra icon={CalendarClock}>{tr('tarefas.area.campo.vencimento')}</BotaoBarra>} />
            <PrioridadeCampo valor={null} onChange={(v) => atualizarSel({ prioridade: v }, 'prioridade')} render={<BotaoBarra icon={Flag}>{tr('tarefas.area.campo.prioridade')}</BotaoBarra>} />
            <TipoTarefaCampo valor={null} onChange={(v) => atualizarSel({ tipo_tarefa: v }, 'tipo')} render={<BotaoBarra icon={Shapes}>{tr('tarefas.area.campo.tipo')}</BotaoBarra>} />
            <EstimativaCampo valor={null} onChange={(v) => atualizarSel({ estimativa_min: v }, 'estimativa')} render={<BotaoBarra icon={Hourglass}>{tr('tarefas.area.campo.estimativa')}</BotaoBarra>} />
          </BarraSelecao>
        )}
      </div>

      {/* ── Aplicar template: cobre a área inteira, como a tarefa expandida ── */}
      {aplicandoTpl && (
        <div className="absolute inset-0 z-40 flex flex-col bg-ln-panel" role="dialog" aria-label={tr('tarefas.area.aplicarTemplate', { nome: aplicandoTpl.template.nome })}>
          <AplicarTemplateView
            key={aplicandoTpl.template.id}
            template={aplicandoTpl.template} listaInicialId={aplicandoTpl.listaId}
            pastas={t.pastas} listas={t.listas} projetos={projects || []} squads={squads}
            membros={teamMembers || []} membrosMap={membrosMap}
            onAplicar={aplicarTemplate} onCancelar={() => setAplicandoTpl(null)}
          />
        </div>
      )}

      {/* ── Sidebars da visualização: configurações, nova, filtros ── */}
      {painelView && mostrarViews && !aplicandoTpl && (() => {
        const larg = painelView === 'filtros' ? 600 : 340
        const empurra = largura >= larg + 760
        return (
          <>
            {!empurra && <div className="absolute inset-0 z-30 bg-black/30" onClick={() => setPainelView(null)} aria-hidden="true" />}
            <aside
              className={`${empurra ? 'relative shrink-0' : 'absolute inset-y-0 right-0 z-40 shadow-2xl'} border-l border-ln-ink/[0.08] flex flex-col min-h-0 bg-ln-panel`}
              style={{ width: empurra ? larg : `min(${larg}px, 100%)` }}
              aria-label={painelView === 'filtros' ? tr('tarefas.area.filtros') : painelView === 'nova' ? tr('tarefas.area.novaVisualizacao') : tr('tarefas.area.configuracoesVisualizacao')}
            >
              {painelView === 'filtros' ? (
                <PainelFiltros
                  filtros={configAtual.filtros} onChange={(filtros) => editarView({ filtros })}
                  ctx={{ statuses, membros: teamMembers || [], etiquetas: vt.etiquetas, ciclos: vt.ciclos, listas: listasEscopo.length ? listasEscopo : t.listas, pastas: t.pastas, projetos: projects || [], squads: squads || [], escopo: escopoViews?.escopo }}
                  barra={[
                    respFiltro.length && tr('tarefas.area.barraResponsaveis', { nomes: respFiltro.map((id) => nomeResponsavelFiltro(id, teamMembers || [])).join(', ') }),
                    !mostrarConcluidas && tr('tarefas.area.barraSemConcluidas'),
                    busca.trim() && tr('tarefas.area.barraNomeContem', { busca: busca.trim() }),
                  ].filter(Boolean)}
                  total={baseFiltro.length} mostrando={filtrados.length} persistente={persistente}
                  alterados={JSON.stringify(configAtual.filtros) !== JSON.stringify(viewAtiva.config.filtros)} podeEditar={podeEditarView}
                  onSalvar={salvarVisualizacao} onReverter={() => editarView({ filtros: viewAtiva.config.filtros })} onFechar={() => setPainelView(null)}
                />
              ) : painelView === 'nova' ? (
                <PainelNovaView config={configAtual} origem={viewAtiva.rotulo ?? viewAtiva.nome} membros={teamMembers || []} onCriar={criarVisualizacao} onFechar={() => setPainelView(null)} />
              ) : (
                <PainelConfigView
                  key={chaveRascunho} v={viewAtiva} config={configAtual} podeEditar={podeEditarView} souDono={souDonoView} membros={teamMembers || []} respBloqueado={respBloqueado}
                  onEditar={editarViewNaSidebar} onMeta={metaView} onAbrirFiltros={() => setPainelView('filtros')}
                  onDuplicar={() => criarVisualizacao({ nome: tr('tarefas.pagina.copia', { nome: viewAtiva.rotulo ?? viewAtiva.nome }), publica: true })}
                  onExcluir={excluirVisualizacao} onFechar={() => setPainelView(null)}
                />
              )}
            </aside>
          </>
        )
      })()}

      {/* ── Painel lateral: tarefa nova (rascunho) ──────────────── */}
      {!!novaInicial && !tarefaAbertaId && !aplicandoTpl && (
        <>
          {painelComFundo && <div className="absolute inset-0 z-30 bg-black/30" onClick={() => setNovaInicial(null)} aria-hidden="true" />}
          <aside className="absolute inset-y-0 right-0 z-40 shadow-2xl border-l border-ln-ink/[0.08] flex flex-col bg-ln-panel" style={{ width: `min(${larguraPainel}px, 100%)` }} aria-label={tr('tarefas.area.novaTarefa')}>
            <AlcaPainel largura={larguraPainel} onLargura={setLarguraPainel} />
            <div className="h-11 shrink-0 flex items-center justify-between gap-2 px-3 border-b border-ln-ink/5">
              <span className="text-xs font-medium text-ln-t2">{tr('tarefas.area.novaTarefa')}</span>
              <button onClick={() => setNovaInicial(null)} className="ln-iconbtn" aria-label={tr('tarefas.area.descartarNova')} title={tr('tarefas.area.descartarEsc')}><X className="w-4 h-4" /></button>
            </div>
            <div className="flex-1 min-h-0">
              <NovaTarefaPanel
                grupos={gruposNova} listasMap={t.listasMap} inicial={novaInicial}
                membros={teamMembers || []} membrosMap={membrosMap}
                onCriar={criarDoRascunho} onCancelar={() => setNovaInicial(null)}
              />
            </div>
          </aside>
        </>
      )}

      {/* ── Painel lateral: tarefa ──────────────────────────────── */}
      {!!tarefaAbertaId && !aplicandoTpl && (
        <>
          {painelComFundo && !painelExpandido && <div className="absolute inset-0 z-30 bg-black/30" onClick={fecharPainel} aria-hidden="true" />}
          <aside
            className={`${painelExpandido ? 'absolute inset-0 z-40' : 'absolute inset-y-0 right-0 z-40 shadow-2xl border-l border-ln-ink/[0.08]'} flex flex-col bg-ln-panel`}
            style={painelExpandido ? undefined : { width: `min(${larguraPainel}px, 100%)` }}
            aria-label={tr('tarefas.area.detalheTarefa')}
          >
            {!painelExpandido && <AlcaPainel largura={larguraPainel} onLargura={setLarguraPainel} />}
            <div className="h-11 shrink-0 flex items-center justify-between gap-2 px-3 border-b border-ln-ink/5">
              <div className="flex items-center gap-2 text-xs font-medium text-ln-t2 min-w-0">
                {pastaDaAberta && <span className="text-ln-t4 truncate max-w-[140px]">{pastaDaAberta.nome}</span>}
                {pastaDaAberta && <ChevronRight className="w-3 h-3 text-ln-t4 shrink-0" />}
                {listaDaAberta && <span className="text-ln-t4 truncate max-w-[140px]">{listaDaAberta.nome}</span>}
                {paiDaAberta && (<>
                  <ChevronRight className="w-3 h-3 text-ln-t4 shrink-0" />
                  <button type="button" onClick={() => abrirTarefa(paiDaAberta.id)} className={`truncate max-w-[180px] text-ln-t3 hover:text-ln-t1 rounded ${FOCO}`} title={paiDaAberta.titulo}>{paiDaAberta.titulo}</button>
                </>)}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {tarefaAberta && !tarefaAberta.clickup_task_id && listasComClickup.has(tarefaAberta.lista_id) && (
                  <span className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs text-ln-yellow" title={tr('tarefas.area.naFilaClickup')}>
                    <CloudUpload className="w-3 h-3" /> {tr('tarefas.area.aguardandoClickup')}
                  </span>
                )}
                {tarefaAberta && (
                  <MenuTarefa key={tarefaAberta.id} item={tarefaAberta} user={user} acoes={acoesTarefa('painel')} />
                )}
                <button onClick={() => setPainelExpandido((v) => !v)} className="ln-iconbtn" aria-label={painelExpandido ? tr('tarefas.area.voltarPainel') : tr('tarefas.area.expandirTelaCheia')} title={painelExpandido ? tr('tarefas.area.voltarPainelEsc') : tr('tarefas.area.expandirTelaCheia')}>
                  {painelExpandido ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
                <button onClick={fecharPainel} className="ln-iconbtn" aria-label={tr('tarefas.area.fecharPainel')} title={tr('tarefas.area.fecharEsc')}><X className="w-4 h-4" /></button>
              </div>
            </div>
            <div className={`flex-1 min-h-0 overflow-y-auto ${painelExpandido ? '[&>*]:max-w-4xl [&>*]:mx-auto [&>*]:w-full' : ''}`}>
              {tarefaAberta?.arquivada && (
                <div className="flex items-center gap-2 mx-4 mt-3 px-3 py-2 rounded-lg border border-ln-yellow/30 bg-ln-yellow/10 text-xs text-ln-t2">
                  <Archive className="w-3.5 h-3.5 text-ln-t3 shrink-0" />
                  <span className="flex-1 min-w-0"><b className="font-semibold text-ln-t1">{tr('tarefas.arquivadas.selo')}</b> · {tr('tarefas.arquivadas.seloTexto')}</span>
                  <button type="button" onClick={() => desarquivar(tarefaAberta)} className={`shrink-0 inline-flex items-center gap-1 h-7 px-2 rounded-md border border-ln-ink/10 bg-ln-panel text-ln-t1 hover:bg-ln-ink/[0.04] ${FOCO}`}>
                    <ArchiveRestore className="w-3.5 h-3.5" /> {tr('tarefas.arquivadas.desarquivar')}
                  </button>
                </div>
              )}
              {tarefaAberta ? (
                <TarefaPanel
                  key={tarefaAberta.id}
                  item={tarefaAberta}
                  subtarefas={filhosDe.get(tarefaAberta.id) || []}
                  ancestrais={ancestraisDaAberta}
                  irmas={irmasDaAberta}
                  statuses={statusesDaAberta}
                  membros={teamMembers || []}
                  membrosMap={membrosMap}
                  comentarios={t.comentarios[tarefaAberta.id]}
                  user={user}
                  ciclos={vt.ciclos}
                  etiquetas={vt.etiquetas}
                  ciclosMap={vt.ciclosMap}
                  etiquetasMap={vt.etiquetasMap}
                  onCriarEtiqueta={vt.criarEtiqueta}
                  onAtualizar={onAtualizar}
                  onMudarStatus={onMudarStatus}
                  onCriarSub={(pai, tituloSub) => onCriar({ lista_id: pai.lista_id, parent_id: pai.id, titulo: tituloSub })}
                  onAbrir={abrirTarefa}
                  onComentar={async (id, texto, mencionados) => { const r = await t.criarComentario(id, texto, mencionados); if (r.error) showToast(r.error, 'error') }}
                  onExcluirComentario={async (tarefaId, id) => { const r = await t.excluirComentario(tarefaId, id); if (r.error) showToast(r.error, 'error') }}
                  onCarregarComentarios={t.carregarComentarios}
                  onErro={(m) => showToast(m, 'error')}
                  onRelacoesMudaram={() => t.agendarPush?.()}
                  gruposListas={gruposTodas}
                  onMoverLista={moverParaLista}
                  onAviso={showToast}
                  entrega={<EntregaPainel item={tarefaAberta} carregarGrafo={carregarGrafo} gravar={gravarCascata} confirmar={confirmar} avisar={showToast} />}
                />
              ) : naoAchadas.has(tarefaAbertaId) ? (
                <div className="flex flex-col items-center justify-center gap-2 py-20 px-6 text-center">
                  <p className="text-sm font-medium text-ln-t1">{tr('tarefas.area.naoEncontrada')}</p>
                  <p className="text-xs text-ln-t3 max-w-xs">{tr('tarefas.area.naoEncontradaTexto')}</p>
                  <button type="button" onClick={fecharPainel} className={`mt-2 ln-pill ${FOCO}`}>{tr('tarefas.area.fecharPainel')}</button>
                </div>
              ) : (
                <div className="flex items-center justify-center py-20 text-ln-t4"><Loader2 className="w-4 h-4 animate-spin" /></div>
              )}
            </div>
          </aside>
        </>
      )}
    </div>
  )
}
