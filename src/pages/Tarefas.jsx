// Módulo Tarefas (VertaTask): réplica do ClickUp dentro da Área do Cliente, no visual do
// Linear (tokens ln-*, mesmo frame do módulo Atividades).
//
// Esta página é a moldura: coluna de pastas (uma por cliente) → listas, cabeçalho com
// breadcrumb e ações, e as seções próprias do VertaTask (Intake, Templates, Analytics,
// Horas, Atividades). A área de tarefas em si (views, Lista/Quadro/Calendário/Gantt,
// filtros, seleção em massa, painel da tarefa) é o componente AreaTarefas, o mesmo do módulo
// Tarefas da página do cliente.
import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useSearchParams, useOutletContext } from 'react-router-dom'
import CompartilharLista from '../components/Tarefas/CompartilharLista'
import { Menu, ChevronRight, Plus, Loader2, PanelLeft, PanelLeftClose, PanelLeftOpen, RefreshCw, Lock } from 'lucide-react'
import { useApp } from '../context/AppContext'
import Toast from '../components/UI/Toast'
import { useToast } from '../hooks/useToast'
import { useTarefas } from '../hooks/useTarefas'
import { useVertaTask } from '../hooks/useVertaTask'
import AtividadesModulo from '../components/Atividades/AtividadesModulo'
import AnalyticsView from '../components/Tarefas/AnalyticsView'
import HorasView from '../components/Tarefas/HorasView'
import { TimerAtivo } from '../components/Tarefas/TimerTarefa'
import TarefasSidebar from '../components/Tarefas/TarefasSidebar'
import TemplatesView from '../components/Tarefas/TemplatesView'
import TemplateEditor from '../components/Tarefas/TemplateEditor'
import { clonarItens, itensDoTemplate, resumoDoTemplate } from '../lib/templates'
import { confirmarSemVencimento, useConfirmar } from '../components/Tarefas/Confirmacao'
import { ID_RASCUNHO_TEMPLATE, guardarRascunhoTemplate, lerRascunhoTemplate, limparRascunhoTemplate } from '../lib/rascunhoTemplate'
import IntakeView from '../components/Tarefas/IntakeView'
import { FOCO } from '../components/Tarefas/Campos'
import AreaTarefas, { lerPref, gravarPref, useLarguraDoConteudo } from '../components/Tarefas/AreaTarefas'
import { useAgenda } from '../hooks/useAgenda'
import { useI18n, t as tr } from '../i18n'
import { useFavicon, FAVICON_VERTATASK } from '../hooks/useFavicon'
import { useTituloAba } from '../hooks/useTituloAba'
import { nomeCurto } from '../lib/tituloAba'

const ABAS = ['intake', 'templates', 'analytics', 'horas', 'atividades']

