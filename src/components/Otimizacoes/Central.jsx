// Tela de otimizações: a Central (/otimizacoes, todos os clientes) e a aba Sugestões da página do
// cliente (`projeto`). As sugestões do playbook são separadas por quem precisa agir. Aprovar = o agente espera o time; Fazer = trabalho de uma pessoa (vira tarefa
// no ClickUp); Agente = o que falhou, o que vai rodar e o que ele fez; Histórico = todas as decisões.
// Lista à esquerda e decisão à direita (no celular, a decisão abre por cima). As decisões ficam em
// `projeto_sugestoes`, a fila que o gestor de tráfego do Escritório executa (execucao_status = 'pendente').
import { useState, useMemo, useEffect, useRef, useSyncExternalStore } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Menu, Sparkles, X, ExternalLink, Loader2, RefreshCw, AlertTriangle, Search, CheckCircle2, ArrowLeft, CircleHelp } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { patchTarefa } from '../../hooks/useSugestoesGlobais'
import { useAlturaAteOFim } from '../../hooks/useAlturaAteOFim'
import { rotuloTipo, tituloConta } from '../../lib/playbookSugestoes'
import { abaInicialDe, acoesDoItem, acoesEmMassa, agrupar, agruparPorCliente, metricaPrincipal, separarItens, sugestaoDaDecisao, temDecisaoEmMassa } from '../../lib/otimizacoesTela'
import { aceitarComTarefa, criarTarefaDaSugestao } from '../../lib/aceitarSugestao'
import { useI18n } from '../../i18n'
import { cliente } from '../../routes/paths'
import EmptyState from '../UI/EmptyState'
import Modal from '../UI/Modal'
import Tabs from '../UI/Tabs'
import Toast from '../UI/Toast'
import Tour from '../UI/Tour'
import Ajuda from './Ajuda'
import Lista, { Marca } from './Lista'
import EmMassa from './EmMassa'
import Historico from './Historico'
import { Corpo, BarraDecisao } from './Detalhe'
import { useToast } from '../../hooks/useToast'
import { useTituloAba } from '../../hooks/useTituloAba'
import { CANAL_LABEL, tituloAcao } from './comum'

const ABAS = ['aprovar', 'fazer', 'agente', 'historico']
const TOUR_VISTO = 'otimizacoes.tourVisto'
const PASSOS_DO_DETALHE = ['metrica', 'decisao', 'comentarios'] // no celular, dentro da janela da decisão

// yyyy-mm-dd → dd/mm (pt) ou mm/dd (en)
function fmtDia(iso, lang) {
  const [, m, d] = iso.split('-')
  return lang === 'en' ? `${m}/${d}` : `${d}/${m}`
}

// A partir do `lg` do Tailwind a lista e a decisão ficam lado a lado.
const LARGA = '(min-width: 1024px)'
const assinarLargura = (cb) => { const mq = window.matchMedia(LARGA); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb) }
const useTelaLarga = () => useSyncExternalStore(assinarLargura, () => window.matchMedia(LARGA).matches)

/**
 * `projeto` = dentro da página do cliente: sem busca, squad nem coluna de cliente, agrupada por conta,
 * com a aba em estado local e a altura indo até o fim da tela. `onCriarTarefa(item)` (opcional) troca a
 * criação direta no ClickUp por um fluxo da página; resolve true quando a decisão foi gravada.
 */
export default function Central({ sg, janela, onRecarregar, onMenu, projeto = null, onCriarTarefa = null }) {
  const navigate = useNavigate()
  const { toast, showToast } = useToast()
  const { squads, projects, teamMembers, user } = useApp()
  const { t, lang } = useI18n()
  const larga = useTelaLarga()
  const [params, setParams] = useSearchParams()
  const [busca, setBusca] = useState('')
  const [canal, setCanal] = useState('todos')
  const [squad, setSquad] = useState('todos')
  const [agrupamento, setAgrupamento] = useState('cliente') // aba Fazer: 'cliente' | 'tipo'
  const [verVencidas, setVerVencidas] = useState(false)
  const [sel, setSel] = useState({}) // aba → id do item aberto
  const [aberto, setAberto] = useState(false) // celular: a decisão está por cima da lista
  const [recusandoId, setRecusandoId] = useState(null)
  const [escolhas, setEscolhas] = useState({}) // troca de vídeo de topo: id do item → id do Reel marcado
  const [ocupados, setOcupados] = useState(() => new Set())
  const [marcados, setMarcados] = useState(() => new Set()) // ids marcados para decidir em massa
  const [progresso, setProgresso] = useState(null) // { n, total } enquanto a decisão em massa grava
  const [falhas, setFalhas] = useState([])
  const [arquivando, setArquivando] = useState(false)
  const [doHistorico, setDoHistorico] = useState(null) // id da decisão aberta pela tabela
  const [criada, setCriada] = useState(null) // última tarefa criada: { titulo, url, ... }
  const [abaInicial, setAbaInicial] = useState(null)
  const [abaLocal, setAbaLocal] = useState(null) // página do cliente: a URL é dela
  const [ajuda, setAjuda] = useState(() => !projeto && params.has('ajuda')) // ?ajuda=1 vem do Dashboard de Tráfego
  const [passoTour, setPassoTour] = useState(null) // índice do passo; null = tour fechado
  const raizRef = useRef(null)
  const altura = useAlturaAteOFim(raizRef)

  const projetoPorId = useMemo(() => new Map((projects || []).map((p) => [p.id, p])), [projects])
  const separados = useMemo(
    () => separarItens({ pendentes: sg.pendentes, criticas: sg.criticas, historico: sg.historico, vigentes: sg.vigentes, analisados: sg.projetosComDados }),
    [sg.pendentes, sg.criticas, sg.historico, sg.vigentes, sg.projetosComDados],
  )
  useTituloAba([t('tituloAba.otimizacoes')], { nivel: projeto ? -1 : 1, contador: separados.aprovar.length + separados.fazer.length + separados.erros.length })

  // ── Filtros (valem para todas as abas) ──
  const q = busca.trim().toLowerCase()
  const nomeDe = (projectId, i) => projetoPorId.get(projectId)?.companyName || i?.d?.nomeCliente || i?.s?.conta || t('otimizacoes.cliente')
  const passa = (projectId, canalDoItem, nome) => {
    const p = projetoPorId.get(projectId)
    return (squad === 'todos' || String(p?.squad || '') === String(squad))
      && (canal === 'todos' || canalDoItem === canal)
      && (!q || nome.toLowerCase().includes(q) || (p?.responsibleName || p?.responsible_name || '').toLowerCase().includes(q))
  }
  const filtrar = (lista) => lista.filter((i) => passa(i.projectId, i.canal, nomeDe(i.projectId, i)))
  const v = Object.fromEntries(Object.entries(separados).map(([k, lista]) => [k, filtrar(lista)]))
  const historico = sg.historico.filter((d) => passa(d.project_id, d.canal, d.nomeCliente))
  const filtrando = squad !== 'todos' || canal !== 'todos' || !!q

  // Sem ?aba=, abre na primeira aba que tem algo esperando alguém. Decide uma vez só,
  // para a tela não trocar de aba sozinha quando a última decisão sai da lista.
  if (!abaInicial && !sg.loading) {
    setAbaInicial(abaInicialDe(separados))
  }
  const abaPedida = projeto ? abaLocal : params.get('aba')
  const aba = ABAS.includes(abaPedida) ? abaPedida : abaInicial || 'aprovar'

  const vencidas = aba === 'aprovar' ? v.aprovarVencidas : aba === 'agente' ? v.errosVencidos : []
  const porCliente = (itens) => (projeto
    ? agrupar(itens, (i) => `${i.canal}|${tituloConta(i.s)}`, (i) => [CANAL_LABEL[i.canal] || i.canal, tituloConta(i.s)].filter((x) => x && x !== '-').join(' · '), true)
    : agruparPorCliente(itens, (i) => nomeDe(i.projectId, i)))
  const bloco = (id, itens) => (itens.length ? [{ id, titulo: t(`otimizacoes.grupos.${id}`), itens, porCliente: !!projeto }] : [])
  const grupos = aba === 'historico' ? [] : [
    ...(aba === 'aprovar' ? porCliente(v.aprovar)
      : aba === 'fazer' ? (agrupamento === 'cliente' ? porCliente(v.fazer) : agrupar(v.fazer, (i) => i.s.tipo || '-', (i) => rotuloTipo(i.s.tipo || '-'), !!projeto))
        : [...bloco('erros', v.erros), ...bloco('proxima', v.agente.filter((i) => i.grupo !== 'feito')), ...bloco('feito', v.agente.filter((i) => i.grupo === 'feito'))]),
    ...(verVencidas ? bloco('vencidas', vencidas) : []),
  ]
  const itens = grupos.flatMap((g) => g.itens)
  const ativo = itens.find((i) => i.id === sel[aba]) || itens[0] || null
  // Só conta o que está na lista: marcado escondido por um filtro não é decidido, e volta marcado quando reaparece.
  const selecionados = itens.filter((i) => marcados.has(i.id) && temDecisaoEmMassa(i))
  const emMassa = selecionados.length > 0 || !!progresso
  // "Selecionar todas" não pega os pedidos antigos: a regra já não os sugere.
  const marcaveis = itens.filter((i) => temDecisaoEmMassa(i) && !vencidas.includes(i)).map((i) => i.id)

  // Clientes que batem com a busca mas não têm nada pendente: a busca também serve pra
  // confirmar que um cliente está em dia. Separa quem foi analisado de quem não tem conta vinculada.
  const semPendente = useMemo(() => {
    if (!q || sg.loading) return []
    const com = new Set([...separados.aprovar, ...separados.fazer, ...separados.erros].map((i) => i.projectId))
    return (projects || [])
      .filter((p) => (p.companyName || '').toLowerCase().includes(q) && !com.has(p.id) && (squad === 'todos' || String(p.squad) === String(squad)))
      .slice(0, 6)
      .map((p) => ({ id: p.id, nome: p.companyName, analisado: sg.projetosComDados?.has(p.id) }))
  }, [q, squad, projects, separados, sg.loading, sg.projetosComDados])

  // ── Decisões: cada uma devolve true quando gravou ──
  const ctxTarefa = { squads, teamMembers, user, config: null }
  const avisarErro = (e) => { showToast(e.message, 'error'); return false }
  const mostrarCriada = (titulo, projeto, tarefa) => setCriada({ titulo, cliente: projeto?.companyName, responsavel: tarefa.responsavel, data: tarefa.data, url: tarefa.url, aviso: tarefa.aviso })

  // Aceitar sugestão: o que o agente executa vai para a fila dele; o resto vira tarefa no ClickUp.
  // Se o ClickUp falhar a decisão fica gravada e o item continua em Fazer, para tentar de novo.
  async function aceitar({ s }) {
    const projeto = projetoPorId.get(s.projectId)
    try {
      const { tarefa, erroTarefa } = await aceitarComTarefa({ sug: s, projeto, ctx: ctxTarefa, gravarDecisao: sg.decidir })
      if (tarefa) mostrarCriada(s.titulo, projeto, tarefa)
      else if (!erroTarefa) showToast(t('otimizacoes.toast.naFilaAgente'))
      else showToast(t('otimizacoes.toast.aceitaSemTarefa', { erro: erroTarefa }), 'error')
      return !erroTarefa
    } catch (e) {
      showToast(`${e.message}${e.tarefa ? ` ${t('otimizacoes.toast.tarefaCriadaMesmoAssim', { url: e.tarefa.url })}` : ''}`, 'error')
      return false
    }
  }
  const recusar = ({ s }, motivo) => sg.decidir(s, 'recusada', { motivo }).then(() => { showToast(t('otimizacoes.toast.recusada')); return true }, avisarErro)
  const aprovar = ({ id, d, s }) => sg.aprovarCritica(d, escolhas[id], undefined, s).then(() => { showToast(t('otimizacoes.toast.aprovada')); return true }, avisarErro)
  // Serve também para tirar da fila: vira recusa com motivo, senão a sugestão voltaria na próxima rodada
  const reprovar = ({ d }, motivo) => sg.reprovarCritica(d, motivo).then(() => { showToast(t('otimizacoes.toast.reprovada')); return true }, avisarErro)
  const dispensarGravacao = ({ d }) => sg.dispensarGravacao(d).then(() => { showToast(t('otimizacoes.toast.gravacaoDispensada')); return true }, avisarErro)
  const reabrir = ({ d }) => sg.reabrir(d).then(() => { showToast(t('otimizacoes.toast.reaberta')); return true }, avisarErro)
  async function criarTarefa({ d, s }) {
    const projeto = projetoPorId.get(d.project_id)
    try {
      const tarefa = await criarTarefaDaSugestao({ sug: s, projeto, ...ctxTarefa })
      await sg.atualizarDecisao(d, patchTarefa(d, tarefa))
      mostrarCriada(s.titulo, projeto, tarefa)
      return true
    } catch (e) { return avisarErro(e) }
  }

  // Roda a decisão e, se gravou, abre o próximo item da lista.
  async function agir(item, fn) {
    const k = itens.findIndex((i) => i.id === item.id)
    const proximo = itens[k + 1] || itens[k - 1] || null
    setOcupados((o) => new Set(o).add(item.id))
    const ok = await fn()
    setOcupados((o) => { const n = new Set(o); n.delete(item.id); return n })
    if (!ok) return
    setRecusandoId((id) => (id === item.id ? null : id))
    if (doHistorico) { setDoHistorico(null); return }
    // quem já foi para outro item enquanto gravava continua onde está
    setSel((x) => ((x[aba] ?? item.id) === item.id ? { ...x, [aba]: proximo?.id } : x))
    if (!proximo) setAberto(false)
  }

  const OPS = { aprovar, reprovar, aceitar, recusar, reabrir, dispensarGravacao, novaTarefa: onCriarTarefa || aceitar, criarTarefa: onCriarTarefa || criarTarefa }

  // ── Em massa: a mesma gravação de cada item, sem abrir formulário nem avisar um a um ──
  const GRAVAR = {
    aprovar: ({ d, s }, motivo) => sg.aprovarCritica(d, undefined, motivo, s), // troca de Reel não chega aqui: é uma por vez
    reprovar: ({ d }, motivo) => sg.reprovarCritica(d, motivo),
    recusar: ({ s }, motivo) => sg.decidir(s, 'recusada', { motivo }),
    reabrir: ({ d }) => sg.reabrir(d),
    dispensarGravacao: ({ d }, motivo) => sg.dispensarGravacao(d, motivo),
    aceitar: async ({ s }, motivo) => {
      const gravarDecisao = (sug, status, op) => sg.decidir(sug, status, { ...op, motivo })
      const { erroTarefa } = await aceitarComTarefa({ sug: s, projeto: projetoPorId.get(s.projectId), ctx: ctxTarefa, gravarDecisao })
      if (erroTarefa) throw new Error(t('otimizacoes.toast.aceitaSemTarefa', { erro: erroTarefa }))
    },
    criarTarefa: async ({ d, s }, motivo) => {
      const tarefa = await criarTarefaDaSugestao({ sug: s, projeto: projetoPorId.get(d.project_id), ...ctxTarefa })
      try { await sg.atualizarDecisao(d, { ...patchTarefa(d, tarefa), ...(motivo && { motivo }) }) } catch (e) { e.tarefa = tarefa; throw e }
    },
  }
  GRAVAR.novaTarefa = GRAVAR.aceitar
  function marcar(ids, sim) {
    setMarcados((m) => { const n = new Set(m); for (const id of ids) { if (sim) n.add(id); else n.delete(id) } return n })
  }
  // Uma por vez: a data de cada tarefa nova depende da carga que a anterior acabou de ocupar.
  // O que falhar continua marcado, com o motivo na tela, para tentar de novo.
  async function decidirEmMassa(acao, motivo) {
    const ids = acao.itens.map(({ item }) => item.id)
    const erros = []
    setFalhas([])
    setOcupados((o) => new Set([...o, ...ids]))
    for (const [k, { item, op }] of acao.itens.entries()) {
      setProgresso({ n: k + 1, total: ids.length })
      try { await GRAVAR[op](item, motivo) } catch (e) {
        const extra = e.tarefa ? ` ${t('otimizacoes.toast.tarefaCriadaMesmoAssim', { url: e.tarefa.url })}` : ''
        erros.push({ id: item.id, texto: `${nomeDe(item.projectId, item)}, ${tituloAcao(item.s, t)}`, erro: e.message + extra })
      }
    }
    const falhou = new Set(erros.map((e) => e.id))
    marcar(ids.filter((id) => !falhou.has(id)), false)
    setOcupados((o) => new Set([...o].filter((id) => !ids.includes(id))))
    setFalhas(erros)
    setProgresso(null)
    const feitas = ids.length - erros.length
    if (erros.length) showToast(t('otimizacoes.massa.parcial', { feitas, total: ids.length }), 'error')
    else showToast(t('otimizacoes.massa.feitas', { count: feitas }))
  }

  function acoesDe(item) {
    const a = acoesDoItem(item)
    if (!a) return null
    const botao = (b) => b && { label: t(`otimizacoes.botoes.${b.chave}`), pedeMotivo: b.pedeMotivo, onClick: (motivo) => agir(item, () => OPS[b.op](item, motivo)) }
    return { sim: botao(a.sim), nao: botao(a.nao), dica: t(`otimizacoes.dicas.${a.dica === 'criarTarefa' && onCriarTarefa ? 'revisarTarefa' : a.dica}`) }
  }

  async function arquivarVencidas() {
    setArquivando(true)
    try {
      const n = await sg.arquivar(vencidas.map((i) => i.d.id), t('otimizacoes.vencidas.motivo'))
      setVerVencidas(false)
      showToast(t('otimizacoes.vencidas.arquivadas', { count: n }))
    } catch (e) { avisarErro(e) } finally { setArquivando(false) }
  }
  async function comentar(projectId, chave, texto) {
    try { await sg.comentar(projectId, chave, texto) }
    catch (e) { showToast(e.message, 'error'); throw e }
  }
  const abrirCliente = (id) => navigate(cliente(id))
  function trocarAba(id) {
    setAberto(false); setRecusandoId(null); setVerVencidas(false); setMarcados(new Set()); setFalhas([])
    if (projeto) { setAbaLocal(id); return }
    setParams((p) => { const n = new URLSearchParams(p); n.set('aba', id); n.delete('ajuda'); return n }, { replace: true })
  }

  // ── Teclado: J/K percorrem a lista, X marca, A e R decidem (só o item aberto, então param com algo marcado) ──
  const acoes = ativo ? acoesDe(ativo) : null
  const ocupado = ativo ? ocupados.has(ativo.id) : false
  useEffect(() => {
    if (!larga || !ativo || doHistorico || ajuda || passoTour != null) return undefined
    function tecla(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target.closest?.('input:not([type="checkbox"]), textarea, select, [contenteditable], [role="dialog"]')) return
      const k = e.key.toLowerCase()
      if (k === 'j' || k === 'k') {
        const n = itens[itens.findIndex((i) => i.id === ativo.id) + (k === 'j' ? 1 : -1)]
        if (n) { e.preventDefault(); setRecusandoId(null); setSel((x) => ({ ...x, [aba]: n.id })) }
      } else if (k === 'x' && temDecisaoEmMassa(ativo) && !progresso) { e.preventDefault(); marcar([ativo.id], !marcados.has(ativo.id)) }
      else if (emMassa) return
      else if (!ocupado && recusandoId !== ativo.id && k === 'a' && acoes?.sim) { e.preventDefault(); acoes.sim.onClick() }
      else if (!ocupado && recusandoId !== ativo.id && k === 'r' && acoes?.nao) {
        e.preventDefault()
        if (acoes.nao.pedeMotivo) setRecusandoId(ativo.id)
        else acoes.nao.onClick()
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  // ── Ajuda e tour ──
  const passosTour = [
    'abas',
    itens.length > 0 && 'lista',
    ativo && metricaPrincipal(ativo.s) && 'metrica',
    acoes && 'decisao',
    ativo && 'comentarios',
    vencidas.length > 0 && 'vencidas',
    'ajuda',
  ].filter(Boolean)
  function irAoPasso(n) {
    setPassoTour(n)
    setAberto(!larga && PASSOS_DO_DETALHE.includes(passosTour[n]))
  }
  function fecharAjuda() {
    setAjuda(false)
    if (!projeto && params.has('ajuda')) setParams((p) => { const n = new URLSearchParams(p); n.delete('ajuda'); return n }, { replace: true })
  }
  function comecarTour() {
    localStorage.setItem(TOUR_VISTO, '1')
    fecharAjuda()
    if (!itens.length) trocarAba(abaInicialDe(separados)) // aba vazia ou Histórico: vai para uma com itens
    setRecusandoId(null); setDoHistorico(null); setAberto(false)
    setPassoTour(0)
  }
  // Primeira visita à Central, quando já há itens para mostrar. Na página do cliente, só pelo botão.
  const primeiraVisita = !projeto && !ajuda && passoTour == null && itens.length > 0 && !localStorage.getItem(TOUR_VISTO)
  useEffect(() => { if (primeiraVisita) comecarTour() })

  const barraEmMassa = emMassa && (
    <EmMassa total={selecionados.length} clientes={new Set(selecionados.map((i) => i.projectId)).size} acoes={acoesEmMassa(selecionados)}
      progresso={progresso} falhas={falhas.filter((f) => marcados.has(f.id))} onDecidir={decidirEmMassa} onLimpar={() => { setMarcados(new Set()); setFalhas([]) }} />
  )
  const painel = (item, ac, barra = null) => (
    <>
      <div key={item.id} className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-7 py-5 sm:py-6">
        <div className="[container-type:inline-size]">
          <Corpo item={item} nome={nomeDe(item.projectId, item)} comentarios={sg.comentariosPorChave.get(item.id)} onComentar={comentar} onAbrirCliente={projeto ? null : abrirCliente} escolha={escolhas[item.id]} onEscolher={(id) => setEscolhas((x) => ({ ...x, [item.id]: id }))} />
        </div>
      </div>
      {barra ? <div className="shrink-0 border-t border-rl-border px-4 sm:px-7 py-3.5">{barra}</div> : ac && (
        <div data-tour="decisao" className="shrink-0 border-t border-rl-border px-4 sm:px-7 py-3.5">
          <BarraDecisao key={item.id} acoes={ac} ocupado={ocupados.has(item.id)} recusando={recusandoId === item.id} setRecusando={(sim) => setRecusandoId(sim ? item.id : null)} />
        </div>
      )}
    </>
  )
  const janelaLateral = (item, ac, fechar) => (
    <Modal tipo="lado" maxWidth="2xl" onClose={fechar} aria-label={t('otimizacoes.detalhes')} className="flex flex-col !overflow-hidden">
      <div className="shrink-0 border-b border-rl-border px-2 py-2"><button type="button" onClick={fechar} className="btn-ghost"><ArrowLeft className="w-4 h-4" /> {t('comum.voltar')}</button></div>
      {painel(item, ac)}
    </Modal>
  )

  const linhaHistorico = doHistorico && sg.historico.find((d) => d.id === doHistorico)
  const itemHistorico = linhaHistorico && { id: `${linhaHistorico.project_id}|${linhaHistorico.chave}`, projectId: linhaHistorico.project_id, s: sugestaoDaDecisao(linhaHistorico), d: linhaHistorico, grupo: 'historico' }
  const acoesHistorico = itemHistorico && linhaHistorico.execucao_status !== 'executada' ? acoesDe(itemHistorico) : null

  const contagem = { aprovar: v.aprovar.length, fazer: v.fazer.length, agente: v.erros.length }
  const SELECT = 'input-field !w-auto max-w-full text-13 !py-2 !px-3 !pr-8 flex-1 sm:flex-none'
  const semConta = projeto && !sg.loading && !sg.erro && !sg.clientesComDados
  return (
    <div ref={raizRef} style={projeto && larga ? { height: altura ?? undefined } : undefined} className={`min-w-0 flex flex-col ${projeto ? '' : 'flex-1 lg:h-screen'}`}>
      {!projeto && <div className="lg:hidden sticky top-0 z-40 flex items-center gap-3 px-4 h-14 border-b border-rl-border bg-rl-bg/90 backdrop-blur-xl">
        <button onClick={onMenu} aria-label={t('otimizacoes.abrirMenu')} className="p-2 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface transition-all"><Menu className="w-5 h-5" /></button>
        <span className="font-bold text-rl-text text-sm">{t('otimizacoes.titulo')}</span>
      </div>}

      <div role={projeto ? undefined : 'main'} className={`flex-1 min-h-0 flex flex-col gap-4 ${projeto ? '' : 'px-3 sm:px-6 py-4 sm:py-5'}`}>
        <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="min-w-0">
            {!projeto && <h1 className="hidden lg:flex text-2xl font-bold text-rl-text items-center gap-2"><Sparkles className="w-5 h-5 text-rl-purple" /> {t('otimizacoes.titulo')}</h1>}
            <p className="text-13 text-rl-muted">
              {janela ? t('otimizacoes.janela', { inicio: fmtDia(janela.inicio, lang), fim: fmtDia(janela.fim, lang) }) : t('otimizacoes.semJanela')}
              {!projeto && sg.clientesComDados > 0 && ` · ${t('otimizacoes.analisados', { count: sg.clientesComDados })}`}
            </p>
          </div>
          <div className={`flex flex-wrap items-center gap-2 ${projeto ? 'ml-auto' : 'w-full xl:w-auto xl:ml-auto'}`}>
            {filtrando && <button type="button" onClick={() => { setBusca(''); setCanal('todos'); setSquad('todos') }} className="btn-ghost btn-sm order-last xl:order-first" title={t('otimizacoes.filtros.limparTitle')}><X className="w-3.5 h-3.5" /> {t('otimizacoes.filtros.limpar')}</button>}
            {!projeto && <div className="relative w-full sm:w-52">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-rl-muted pointer-events-none" />
              <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t('otimizacoes.filtros.buscarCliente')} aria-label={t('otimizacoes.filtros.buscarCliente')} className="input-field text-13 !py-2 !pl-8 !pr-3" />
            </div>}
            {!projeto && squads?.length > 0 && (
              <select value={squad} onChange={(e) => setSquad(e.target.value)} className={SELECT} aria-label={t('otimizacoes.filtros.squadTitle')}>
                <option value="todos">{t('otimizacoes.filtros.todosSquads')}</option>
                {squads.map((sq) => <option key={sq.id} value={sq.id}>{sq.emoji ? `${sq.emoji} ` : ''}{sq.name}</option>)}
              </select>
            )}
            <select value={canal} onChange={(e) => setCanal(e.target.value)} className={SELECT} aria-label={t('otimizacoes.filtros.canalTitle')}>
              <option value="todos">{t('otimizacoes.filtros.metaEGoogle')}</option>
              <option value="meta">{t('otimizacoes.filtros.soMeta')}</option>
              <option value="google">{t('otimizacoes.filtros.soGoogle')}</option>
            </select>
            <button type="button" onClick={onRecarregar} className="btn-secondary !px-2.5" title={t('otimizacoes.recarregar')} aria-label={t('otimizacoes.recarregar')}><RefreshCw className={`w-4 h-4 ${sg.loading ? 'animate-spin' : ''}`} /></button>
            <button type="button" data-tour="ajuda" onClick={() => setAjuda(true)} className="btn-secondary"><CircleHelp className="w-4 h-4" /> {t('otimizacoesAjuda.botao')}</button>
          </div>
        </header>

        <nav data-tour="abas" aria-label={t('otimizacoes.titulo')} className="shrink-0 flex gap-5 sm:gap-7 border-b border-rl-border overflow-x-auto [scrollbar-width:none]">
          {ABAS.map((id) => {
            const n = contagem[id]
            return (
              <button key={id} type="button" onClick={() => trocarAba(id)} aria-current={aba === id ? 'page' : undefined}
                className={`flex items-center gap-2 pb-2.5 pt-1 px-0.5 border-b-2 text-sm font-semibold whitespace-nowrap focus-visible:-outline-offset-2 ${aba === id ? 'border-rl-purple text-rl-text' : 'border-transparent text-rl-muted hover:text-rl-text'}`}>
                {t(`otimizacoes.abas.${id}`)}
                {n > 0 && (
                  <span className={`text-2xs font-bold px-2 py-0.5 rounded-full tabular-nums ${id === 'aprovar' ? 'bg-rl-fill text-white' : id === 'agente' ? 'bg-rl-red-fill text-white' : 'bg-rl-surface text-rl-subtle'}`}>
                    {id === 'agente' ? t('otimizacoes.abas.comErro', { count: n }) : n}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        {sg.erro && <div role="alert" className="flex items-start gap-2 p-3 rounded-xl bg-rl-red/10 text-13 text-rl-text"><AlertTriangle className="w-4 h-4 text-rl-red shrink-0 mt-0.5" /> {String(sg.erro)}</div>}
        {!projeto && !sg.loading && !sg.clientesComDados && (
          <div role="alert" className="flex items-start gap-2 p-3 rounded-xl bg-rl-gold/10 text-13 text-rl-text"><AlertTriangle className="w-4 h-4 text-rl-gold shrink-0 mt-0.5" /> {t('otimizacoes.semDados')}</div>
        )}
        {criada && (
          <div role="status" className="flex items-center gap-x-3 gap-y-1 flex-wrap rounded-xl bg-rl-green/10 px-4 py-2.5 text-13 text-rl-text">
            <CheckCircle2 className="w-4 h-4 text-rl-green shrink-0" />
            <span className="font-semibold">{criada.cliente ? t('otimizacoes.criada.tituloPara', { cliente: criada.cliente }) : t('otimizacoes.criada.titulo')}</span>
            <span className="text-rl-subtle">{criada.responsavel}{criada.data ? ` · ${t('otimizacoes.criada.entrega', { data: fmtDia(criada.data, lang) })}` : ''}</span>
            {criada.aviso && <span className="text-rl-gold">{criada.aviso}</span>}
            <a href={criada.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-rl-purple hover:underline">{t('otimizacoes.abrirAtividade')} <ExternalLink className="w-3.5 h-3.5" /></a>
            <button type="button" onClick={() => setCriada(null)} className="ml-auto p-1 text-rl-muted hover:text-rl-text" aria-label={t('comum.fechar')}><X className="w-4 h-4" /></button>
          </div>
        )}

        {aba === 'historico' ? <Historico itens={historico} semCliente={!!projeto} onAbrir={(d) => setDoHistorico(d.id)} />
          : sg.loading && !sg.vigentes ? <div className="flex items-center gap-2 text-sm text-rl-muted py-16 justify-center"><Loader2 className="w-4 h-4 animate-spin" /> {t('otimizacoes.lendo')}</div>
            : semConta && !itens.length ? <EmptyState caixa title={t('sugestoes.semConta')} subtitle={t('sugestoes.semContaDica')} /> : (
              <div className="flex-1 min-h-0 lg:grid lg:grid-cols-[minmax(320px,400px)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] gap-4">
                <div data-tour="lista" className="scroll-mt-16 glass-card overflow-hidden flex flex-col min-h-0">
                  {aba === 'fazer' && v.fazer.length > 0 && (
                    <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-2 border-b border-rl-border text-xs text-rl-muted">
                      {t('otimizacoes.agrupar.label')}
                      <Tabs pequeno valor={agrupamento} onChange={setAgrupamento} label={t('otimizacoes.agrupar.label')} opcoes={[{ id: 'cliente', label: t(projeto ? 'otimizacoes.agrupar.conta' : 'otimizacoes.agrupar.cliente') }, { id: 'tipo', label: t('otimizacoes.agrupar.tipo') }]} />
                    </div>
                  )}
                  {marcaveis.length > 1 && (
                    <Marca ids={marcaveis} marcados={marcados} onMarcar={marcar} disabled={!!progresso} className="shrink-0 items-center gap-2.5 px-4 py-2 border-b border-rl-border text-xs font-semibold text-rl-subtle">
                      {t('otimizacoes.massa.todas', { count: marcaveis.length })}
                    </Marca>
                  )}
                  <div className="flex-1 min-h-0 lg:overflow-y-auto">
                    {itens.length > 0
                      ? <Lista grupos={grupos} ativoId={larga || aberto ? ativo?.id : null} nomeDe={nomeDe} comentariosPorChave={sg.comentariosPorChave} marca={{ marcados, onMarcar: marcar, disabled: !!progresso }} onAbrir={(id) => { setSel((x) => ({ ...x, [aba]: id })); setRecusandoId(null); setAberto(true) }} />
                      : <EmptyState className="px-6" title={t(filtrando ? 'otimizacoes.vazio.comFiltros' : `otimizacoes.vazio.${aba}`)} subtitle={filtrando ? t('otimizacoes.vazio.limpeFiltros') : undefined} />}
                    {!projeto && semPendente.length > 0 && (
                      <div className="px-4 py-3 text-xs text-rl-muted">
                        <p className="font-semibold text-rl-text">{t('otimizacoes.semPendente.titulo')}</p>
                        {semPendente.map((p) => <p key={p.id} className="mt-1"><button type="button" onClick={() => abrirCliente(p.id)} className="font-semibold text-rl-subtle hover:text-rl-purple">{p.nome}</button>: {p.analisado ? t('otimizacoes.semPendente.analisado') : t('otimizacoes.semPendente.semConta')}</p>)}
                      </div>
                    )}
                  </div>
                  {vencidas.length > 0 && (
                    <div data-tour="vencidas" className="shrink-0 border-t border-rl-border bg-rl-surface px-4 py-3 text-xs text-rl-subtle space-y-2">
                      <p>{t('otimizacoes.vencidas.resumo', { count: vencidas.length })}</p>
                      <div className="flex gap-2">
                        <button type="button" onClick={arquivarVencidas} disabled={arquivando} className="btn-secondary btn-sm">{arquivando && <Loader2 className="w-3.5 h-3.5 animate-spin" />} {t('otimizacoes.vencidas.arquivar', { count: vencidas.length })}</button>
                        <button type="button" onClick={() => setVerVencidas((x) => !x)} className="btn-ghost btn-sm">{t(verVencidas ? 'otimizacoes.vencidas.esconder' : 'otimizacoes.vencidas.ver')}</button>
                      </div>
                    </div>
                  )}
                </div>
                {!larga && barraEmMassa && <div className="sticky bottom-0 z-10 -mx-3 sm:-mx-6 px-4 sm:px-6 py-3 bg-rl-card border-t border-rl-border shadow-xl">{barraEmMassa}</div>}
                {larga && (
                  <section aria-label={t('otimizacoes.detalhes')} className="glass-card overflow-hidden flex flex-col min-h-0">
                    {ativo ? painel(ativo, acoes, barraEmMassa) : <EmptyState className="m-auto" icon={<CheckCircle2 className="w-8 h-8 text-rl-green" />} title={t('otimizacoes.vazio.painel')} />}
                  </section>
                )}
              </div>
            )}
      </div>

      {!larga && aberto && ativo && aba !== 'historico' && janelaLateral(ativo, acoes, () => setAberto(false))}
      {itemHistorico && janelaLateral(itemHistorico, acoesHistorico, () => setDoHistorico(null))}
      {ajuda && <Ajuda onClose={fecharAjuda} onTour={comecarTour} teclado={larga} />}
      {passoTour != null && (
        <Tour
          passos={passosTour.map((id) => ({ alvo: id, titulo: t(`otimizacoesAjuda.tour.${id}.titulo`), texto: t(`otimizacoesAjuda.tour.${id}.texto`),
            ...(id === 'abas' && { itens: ABAS.map((a) => ({ nome: t(`otimizacoes.abas.${a}`), texto: t(`otimizacoesAjuda.tour.abas.${a}`) })), fim: t('otimizacoesAjuda.tour.abas.fim') }) }))}
          indice={passoTour} onIr={irAoPasso} onFechar={() => { setPassoTour(null); setAberto(false) }}
          rotulos={{
            ...Object.fromEntries(['rotulo', 'pular', 'anterior', 'proximo', 'concluir'].map((k) => [k, t(`otimizacoesAjuda.tour.${k}`)])),
            passo: (n, total) => t('otimizacoesAjuda.tour.passo', { n, total }),
          }}
        />
      )}
      <Toast toast={toast} topo />
    </div>
  )
}