export default function Tarefas() {
  const { user, projects, teamMembers, squads } = useApp()
  const { t: tt } = useI18n() // `t` é o useTarefas, logo abaixo
  const { toast, showToast } = useToast()
  const [confirmar, dialogoConfirmar] = useConfirmar()
  const { openSidebar } = useOutletContext()
  const [params, setParams] = useSearchParams()
  const t = useTarefas(user)
  const vt = useVertaTask(user)
  useFavicon(FAVICON_VERTATASK)

  const conteudoRef = useRef(null)
  const largura = useLarguraDoConteudo(conteudoRef)
  const [arvoreAberta, setArvoreAberta] = useState(false)
  // coluna esquerda do VertaTask recolhida no desktop (botão ao lado do título); Atividades
  // não tem esse cabeçalho, então lá ela aparece sempre (senão não haveria como voltar às seções)
  const [colunaRecolhida, setColunaRecolhida] = useState(() => lerPref('colunaRecolhida', false))

  useEffect(() => gravarPref('colunaRecolhida', colunaRecolhida), [colunaRecolhida])

  // ── Seleção (pasta / lista / minhas) via URL ─────────────────────────────
  // usuário só VertaTask (terceiro): só as tarefas dos clientes dele, sem as outras seções
  const restrito = !!user?.restrito
  // null = tarefas; aba que não existe (mais) cai nas tarefas: links antigos de chat, sprints, ciclos e paginas
  const abaUrl = params.get('aba')
  const aba = !restrito && ABAS.includes(abaUrl) ? abaUrl : null
  // seções que trocam a área de tarefas por outro conteúdo (Atividades tem tela própria)
  const ehSecao = !!aba && aba !== 'atividades'
  const sel = useMemo(() => {
    if (aba) return { tipo: 'nenhum' }
    if (params.get('lista')) return { tipo: 'lista', id: params.get('lista') }
    if (params.get('pasta')) return { tipo: 'pasta', id: params.get('pasta') }
    if (params.get('minhas') === '1') return { tipo: 'minhas' }
    if (params.get('todas') === '1') return { tipo: 'todas' }
    return lerPref('sel', null) || { tipo: 'minhas' }
  }, [params, aba])

  const setSel = useCallback((s) => {
    gravarPref('sel', s)
    const p = new URLSearchParams()
    if (s.tipo === 'lista') p.set('lista', s.id)
    else if (s.tipo === 'pasta') p.set('pasta', s.id)
    else if (s.tipo === 'todas') p.set('todas', '1')
    else p.set('minhas', '1')
    setParams(p)
  }, [setParams])

  // Lista pessoal: a lista nasce no primeiro clique (uma por pessoa, só ela vê)
  const abrirPessoal = useCallback(async () => {
    const r = t.listaPessoal ? { data: t.listaPessoal } : await t.garantirListaPessoal()
    if (r.error) { showToast(tt('horas.pessoal.erroCriar', { erro: r.error }), 'error'); return }
    setSel({ tipo: 'lista', id: r.data.id })
  }, [t, setSel, showToast, tt])

  const irAba = useCallback((a, extra = {}) => {
    if (a === 'tarefas') { setSel(lerPref('sel', null) || { tipo: 'minhas' }); return }
    setParams(new URLSearchParams({ aba: a, ...extra }))
  }, [setSel, setParams])

  // depois de aplicar um template: abre a lista onde as tarefas nasceram (e a tarefa, se é uma só)
  const irParaLista = useCallback((listaId, tarefaId) => {
    gravarPref('sel', { tipo: 'lista', id: listaId })
    const p = new URLSearchParams({ lista: listaId })
    if (tarefaId) p.set('tarefa', tarefaId)
    setParams(p)
  }, [setParams])

  // ── Templates ────────────────────────────────────────────────────────────
  const templateAbertoId = aba === 'templates' ? params.get('template') : null
  // rascunho (?template=novo): só vira linha em tarefas_modelos no Salvar do construtor
  const editandoRascunho = templateAbertoId === ID_RASCUNHO_TEMPLATE
  const rascunhoTpl = useMemo(() => (editandoRascunho ? lerRascunhoTemplate() : null), [editandoRascunho, params]) // eslint-disable-line react-hooks/exhaustive-deps
  const templateAberto = editandoRascunho
    ? (rascunhoTpl ? { id: ID_RASCUNHO_TEMPLATE, ...rascunhoTpl } : null)
    : templateAbertoId ? vt.modelos.find((m) => m.id === templateAbertoId) : null
  const abrirTemplate = useCallback((id) => irAba('templates', id ? { template: id } : {}), [irAba])
  const abrirRascunho = useCallback((t) => { guardarRascunhoTemplate(t); abrirTemplate(ID_RASCUNHO_TEMPLATE) }, [abrirTemplate])

  // nome sugerido no rascunho (a pessoa edita antes de salvar; template não vai para o ClickUp)
  const novoTemplate = useCallback(() => abrirRascunho({ nome: tt('templates.novoTemplate'), itens: [] }), [abrirRascunho, tt])

  const duplicarTemplate = useCallback((m) => {
    abrirRascunho({ nome: tt('templates.copia', { nome: m.nome }), descricao: m.descricao || null, itens: clonarItens(itensDoTemplate(m)) })
  }, [abrirRascunho, tt])

  const excluirTemplate = useCallback(async (m) => {
    const n = resumoDoTemplate(itensDoTemplate(m)).total
    const ok = await confirmar({
      perigo: true, titulo: tt('tarefas.pagina.excluirTemplateTitulo'), acao: tt('comum.excluir'),
      texto: tt('tarefas.pagina.excluirTemplateTexto'),
      rotuloItens: tt('tarefas.pagina.templateASerExcluido'), itens: [`${m.nome}${n ? ` · ${tt('tarefas.modelos.nTarefas', { count: n })}` : ''}`],
    })
    if (!ok) return
    const r = await vt.excluirModelo(m.id)
    if (r.error) { showToast(r.error, 'error'); return }
    showToast(tt('tarefas.pagina.templateExcluido'))
    if (templateAbertoId === m.id) abrirTemplate(null)
  }, [vt, showToast, templateAbertoId, abrirTemplate, confirmar, tt])

  const salvarTemplate = useCallback(async (id, patch) => {
    if (id === ID_RASCUNHO_TEMPLATE) {
      const r = await vt.criarModelo(patch)
      if (r.error) { showToast(r.error, 'error'); return r }
      limparRascunhoTemplate()
      showToast(tt('tarefas.pagina.templateCriado'))
      abrirTemplate(r.data.id)
      return r
    }
    const r = await vt.atualizarModelo(id, patch)
    if (r.error) showToast(r.error, 'error'); else showToast(tt('tarefas.pagina.templateSalvo'))
    return r
  }, [vt, showToast, abrirTemplate, tt])

  useEffect(() => {
    if (t.loadingEstrutura) return
    if (sel.tipo === 'pasta' && !t.pastasMap.has(sel.id)) setSel({ tipo: 'minhas' })
    if (sel.tipo === 'lista' && !t.listasMap.has(sel.id)) setSel({ tipo: 'minhas' })
  }, [t.loadingEstrutura, sel, t.pastasMap, t.listasMap, setSel])

  const membrosMap = useMemo(() => new Map((teamMembers || []).map((m) => [m.id, m])), [teamMembers])
  const todos = useMemo(() => Object.values(t.itens), [t.itens])

  // Abertas por pasta, só do que já está carregado (a lista de clientes mostra o número quando existe).
  const contagemPorPasta = useMemo(() => {
    const porLista = new Map()
    for (const it of todos) if (!it.parent_id && it.status_tipo !== 'closed') porLista.set(it.lista_id, (porLista.get(it.lista_id) || 0) + 1)
    const m = {}
    for (const l of t.listas) if (porLista.has(l.id)) m[l.pasta_id] = (m[l.pasta_id] || 0) + porLista.get(l.id)
    return m
  }, [todos, t.listas])

  const aceitarIntake = useCallback(async (it, { pastaId, responsavelId }) => {
    const lista = t.listas.find((l) => l.pasta_id === pastaId && l.nome === 'Geral') || t.listas.find((l) => l.pasta_id === pastaId)
    if (!lista) { showToast(tt('tarefas.pagina.pastaSemLista'), 'error'); return }
    if (!(await confirmarSemVencimento(confirmar, [{ titulo: it.titulo, data_vencimento: it.payload?.prazo }]))) return
    const r = await t.criarTarefa({
      lista_id: lista.id, titulo: it.titulo, prioridade: it.prioridade,
      descricao: it.descricao ? `${it.descricao}\n\nOrigem: ${it.origem}` : `Origem: ${it.origem}`,
      responsaveis: responsavelId ? [responsavelId] : [],
      data_vencimento: it.payload?.prazo || null, // prazo que o cliente pediu no link
    })
    if (r.error) { showToast(r.error, 'error'); return }
    const d = await vt.decidirIntake(it.id, { status: 'aceito', tarefa_id: r.data.id })
    if (d.error) showToast(d.error, 'error')
    else showToast(tt('tarefas.pagina.tarefaCriadaEm', { lista: lista.nome }))
  }, [t, vt, showToast, tt, confirmar])

  // ── Cabeçalho ────────────────────────────────────────────────────────────
  const pastaSel = sel.tipo === 'pasta' ? t.pastasMap.get(sel.id) : sel.tipo === 'lista' ? t.pastasMap.get(t.listasMap.get(sel.id)?.pasta_id) : null
  const listaSel = sel.tipo === 'lista' ? t.listasMap.get(sel.id) : null
  const listaPessoalAberta = !!listaSel?.dono_id

  // título da aba: tarefa aberta > seção > pasta · lista > Minhas/Todas; Intake com os pendentes na frente
  const tarefaAberta = !aba ? t.itens[params.get('tarefa')] : null
  const ABA_TITULO = { horas: 'horas', intake: 'intake', templates: 'templates', analytics: 'analytics', atividades: 'atividades' }
  // Minhas tarefas e Lista pessoal: pede ao abrir uma leitura nova da agenda do Google de quem está logado, que
  // atualiza as tarefas de reunião da Lista pessoal (migrations 186 e 188). A faixa "Reuniões de hoje" saiu em
  // 22/12/2026 (pedido do Matheus): as reuniões aparecem como tarefas.
  const minhaAgenda = !aba && !restrito && (sel.tipo === 'minhas' || listaPessoalAberta) && !!user?.id
  useAgenda({ pessoas: user?.id ? [user.id] : [], ativo: minhaAgenda })

  useTituloAba(
    tarefaAberta ? [tarefaAberta.titulo]
      : aba ? [tt(`tituloAba.${ABA_TITULO[aba]}`)]
        : listaPessoalAberta ? [tt('tituloAba.pessoal')]
          : pastaSel ? [nomeCurto(pastaSel.nome), listaSel?.nome]
            : [tt(sel.tipo === 'todas' ? 'tituloAba.todas' : 'tituloAba.minhas')],
    { contador: aba === 'intake' ? vt.intakePendentes.length : 0 },
  )

  const cabecalho = (api) => (
    <header className="min-h-[56px] shrink-0 flex items-center justify-between gap-3 px-6 py-2 border-b border-ln-ink/[0.08]">
      <div className="flex items-center gap-2 min-w-0">
        <button onClick={openSidebar} aria-label={tt('tarefas.pagina.abrirMenu')} className="ln-iconbtn lg:hidden"><Menu className="w-4 h-4" /></button>
        <button onClick={() => setArvoreAberta(true)} aria-label={tt('tarefas.pagina.abrirPastas')} className="ln-iconbtn md:hidden"><PanelLeft className="w-4 h-4" /></button>
        <button
          type="button" onClick={() => setColunaRecolhida((v) => !v)} className="ln-iconbtn hidden md:inline-flex"
          aria-label={colunaRecolhida ? tt('tarefas.pagina.mostrarColunaAria') : tt('tarefas.pagina.recolherColunaAria')} title={colunaRecolhida ? tt('tarefas.pagina.mostrarColuna') : tt('tarefas.pagina.recolherColuna')}
        >
          {colunaRecolhida ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
        <h1 className="text-xl font-bold text-ln-t1 truncate">{aba === 'horas' ? tt('horas.dash.titulo') : tt(`tarefas.pagina.titulo.${aba || 'tarefas'}`)}</h1>
        {!aba && (
          <div className="hidden sm:flex items-center gap-1.5 text-13 text-ln-t3 min-w-0">
            {pastaSel && (<>
              <ChevronRight className="w-3 h-3 text-ln-t4 shrink-0" />
              <button type="button" onClick={() => setSel({ tipo: 'pasta', id: pastaSel.id })} className={`truncate max-w-[200px] rounded ${listaSel ? 'hover:text-ln-t1' : 'text-ln-t2'} ${FOCO}`}>{pastaSel.nome}</button>
            </>)}
            {listaPessoalAberta && (<>
              <ChevronRight className="w-3 h-3 text-ln-t4 shrink-0" />
              <span className="inline-flex items-center gap-1 text-ln-t2"><Lock className="w-3 h-3" />{tt('horas.pessoal.titulo')}</span>
              <span className="ln-pill !h-5 !px-1.5 text-2xs" title={tt('horas.pessoal.seloTitulo')}>{tt('horas.pessoal.selo')}</span>
            </>)}
            {listaSel && !listaPessoalAberta && (<>
              <ChevronRight className="w-3 h-3 text-ln-t4 shrink-0" /><span className="truncate max-w-[200px] text-ln-t2">{listaSel.nome}</span>
            </>)}
            {sel.tipo === 'minhas' && (<><ChevronRight className="w-3 h-3 text-ln-t4 shrink-0" /><span className="text-ln-t2">{tt('tarefas.pagina.minhas')}</span></>)}
            {sel.tipo === 'todas' && (<><ChevronRight className="w-3 h-3 text-ln-t4 shrink-0" /><span className="text-ln-t2">{tt('tarefas.pagina.todasAbertas')}</span></>)}
          </div>
        )}
        {/* link público da lista aberta (ou da pasta inteira do cliente) */}
        {!aba && !restrito && !listaPessoalAberta && (listaSel || pastaSel) && (
          <CompartilharLista key={listaSel?.id || pastaSel?.id} listaId={listaSel?.id || null} pastaId={listaSel ? null : pastaSel?.id} nome={listaSel?.nome || pastaSel?.nome} user={user} avisar={showToast} />
        )}
        {!aba && <span className="hidden xl:inline text-xs text-ln-t4 tabular whitespace-nowrap">{tt('tarefas.pagina.nAbertas', { count: api.totalAbertas })}</span>}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <TimerAtivo user={user} onAbrir={api.abrirTarefa} onAviso={showToast} />
        {t.carregando && <Loader2 className="w-3.5 h-3.5 animate-spin text-ln-t4" />}
        <button onClick={api.recarregar} className="ln-iconbtn" aria-label={tt('tarefas.pagina.recarregar')} title={tt('tarefas.pagina.recarregar')}><RefreshCw className="w-3.5 h-3.5" /></button>
        {aba !== 'templates' && !api.mostrarViews && (
          <button onClick={api.novaTarefa} className="ln-primary" title={tt('tarefas.pagina.novaTarefaAtalho')}>
            <Plus className="w-3.5 h-3.5" /> {tt('tarefas.pagina.novaTarefa')}
          </button>
        )}
      </div>
    </header>
  )

  const secao = !ehSecao ? null : (api) => (
    aba === 'intake' ? (
      <IntakeView
        vt={vt} pastas={t.pastas} listas={t.listas} projetos={projects || []} membros={teamMembers || []} onAceitar={aceitarIntake} onToast={showToast} onAbrirTarefa={api.abrirTarefa}
        modelos={vt.modelos}
        onAplicarTemplate={(it, tpl, pastaId) => {
          // pedido com template (criativo, LP): "Aplicar template" na lista Geral do cliente
          const lista = t.listas.find((l) => l.pasta_id === pastaId && l.nome === 'Geral') || t.listas.find((l) => l.pasta_id === pastaId)
          if (!lista) showToast(tt('tarefas.pagina.pastaSemLista'), 'error')
          else api.usarModelo(tpl, lista.id, it)
        }}
      />
    ) : aba === 'analytics' ? (
      <AnalyticsView />
    ) : aba === 'horas' ? (
      <HorasView membros={teamMembers || []} membrosMap={membrosMap} pastasMap={t.pastasMap} listasMap={t.listasMap} projetos={projects || []} onAbrirTarefa={api.abrirTarefa} />
    ) : templateAbertoId ? (
      templateAberto ? (
        <TemplateEditor
          key={editandoRascunho ? `${ID_RASCUNHO_TEMPLATE}:${templateAberto.chave}` : templateAberto.id}
          template={templateAberto} novo={editandoRascunho} membros={teamMembers || []} membrosMap={membrosMap}
          onSalvar={(patch) => salvarTemplate(templateAberto.id, patch)}
          onVoltar={() => { if (editandoRascunho) limparRascunhoTemplate(); abrirTemplate(null) }}
          onAplicar={(tpl) => api.usarModelo(tpl)}
          onDuplicar={duplicarTemplate} onExcluir={excluirTemplate}
        />
      ) : (
        <div className="text-center text-13 text-ln-t4 py-20">{tt('tarefas.pagina.templateNaoEncontrado')} <button type="button" onClick={() => abrirTemplate(null)} className="text-ln-accent hover:underline">{tt('tarefas.pagina.verTodos')}</button></div>
      )
    ) : (
      <TemplatesView modelos={vt.modelos} membrosMap={membrosMap} onNovo={novoTemplate} onAbrir={abrirTemplate} onAplicar={(m) => api.usarModelo(m)} onDuplicar={duplicarTemplate} onExcluir={excluirTemplate} />
    )
  )

  return (
    <>
      {dialogoConfirmar}
      <div ref={conteudoRef} className="ln vt flex-1 min-w-0 flex flex-col h-screen bg-ln-bg">
        <div className="flex-1 min-h-0">
          <div className="relative h-full min-h-0 flex bg-ln-panel overflow-hidden">
            <TarefasSidebar
              pastas={t.pastas} listas={t.listas} projetos={projects} squads={squads || []} sel={sel} onSel={setSel}
              onCriarPasta={(nome) => t.criarPasta({ nome })}
              onAtualizarPasta={t.atualizarPasta}
              onCriarLista={t.criarLista}
              onAtualizarLista={t.atualizarLista}
              onSalvarStatuses={t.salvarStatuses}
              aberta={arvoreAberta} onFechar={() => setArvoreAberta(false)}
              recolhida={colunaRecolhida && aba !== 'atividades'}
              nav={{ restrito, aba: aba || 'tarefas', onAba: irAba, intake: vt.intakePendentes.length, onPessoal: abrirPessoal, pessoalAtiva: listaPessoalAberta }}
              contagem={contagemPorPasta}
            />

            {/* ── Área principal: Atividades tem tela própria; o resto é a área de tarefas ── */}
            {aba === 'atividades' ? <AtividadesModulo onAbrirMenu={openSidebar} /> : (
              <AreaTarefas
                t={t} vt={vt} sel={sel} user={user} projects={projects} teamMembers={teamMembers} squads={squads} showToast={showToast}
                largura={largura}
                cabecalho={cabecalho} secao={secao}
                semRolagem={aba === 'templates'}
                atalhoCriar={aba !== 'templates' && aba !== 'horas'}
                onIrParaLista={irParaLista} onAbrirTemplate={abrirTemplate}
              />
            )}
          </div>
        </div>
      </div>

      <Toast toast={toast} />
    </>
  )
}
