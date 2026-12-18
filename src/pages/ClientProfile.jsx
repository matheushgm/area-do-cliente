import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useDashboardData } from '../hooks/useDashboardData'
import { useProjetoHub } from '../hooks/useProjetoHub'
import { carregarConfigAtividades } from '../lib/atividades'
import { DEFAULT_SECTION } from '../lib/clientSections'
import HubCentro from '../components/ProjetoHub/HubCentro'
import { useSugestoesGlobais } from '../hooks/useSugestoesGlobais'
import { separarItens } from '../lib/otimizacoesTela'
import MenuCliente, { MenuClienteLista, montarMenu, localizarNoMenu } from '../components/ProjetoHub/MenuCliente'
import HubInformacoes from '../components/ProjetoHub/HubInformacoes'
import DadosCliente from '../components/DadosCliente/DadosCliente'
import ModoApresentacao from '../components/ModoApresentacao/ModoApresentacao'
import { createPortal } from 'react-dom'
import { useApp } from '../context/AppContext'
import { supabase, getSignedUrl } from '../lib/supabase'
import { SQUAD_COLORS, PLAN_TYPE_OPTIONS, BILLING_MODE_OPTIONS, rotuloNegocio, rotuloModeloContrato, rotuloTipoPlano, rotuloCobranca } from '../lib/constants'
import { fmtCurrency, initials, calcLTV, activeMonths, ltvStartSource } from '../lib/utils'
import { useToast } from '../hooks/useToast'
import { useI18n } from '../i18n'
import Toast from '../components/UI/Toast'
import Modal from '../components/UI/Modal'
import {
  Camera, X, CheckCircle2, ClipboardList, BarChart3,
  Users, Zap, CalendarDays,
  Globe, Star, FileDown,
  Paperclip, Clapperboard, LayoutTemplate, Activity, FlaskConical, Rocket, Search, ImagePlay, Map, Package,
  Plus, Link2, ChevronDown, ChevronRight, Users2,
  LayoutDashboard, Check, Instagram, HardDrive, Kanban, Menu,
  NotebookPen, MessageSquare, Wrench, Compass, Megaphone, Map as MapIcon, Database, Share2, Mic,
  Presentation, ArrowLeft, StickyNote, PanelLeftClose, PanelLeftOpen, MousePointerClick,
} from 'lucide-react'
import ROIScenariosModule from '../components/ROIScenariosModule'
import PersonaCreator from './PersonaCreator'
import OfertaMatadora from './OfertaMatadora'
import PlanejamentoSecao from '../components/PlanejamentoSecao'
import AnexosModule from '../components/AnexosModule'
import CriativosModule from '../components/CriativosModule'
import LandingPageModule from '../components/LandingPageModule'
import ResultadosModule, { TrafegoModule } from '../components/ResultadosModule'
import MetaLabModule from '../components/MetaLabModule'
import CriarCampanhaModule from '../components/CriarCampanhaModule'
import NPSModule from '../components/NPSModule'
import GoogleAdsModule from '../components/GoogleAdsModule'
import EstrategiaV2Module from '../components/EstrategiaV2Module'
import ProdutoServicoModule from '../components/ProdutoServicoModule'
import BancoMidiaModule from '../components/BancoMidiaModule'
import LinksModule from '../components/LinksModule'
import { urlDoGrupo } from '../components/GrupoChat'
import { ehLooker } from '../components/SoftwaresConectados'
import LogoApp from '../components/UI/LogoApp'
import CRMModule from '../components/CRMModule'
import BancoDeDadosModule from '../components/BancoDeDadosModule'
import CallsSecao from '../components/Calls/CallsSecao'
import ClarityModule from '../components/ClarityModule'
import MeetingMinutesModule from '../components/MeetingMinutesModule'
import FerramentasModule from '../components/FerramentasModule'
import KickoffModule from '../components/Kickoff/KickoffModule'
import DebriefingModule from '../components/Debriefing/DebriefingModule'
import LPCentralModule from '../components/LPCentral/LPCentralModule'
import PendingAdsBanner from '../components/Debriefing/PendingAdsBanner'
import JornadaModule from '../components/Jornada/JornadaModule'
import CompartilhamentoModule from '../components/CompartilhamentoModule'
import { exportProdutoServicoPDF } from '../utils/exportPDF'
import { useTituloAba } from '../hooks/useTituloAba'
import { nomeCurto } from '../lib/tituloAba'

// ─── Momento ──────────────────────────────────────────────────────────────────

const MOMENTO_CONFIG = [
  { value: 'onboarding',     label: 'home.momento.onboarding',      bg: 'bg-rl-gold/10',  border: 'border-rl-gold/40',  text: 'text-rl-gold',  dot: 'bg-rl-gold'  },
  { value: 'aceleracao',     label: 'home.momento.aceleracao',      bg: 'bg-rl-green/10',    border: 'border-rl-green/40',    text: 'text-rl-green',    dot: 'bg-rl-green'    },
  { value: 'voo_de_cruzeiro',label: 'home.momento.voo_de_cruzeiro', bg: 'bg-rl-cyan/10',     border: 'border-rl-cyan/40',     text: 'text-rl-cyan',     dot: 'bg-rl-cyan'     },
  { value: 'churn',          label: 'home.momento.churn',           bg: 'bg-rl-red/10',     border: 'border-rl-red/40',     text: 'text-rl-red',     dot: 'bg-rl-red'     },
]

// ─── Risk levels ──────────────────────────────────────────────────────────────

const RISK_CONFIG = [
  { value: 'em_risco', label: 'home.risco.em_risco', bg: 'bg-rl-red/10',    border: 'border-rl-red/40',    text: 'text-rl-red',    dot: 'bg-rl-red'    },
  { value: 'neutro',   label: 'home.risco.neutro',   bg: 'bg-rl-gold/10',    border: 'border-rl-gold/40',    text: 'text-rl-gold',    dot: 'bg-rl-gold'    },
  { value: 'saudavel', label: 'home.risco.saudavel', bg: 'bg-rl-green/10',   border: 'border-rl-green/40',   text: 'text-rl-green',   dot: 'bg-rl-green'   },
]

// Papel do membro no squad (valor gravado em squads.members[].role) → chave do rótulo.
const PAPEL_SQUAD = { 'Account Manager': 'accountManager', 'Gestor de Tráfego': 'gestorTrafego', 'Designer': 'designer' }

// ─── Onboarding Edit Form ─────────────────────────────────────────────────────
// Pergunta curta no cartão do cliente: sem resposta mostra as opções como
// botões; respondida mostra o valor, e um clique reabre as opções para trocar.
function InlineChoice({ value, options, onChange }) {
  const { t } = useI18n()
  const [editando, setEditando] = useState(false)
  const atual = options.find((o) => o.value === value)
  if (atual && !editando) {
    return (
      <button
        type="button"
        onClick={() => setEditando(true)}
        className="inline-flex items-center gap-1 text-rl-subtle hover:text-rl-text transition-colors"
        title={t('cliente.alterar')}
      >
        {atual.label}
        <ChevronDown className="w-3 h-3 opacity-50" />
      </button>
    )
  }
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => { onChange(o.value); setEditando(false) }}
          className={`px-2 py-0.5 rounded-md border text-2xs font-medium transition-all ${
            o.value === value
              ? 'bg-rl-purple/10 border-rl-purple/40 text-rl-purple'
              : 'border-dashed border-rl-border text-rl-muted hover:border-rl-purple/40 hover:text-rl-text'
          }`}
        >
          {o.label}
        </button>
      ))}
    </span>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────
// A seção aberta vem da rota (`/cliente/:id/:secao`) via `section` +
// `onSectionChange`. Sem essas props o componente volta a guardar a seção em
// estado local — é o que mantém o /dev/hub, que renderiza fora de rota.
export default function ClientProfile({ project: projectProp, section, onSectionChange, onVoltar, onAbrirMenu }) {
  const { updateProject, projects, squads, teamMembers } = useApp()
  const { t, locale } = useI18n()
  const logoInputRef = useRef(null)

  const project = projects.find((p) => p.id === projectProp.id) || projectProp

  const [localSection, setLocalSection] = useState(DEFAULT_SECTION)
  const activeSection = section ?? localSection
  const setActiveSection = useCallback((id) => {
    if (onSectionChange) onSectionChange(id)
    else setLocalSection(id)
  }, [onSectionChange])
  const [apresentando, setApresentando] = useState(false)
  // Ação rápida da coluna esquerda que o HubCentro deve abrir (modal)
  const [acaoRapida, setAcaoRapida] = useState(null)
  // Quando navegamos da Jornada pra uma tool dentro de Ferramentas
  // (ex: Mecanismo Único), guardamos o id da tool aqui. FerramentasModule
  // lê esse valor como initialToolId pra abrir direto na tool certa.
  const [pendingTool, setPendingTool] = useState(null)

  // Handler único usado pela Jornada pra navegar entre seções (e
  // opcionalmente pra dentro de uma tool específica de Ferramentas).
  const navigateTo = useCallback((id, toolId = null) => {
    setActiveSection(id)
    setPendingTool(toolId)
  }, [setActiveSection])

  // Quando o usuário clica direto num item da sidebar, sempre reseta o
  // pendingTool — senão clicar em "Ferramentas" depois de ter aberto via
  // Jornada reabriria a mesma tool indevidamente.
  const handleSidebarClick = useCallback((id) => {
    setActiveSection(id)
    setPendingTool(null)
  }, [setActiveSection])
  // Sidebar default: aberta no desktop, fechada no mobile (drawer só abre por hambúrguer)
  const [sidebarVisible, setSidebarVisible] = useState(false)
  const [logoSignedUrl, setLogoSignedUrl] = useState(null)
  // Aba do hub aberta (quem escolhe é o MenuCliente). A aba Tarefas guarda lista, view e tarefa
  // aberta na URL: com eles, a página reabre nela. Nela e na Sugestões a coluna esquerda rola
  // sozinha e a página não rola (um scroll só por região).
  const [params, setParams] = useSearchParams()
  const [abaHub, setAbaHub] = useState(() => (['tarefa', 'view', 'lista'].some((k) => params.has(k)) ? 'tarefas' : 'resumo'))
  const travarRolagem = activeSection === 'hub' && ['tarefas', 'sugestoes'].includes(abaHub)
  const abrirAba = useCallback((id) => {
    setAbaHub(id)
    if (activeSection !== 'hub') { handleSidebarClick('hub'); return }
    if (id !== 'tarefas' && ['tarefa', 'view', 'lista'].some((k) => params.has(k))) {
      const p = new URLSearchParams(params); p.delete('tarefa'); p.delete('view'); p.delete('lista')
      setParams(p, { replace: true })
    }
  }, [activeSection, handleSidebarClick, params, setParams])
  // Trocar de seção leva ao topo: a página rola na janela e, sem isso, o módulo novo abria
  // no meio, com o menu e o breadcrumb fora da tela
  const secaoAnterior = useRef(activeSection)
  useEffect(() => {
    if (secaoAnterior.current === activeSection) return
    secaoAnterior.current = activeSection
    window.scrollTo({ top: 0 })
  }, [activeSection])
  // Item do menu: 'aba:<id>' é aba do hub, o resto é seção
  const abrirItemMenu = useCallback((chave) => {
    if (chave.startsWith('aba:')) abrirAba(chave.slice(4))
    else handleSidebarClick(chave)
  }, [abrirAba, handleSidebarClick])
  // Coluna esquerda (dados do cliente) recolhível em todas as visões (hub e módulos); lembra a escolha.
  const [infoRecolhida, setInfoRecolhida] = useState(() => {
    try { return localStorage.getItem('rl:cliente-info-recolhida') === '1' } catch { return false }
  })
  const toggleInfoRecolhida = () => setInfoRecolhida((v) => {
    const next = !v
    try { localStorage.setItem('rl:cliente-info-recolhida', next ? '1' : '0') } catch { /* ignore */ }
    return next
  })
  const [squadOpen, setSquadOpen] = useState(false)
  const squadRef = useRef(null)
  const [riskOpen, setRiskOpen] = useState(false)
  const riskRef = useRef(null)
  const [momentoOpen, setMomentoOpen] = useState(false)
  const momentoRef = useRef(null)
  const [churnModalOpen, setChurnModalOpen] = useState(false)
  const [churnDateInput, setChurnDateInput] = useState('')
  const [linkStep,         setLinkStep]         = useState('idle') // 'idle' | 'dropdown' | 'input'
  const [linkPickedType,   setLinkPickedType]   = useState(null)
  const [linkInput,        setLinkInput]        = useState('')
  const [linkLabel,        setLinkLabel]        = useState('')
  const linkRef = useRef(null)
  const [overflowOpen, setOverflowOpen] = useState(false)
  const overflowRef = useRef(null)
  const [squadTooltipPos, setSquadTooltipPos] = useState(null)
  const squadBadgeRef = useRef(null)
  const { toast, showToast } = useToast()

  // ── Hub do projeto (coluna central): timeline, sugestões do playbook e dados do dash
  const hub = useProjetoHub(project.id)
  const dashReal = useDashboardData({ source: 'api', projectId: project.id, dias: 20, status: true })
  // Preview sem login (/dev/hub) injeta o dash pronto
  const dash = (import.meta.env.DEV && window.__DEV_HUB?.dash) || dashReal
  // 20 dias como na Central: a chave da sugestão depende de quantas contas têm dado na janela
  const sugestoesHub = useSugestoesGlobais(dash, { projectId: project.id })
  // O que espera uma pessoa: aprovar, fazer e o que o agente não conseguiu executar
  const { pendentes, criticas, historico, vigentes, projetosComDados } = sugestoesHub
  const nSugestoes = useMemo(() => {
    const s = separarItens({ pendentes, criticas, historico, vigentes, analisados: projetosComDados })
    return s.aprovar.length + s.fazer.length + s.erros.length
  }, [pendentes, criticas, historico, vigentes, projetosComDados])
  const [configAtividades, setConfigAtividades] = useState(null)
  useEffect(() => {
    let ativo = true
    carregarConfigAtividades()
      .then((r) => { if (ativo) setConfigAtividades(r?.config || {}) })
      .catch(() => { if (ativo) setConfigAtividades({}) })
    return () => { ativo = false }
  }, [])

  useEffect(() => {
    if (!project.logoUrl) { setLogoSignedUrl(null); return }
    getSignedUrl('brand-logos', project.logoUrl).then(setLogoSignedUrl)
  }, [project.logoUrl])

  useEffect(() => {
    if (!squadOpen) return
    function handleClickOutside(e) {
      if (squadRef.current && !squadRef.current.contains(e.target)) setSquadOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [squadOpen])

  useEffect(() => {
    if (!riskOpen) return
    function handleClickOutside(e) {
      if (riskRef.current && !riskRef.current.contains(e.target)) setRiskOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [riskOpen])

  useEffect(() => {
    if (!momentoOpen) return
    function handleClickOutside(e) {
      if (momentoRef.current && !momentoRef.current.contains(e.target)) setMomentoOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [momentoOpen])

  useEffect(() => {
    if (linkStep === 'idle') return
    function handleClickOutside(e) {
      if (linkRef.current && !linkRef.current.contains(e.target)) {
        setLinkStep('idle'); setLinkPickedType(null); setLinkInput(''); setLinkLabel('')
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [linkStep])

  useEffect(() => {
    if (!overflowOpen) return
    function handleClickOutside(e) {
      if (overflowRef.current && !overflowRef.current.contains(e.target)) setOverflowOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [overflowOpen])

  async function handleLogoUpload(e) {
    const file = e.target.files[0]
    if (!file) return
    const path = `${project.id}/logo`
    const { error } = await supabase.storage.from('brand-logos').upload(path, file, { upsert: true })
    if (error) { console.error('[Logo] upload:', error.message); return }
    updateProject(project.id, { logoUrl: path })
  }

  function handleSaveOnboarding(data) { updateProject(project.id, data); showToast(t('cliente.toast.dadosSalvos')) }
  function handleSaveROI(calc, result) { updateProject(project.id, { roiCalc: calc, roiResult: result }); showToast(t('cliente.toast.roiSalvo')) }
  function handleSavePersonas(personas) { updateProject(project.id, { personas }); setActiveSection('produtos'); showToast(t('cliente.toast.personasSalvas')) }
  function handleSaveProdutos(produtos) { updateProject(project.id, { produtos }); showToast(t('cliente.toast.produtosSalvos')) }
  function handleSaveOferta(ofertas) { updateProject(project.id, { ofertas }); showToast(t('cliente.toast.ofertaSalva')) }
  function handleSaveCampaign(plan) { updateProject(project.id, { campaignPlan: plan }); showToast(t('cliente.toast.planejamentoSalvo')) }
  function handleSaveEstrategiaV2(data) { updateProject(project.id, { estrategiaV2: data }); showToast(t('cliente.toast.analiseSalva')) }
  function handleVincularGrupo(grupo) {
    updateProject(project.id, { gchatEspaco: grupo?.id || null, gchatEspacoNome: grupo?.nome || null })
    showToast(t(grupo ? 'cliente.toast.grupoVinculado' : 'cliente.toast.grupoDesvinculado'))
  }
  function handleSaveLinks(links) { updateProject(project.id, { links }); showToast(t('cliente.toast.linksSalvos')) }


  function resetLinkState() {
    setLinkStep('idle'); setLinkPickedType(null); setLinkInput(''); setLinkLabel('')
  }

  function handleSaveLink() {
    const raw = linkInput.trim()
    if (!raw) return
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
    if (linkPickedType === 'dashboard') {
      updateProject(project.id, { dashboardUrl: url })
    } else if (linkPickedType === 'outro') {
      updateProject(project.id, { links: { ...lnk, outros: [...(lnk.outros || []), { label: linkLabel || t('cliente.links.link'), url }] } })
    } else {
      updateProject(project.id, { links: { ...lnk, [linkPickedType]: url } })
    }
    resetLinkState()
  }

  const companyInitials = initials(project.companyName)
  const hasROI          = !!project.roiResult
  const hasPersonas     = project.personas?.length > 0
  const hasOferta       = !!(project.ofertaData?.nome || project.ofertaData?.resultadoSonho)
  const hasCampaignPlan = !!(project.campaignPlan?.totalBudget > 0 && project.campaignPlan?.channels?.length > 0)
  const hasProdutos     = (project.produtos || []).length > 0 && !!(project.produtos[0]?.nome || project.produtos[0]?.answers?.q1)
  const hasGoogleAds    = (project.googleAds || []).length > 0
  const lnk             = project.links || {}
  const hasLinks        = !!(lnk.instagram || lnk.website || lnk.googleDrive || (lnk.outros || []).length > 0)
  const hasEstrategiaV2 = !!(project.estrategiaV2?.problemas?.length || project.estrategiaV2?.swot?.forcas)
  const hasBancoMidia   = !!(project.brandKit?.logo || (project.brandKit?.cores || []).length > 0 || (project.brandFotos || []).length > 0 || (project.brandVideos || []).length > 0)
  const hasAnexos       = (project.attachments || []).length > 0
  const hasLandingPages = (project.landingPages || []).length > 0
  const hasResultados   = !!project.resultados?.modelo

  const NAV_ITEMS = [
    { id: 'jornada',      label: t('cliente.modulos.jornada'), icon: MapIcon,        color: 'text-rl-cyan',   filled: true },
    { id: 'dados',        label: t('cliente.modulos.dados'),icon: ClipboardList,  color: 'text-rl-cyan',   filled: true },
    { id: 'kickoff',      label: t('cliente.modulos.kickoff'), icon: Compass,        color: 'text-rl-cyan',   filled: !!project.kickoff?.completedAt },
    { id: 'debriefing',   label: t('cliente.modulos.debriefing'), icon: Megaphone,      color: 'text-rl-purple', filled: !!(project.debriefing?.ads?.length) },
    { id: 'lpcentral',    label: t('cliente.modulos.lpcentral'), icon: LayoutTemplate, color: 'text-rl-green',  filled: !!(project.lpCentral?.lps?.length) },
    { id: 'produtos',     label: t('cliente.modulos.produtos'), icon: Package,        color: 'text-rl-gold',   filled: hasProdutos },
    { id: 'icp',          label: t('cliente.modulos.icp'), icon: Users,          color: 'text-rl-blue',   filled: hasPersonas },
    { id: 'oferta',       label: t('cliente.modulos.oferta'), icon: Zap,            color: 'text-rl-gold',   filled: hasOferta },
    { id: 'roi',          label: t('cliente.modulos.roi'), icon: BarChart3,      color: 'text-rl-purple', filled: hasROI },
    { id: 'campaign',     label: t('cliente.modulos.campaign'), icon: CalendarDays,   color: 'text-rl-green',  filled: hasCampaignPlan },
    { id: 'anexos',       label: t('cliente.modulos.anexos'), icon: Paperclip,      color: 'text-rl-gold',   filled: hasAnexos },
    { id: 'criativos',    label: t('cliente.modulos.criativos'), icon: Clapperboard,   color: 'text-rl-cyan',   filled: false },
    { id: 'landingpage',  label: t('cliente.modulos.landingpage'), icon: LayoutTemplate, color: 'text-rl-green',  filled: hasLandingPages },
    { id: 'trafego',      label: t('cliente.modulos.trafego'), icon: BarChart3,      color: 'text-rl-blue',   filled: false },
    { id: 'resultados',   label: t('cliente.modulos.resultados'), icon: Activity,       color: 'text-rl-purple', filled: hasResultados },
    { id: 'clarity',      label: t('cliente.modulos.clarity'), icon: MousePointerClick, color: 'text-rl-cyan', filled: false },
    { id: 'criarcampanha', label: t('cliente.modulos.criarcampanha'), icon: Rocket, color: 'text-rl-purple', filled: false },
    { id: 'metalab',      label: t('cliente.modulos.metalab'), icon: FlaskConical,   color: 'text-rl-purple', filled: !!project.metaLabBudget },
    { id: 'googleads',    label: t('cliente.modulos.googleads'), icon: Search,         color: 'text-rl-cyan',   filled: hasGoogleAds },
    { id: 'banco-midia',   label: t('cliente.modulos.bancoMidia'), icon: ImagePlay,      color: 'text-rl-blue',   filled: hasBancoMidia },
    { id: 'estrategiav2', label: t('cliente.modulos.estrategiav2'), icon: Map,            color: 'text-rl-blue',   filled: hasEstrategiaV2 },
    { id: 'links',        label: t('cliente.modulos.links'), icon: Link2,          color: 'text-rl-cyan',   filled: hasLinks },
    { id: 'nps',          label: t('cliente.modulos.nps'), icon: Star,           color: 'text-rl-gold',   filled: (project.npsMarcos || []).some((m) => (m.respostas || []).length > 0) },
    { id: 'crm',          label: t('cliente.modulos.crm'), icon: Kanban,         color: 'text-rl-cyan',   filled: !!(project.crmData?.contacts?.length) },
    { id: 'bancodados',   label: t('cliente.modulos.bancodados'), icon: Database,       color: 'text-rl-purple', filled: false },
    { id: 'calls',        label: t('cliente.modulos.calls'), icon: Mic,            color: 'text-rl-cyan',   filled: false },
    { id: 'atas',         label: t('cliente.modulos.atas'), icon: NotebookPen,    color: 'text-rl-purple', filled: false },
    { id: 'ferramentas',  label: t('cliente.modulos.ferramentas'), icon: Wrench,         color: 'text-rl-gold',   filled: false },
    { id: 'compartilhar', label: t('cliente.modulos.compartilhar'), icon: Share2,         color: 'text-rl-cyan',   filled: false },
  ]

  // Menu da página (MenuCliente): abas do hub + módulos em cinco menus suspensos
  const menus = montarMenu(NAV_ITEMS)
  const chaveAtiva = activeSection === 'hub' ? `aba:${abaHub}` : activeSection
  const noMenu = localizarNoMenu(menus, chaveAtiva)
  // título da aba: nome curto + seção (a visão geral é só o nome); as seções de nome longo têm rótulo curto
  const SECAO_CURTA = { trafego: 'tituloAba.trafego', resultados: 'tituloAba.funil' }
  useTituloAba([nomeCurto(project.companyName) || t('cliente.clienteFallback'), chaveAtiva !== 'aba:resumo' && (SECAO_CURTA[chaveAtiva] ? t(SECAO_CURTA[chaveAtiva]) : noMenu?.item.label)])
  const contagensMenu = {
    'aba:sugestoes': nSugestoes,
    'aba:anotacoes': hub.timeline.filter((i) => i.kind === 'anotacao').length,
    'aba:otimizacoes': hub.timeline.filter((i) => i.kind === 'otimizacao').length,
  }

  function renderContent() {
    switch (activeSection) {
      case 'jornada':      return <JornadaModule project={project} onNavigate={navigateTo} />
      case 'dados':        return <DadosCliente project={project} dash={dash} onSave={handleSaveOnboarding} onIrPara={handleSidebarClick} showToast={showToast} />
      case 'kickoff':      return <KickoffModule project={project} />
      case 'debriefing':   return <DebriefingModule project={project} />
      case 'lpcentral':    return <LPCentralModule project={project} />
      case 'roi':          return <ROIScenariosModule project={project} onSave={handleSaveROI} />
      case 'icp':          return <PersonaCreator project={project} onSave={handleSavePersonas} />
      case 'produtos':     return (
        <div className="space-y-4">
          {hasProdutos && (
            <div className="flex justify-end">
              <button
                onClick={() => exportProdutoServicoPDF(project)}
                className="btn-secondary"
              >
                <FileDown className="w-4 h-4" />
                {t('cliente.dados.exportarPdf')}
              </button>
            </div>
          )}
          <ProdutoServicoModule project={project} onSave={handleSaveProdutos} />
        </div>
      )
      case 'oferta':       return <OfertaMatadora project={project} onSave={handleSaveOferta} />
      case 'campaign':     return <PlanejamentoSecao project={project} onSave={handleSaveCampaign} />
      case 'anexos':       return <AnexosModule project={project} />
      case 'criativos':    return <CriativosModule project={project} />
      case 'landingpage':  return <LandingPageModule project={project} />
      case 'trafego':      return <TrafegoModule project={project} />
      case 'resultados':   return <ResultadosModule project={project} onIrParaTrafego={() => navigateTo('trafego')} />
      case 'clarity':      return <ClarityModule project={project} />
      case 'metalab':      return <MetaLabModule project={project} />
      case 'criarcampanha': return <CriarCampanhaModule project={project} />
      case 'googleads':    return <GoogleAdsModule project={project} />
      case 'banco-midia':   return <BancoMidiaModule project={project} />
      case 'estrategiav2': return <EstrategiaV2Module project={project} onSave={handleSaveEstrategiaV2} />
      case 'links':        return <LinksModule project={project} dash={dash} onSave={handleSaveLinks} onVincularGrupo={handleVincularGrupo} />
      case 'nps':          return <NPSModule project={project} />
      case 'crm':          return <CRMModule project={project} />
      case 'bancodados':   return <BancoDeDadosModule project={project} />
      case 'calls':        return <CallsSecao project={project} />
      case 'atas':         return <MeetingMinutesModule project={project} />
      case 'ferramentas':  return <FerramentasModule key={pendingTool || 'main'} project={project} initialToolId={pendingTool} />
      case 'compartilhar': return <CompartilhamentoModule project={project} showToast={showToast} />
      default:             return null
    }
  }

  return (
    <div className="space-y-0">

      {/* ── Mobile top bar (hambúrguer + nome do cliente) ────────────────── */}
      <div className="xl:hidden sticky top-0 z-40 -mx-4 sm:-mx-6 -mt-6 mb-4 flex items-center gap-1 px-4 h-14 border-b border-rl-border bg-rl-bg/90 backdrop-blur-xl">
        {onAbrirMenu && (
          <button onClick={onAbrirMenu} aria-label={t('cliente.topo.abrirNavegacao')} className="lg:hidden p-2 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface transition-all">
            <Menu className="w-5 h-5" />
          </button>
        )}
        {onVoltar && (
          <button onClick={onVoltar} aria-label={t('cliente.topo.voltarLista')} className="p-2 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface transition-all">
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <button
          onClick={() => setSidebarVisible(true)}
          aria-label={t('cliente.topo.abrirModulos')}
          className="p-2 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface transition-all"
        >
          <Menu className="w-5 h-5" />
        </button>
        <span className="font-semibold text-rl-text text-sm truncate flex-1 min-w-0">
          {project.companyName || t('cliente.clienteFallback')}
        </span>
      </div>

      {/* ── Layout em 2 colunas: cliente | atividades / módulo aberto ── */}
      <div className="flex flex-col xl:flex-row gap-4 items-start">

        {/* Coluna esquerda: cartão do cliente, ações rápidas, informações e módulos */}
        <div className={`w-full xl:w-[340px] 2xl:w-[380px] min-[2200px]:w-[420px] shrink-0 space-y-3 ${infoRecolhida ? 'xl:hidden' : ''} ${travarRolagem ? 'xl:sticky xl:top-6 xl:max-h-[calc(100vh-48px)] xl:overflow-y-auto xl:pr-1' : ''}`}>
      {/* ── Profile Header ──────────────────────────────────────────────── */}
        {/* Voltar e Compartilhar dividem a linha com o Modo Apresentação (a página não tem barra superior) */}
        <div className="flex items-stretch gap-2">
          {onVoltar && (
            <button
              onClick={onVoltar}
              aria-label={t('cliente.topo.voltarLista')} title={t('cliente.topo.voltarLista')}
              className="hidden xl:flex shrink-0 items-center justify-center gap-1.5 px-3.5 rounded-xl glass-card border border-rl-border/60 text-sm font-medium text-rl-subtle hover:text-rl-text transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> {t('comum.voltar')}
            </button>
          )}
          <button
            onClick={() => setApresentando(true)}
            className="btn-primary flex-1 min-w-0 whitespace-nowrap"
          >
            <Presentation className="w-4 h-4" /> {t('cliente.topo.modoApresentacao')}
          </button>
          <button
            onClick={() => handleSidebarClick('compartilhar')}
            aria-label={t('cliente.topo.compartilhamento')} title={t('cliente.topo.compartilhamentoDica')}
            className={`shrink-0 flex items-center justify-center gap-1.5 px-3 rounded-xl glass-card border text-sm font-medium transition-colors ${activeSection === 'compartilhar' ? 'border-rl-purple/60 text-rl-purple' : 'border-rl-border/60 text-rl-subtle hover:text-rl-text'}`}
          >
            {/* só ícone na coluna estreita; o texto entra a partir de 2200px (coluna de 420px) */}
            <Share2 className="w-4 h-4" /><span className="hidden min-[2200px]:inline">{t('cliente.topo.compartilhar')}</span>
          </button>
        </div>
        <div className="glass-card border border-rl-border/60">
          <div className="relative h-24 fx-hero rounded-t-2xl">
            <div className="absolute inset-0 opacity-[0.12]"
              style={{ backgroundImage: 'radial-gradient(circle, white 1px, transparent 1px)', backgroundSize: '24px 24px' }}
            />
            <div className="absolute top-3 right-3 flex items-center gap-1.5 bg-white/15 px-2.5 py-1 rounded-full">
              <CheckCircle2 className="w-3 h-3 text-white" />
              <span className="text-2xs font-semibold text-white">{t('cliente.topo.onboardingCompleto')}</span>
            </div>
          </div>

          <div className="relative px-4 pb-5">
            <div className="absolute -top-10 left-4">
              <div className="relative group">
                <div className="w-20 h-20 rounded-2xl border-4 border-rl-card bg-rl-card shadow-sm overflow-hidden flex items-center justify-center">
                  {logoSignedUrl
                    ? <img src={logoSignedUrl} alt={t('cliente.topo.logoAlt')} className="w-full h-full object-cover" />
                    : <span className="text-2xl font-black text-rl-purple">{companyInitials}</span>
                  }
                </div>
                <button
                  onClick={() => logoInputRef.current?.click()}
                  className="absolute inset-0 rounded-2xl bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  title={t('cliente.topo.alterarLogo')}
                >
                  <Camera className="w-6 h-6 text-white" />
                </button>
                <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
              </div>
            </div>

            <div className="pt-11">
              <div className="flex flex-col gap-3">
                <div>
                  <h1 className="text-xl font-black text-rl-text leading-tight">{project.companyName}</h1>
                  <p className="text-sm text-rl-muted mt-0.5">
                    {rotuloNegocio(project.businessType)}
                    {project.responsibleName && ` · ${project.responsibleName}`}
                    {project.responsibleRole && ` · ${project.responsibleRole}`}
                  </p>
                  {(() => {
                    const ltv = calcLTV(project)
                    const months = activeMonths(project)
                    const isChurned = project.momento === 'churn' && project.churnDate
                    const estimado = ltvStartSource(project) === 'created'
                    const linhas = [
                      project.contractDate && [t('cliente.cartao.inicio'), new Date(project.contractDate + 'T00:00:00').toLocaleDateString(locale)],
                      project.contractModel && [t('cliente.cartao.modelo'), String(rotuloModeloContrato(project.contractModel)).replace(/^[^\p{L}\d]+/u, '')],
                      project.contractValue && [t('cliente.cartao.valor'), `${fmtCurrency(project.contractValue)}${project.contractModel === 'assessoria' ? t('hub.info.porMes') : ''}`],
                      [t('cliente.cartao.tipo'), (
                        <InlineChoice key="tipo" value={project.planType} options={PLAN_TYPE_OPTIONS.map((o) => ({ ...o, label: rotuloTipoPlano(o.value) }))}
                          onChange={(v) => updateProject(project.id, { planType: v })} />
                      )],
                      [t('cliente.cartao.pagamento'), (
                        <InlineChoice key="pagamento" value={project.billingMode} options={BILLING_MODE_OPTIONS.map((o) => ({ ...o, label: rotuloCobranca(o.value) }))}
                          onChange={(v) => updateProject(project.id, { billingMode: v })} />
                      )],
                      ltv > 0 && months > 0 && [t('cliente.cartao.ltv'), (
                        <span key="ltv">
                          <span className="font-semibold text-rl-text tabular-nums">{fmtCurrency(ltv)}</span>
                          <span className="text-rl-muted"> · {months >= 1 ? t('cliente.cartao.meses', { count: months < 2 ? 1 : 2, n: months.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) }) : t('comum.dias', { count: Math.max(1, Math.round(months * 30)) })}</span>
                          {isChurned && <span className="text-rl-muted"> · {t('cliente.cartao.encerrado')}</span>}
                          {estimado && <span className="text-rl-muted" title={t('cliente.cartao.estimadoDica')}> · {t('cliente.cartao.estimado')}</span>}
                        </span>
                      )],
                    ].filter(Boolean)
                    return (
                      <dl className="mt-4 space-y-1.5 text-xs">
                        {linhas.map(([k, v]) => (
                          <div key={k} className="flex items-baseline gap-3">
                            <dt className="w-[4.5rem] shrink-0 text-rl-muted">{k}</dt>
                            <dd className="text-rl-subtle">{v}</dd>
                          </div>
                        ))}
                      </dl>
                    )
                  })()}
                  {/* ── Squad Assignment ──────────────────────────────────── */}
                  {(() => {
                    const currentSquadIdx = squads.findIndex((s) => s.id === project.squad)
                    const currentSquad    = currentSquadIdx >= 0 ? squads[currentSquadIdx] : null

                    const resolveMembers = (sq) =>
                      (sq.members || []).map((m) => {
                        const profile = teamMembers.find((t) => t.id === m.profile_id)
                        return { name: profile?.name || m.profile_id, role: PAPEL_SQUAD[m.role] ? t(`home.squad.papel.${PAPEL_SQUAD[m.role]}`) : m.role }
                      })

                    return (
                      <div className="mt-4 mr-2 relative inline-block" ref={squadRef}>
                        {currentSquad ? (
                          <div className="flex items-center gap-3">
                            {/* Squad badge — click to change, hover to preview members */}
                            <button
                              ref={squadBadgeRef}
                              onClick={() => setSquadOpen((v) => !v)}
                              onMouseEnter={() => {
                                if (!squadBadgeRef.current) return
                                const rect = squadBadgeRef.current.getBoundingClientRect()
                                setSquadTooltipPos({ x: rect.left, y: rect.top })
                              }}
                              onMouseLeave={() => setSquadTooltipPos(null)}
                              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-medium text-xs transition-all shrink-0 bg-rl-surface border-rl-border text-rl-text hover:border-rl-muted/60`}
                            >
                              <span className="text-sm leading-none">{currentSquad.emoji}</span> {currentSquad.name}
                              <ChevronDown className="w-3 h-3 opacity-60" />
                            </button>
                            {squadTooltipPos && resolveMembers(currentSquad).length > 0 && createPortal(
                              <div
                                style={{ position: 'fixed', left: squadTooltipPos.x, top: squadTooltipPos.y - 8, transform: 'translateY(-100%)' }}
                                className="z-[9999] pointer-events-none"
                              >
                                <div className="glass-card border border-rl-border shadow-xl py-2 px-3 rounded-xl min-w-[180px]">
                                  <p className="text-2xs font-semibold text-rl-muted uppercase tracking-wider mb-1.5">{currentSquad.name}</p>
                                  {resolveMembers(currentSquad).map((m, i) => (
                                    <div key={i} className="flex items-center justify-between gap-4 py-0.5">
                                      <span className="text-xs text-rl-text whitespace-nowrap">{m.name}</span>
                                      <span className="text-2xs text-rl-muted whitespace-nowrap">{m.role}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>,
                              document.body
                            )}
                          </div>
                        ) : (
                          <button
                            onClick={() => setSquadOpen((v) => !v)}
                            className="flex items-center gap-1.5 text-xs text-rl-muted border border-dashed border-rl-border px-3 py-1.5 rounded-full hover:border-rl-purple/40 hover:text-rl-purple transition-all"
                          >
                            <Users2 className="w-3.5 h-3.5" />
                            {t('cliente.squad.designar')}
                          </button>
                        )}

                        {/* Dropdown */}
                        {squadOpen && (
                          <div className="absolute left-0 top-full mt-1.5 z-50 min-w-[220px] glass-card border border-rl-border shadow-2xl p-1.5 space-y-0.5">
                            {squads.length === 0 && (
                              <p className="px-3 py-2 text-xs text-rl-muted">{t('cliente.squad.nenhum')}</p>
                            )}
                            {squads.map((sq, idx) => {
                              const colors = SQUAD_COLORS[idx % SQUAD_COLORS.length]
                              const members = resolveMembers(sq)
                              return (
                                <button
                                  key={sq.id}
                                  onClick={() => { updateProject(project.id, { squad: sq.id }); setSquadOpen(false) }}
                                  className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-all text-left ${
                                    project.squad === sq.id
                                      ? `${colors.bg} ${colors.text} border ${colors.border}`
                                      : 'hover:bg-rl-surface text-rl-text'
                                  }`}
                                >
                                  <span className="text-base">{sq.emoji || '👥'}</span>
                                  <div>
                                    <p className="font-bold leading-tight">{sq.name}</p>
                                    {members.length > 0 && (
                                      <p className="text-2xs opacity-60 leading-tight">{members.map((m) => m.name).join(' · ')}</p>
                                    )}
                                  </div>
                                  {project.squad === sq.id && <CheckCircle2 className="w-3.5 h-3.5 ml-auto shrink-0" />}
                                </button>
                              )
                            })}
                            {project.squad && (
                              <button
                                onClick={() => { updateProject(project.id, { squad: null }); setSquadOpen(false) }}
                                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-rl-muted hover:bg-rl-surface transition-all"
                              >
                                <X className="w-3.5 h-3.5" />
                                {t('cliente.squad.remover')}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })()}

                  {/* ── Risk Level ───────────────────────────────────────────── */}
                  {(() => {
                    const current = RISK_CONFIG.find((r) => r.value === project.riskLevel) || null
                    return (
                      <div className="mt-2 mr-2 relative inline-block" ref={riskRef}>
                        <button
                          onClick={() => setRiskOpen((v) => !v)}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                            current
                              ? 'bg-rl-surface border-rl-border text-rl-text hover:border-rl-muted/60'
                              : 'bg-rl-surface border-dashed border-rl-border text-rl-muted hover:border-rl-purple/40 hover:text-rl-purple'
                          }`}
                        >
                          {current ? (
                            <><span className={`w-2 h-2 rounded-full shrink-0 ${current.dot}`} />{t(current.label)}</>
                          ) : (
                            <>{t('cliente.risco.definir')}</>
                          )}
                          <ChevronDown className="w-3 h-3 opacity-60" />
                        </button>

                        {riskOpen && (
                          <div className="absolute left-0 top-full mt-1.5 z-50 min-w-[180px] glass-card border border-rl-border shadow-2xl p-1.5 space-y-0.5">
                            {RISK_CONFIG.map((r) => (
                              <button
                                key={r.value}
                                onClick={() => { updateProject(project.id, { riskLevel: r.value }); setRiskOpen(false) }}
                                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all text-left ${
                                  project.riskLevel === r.value
                                    ? `${r.bg} ${r.text} border ${r.border}`
                                    : 'hover:bg-rl-surface text-rl-text'
                                }`}
                              >
                                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${r.dot}`} />
                                {t(r.label)}
                                {project.riskLevel === r.value && <CheckCircle2 className="w-3.5 h-3.5 ml-auto shrink-0" />}
                              </button>
                            ))}
                            {project.riskLevel && (
                              <button
                                onClick={() => { updateProject(project.id, { riskLevel: null }); setRiskOpen(false) }}
                                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-rl-muted hover:bg-rl-surface transition-all"
                              >
                                <X className="w-3.5 h-3.5" />
                                {t('cliente.risco.remover')}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })()}

                  {/* ── Momento ──────────────────────────────────────────────── */}
                  {(() => {
                    const current = MOMENTO_CONFIG.find((m) => m.value === project.momento) || null
                    return (
                      <div className="mt-2 mr-2 relative inline-block" ref={momentoRef}>
                        <button
                          onClick={() => setMomentoOpen((v) => !v)}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                            current
                              ? 'bg-rl-surface border-rl-border text-rl-text hover:border-rl-muted/60'
                              : 'bg-rl-surface border-dashed border-rl-border text-rl-muted hover:border-rl-purple/40 hover:text-rl-purple'
                          }`}
                        >
                          {current ? (
                            <>
                              <span className={`w-2 h-2 rounded-full shrink-0 ${current.dot}`} />
                              {t(current.label)}
                              {current.value === 'churn' && project.churnDate && (
                                <span className="opacity-70 font-normal">
                                  · {new Date(project.churnDate + 'T00:00:00').toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' })}
                                </span>
                              )}
                            </>
                          ) : (
                            <>{t('cliente.momento.definir')}</>
                          )}
                          <ChevronDown className="w-3 h-3 opacity-60" />
                        </button>

                        {momentoOpen && (
                          <div className="absolute left-0 top-full mt-1.5 z-50 min-w-[200px] glass-card border border-rl-border shadow-2xl p-1.5 space-y-0.5">
                            {MOMENTO_CONFIG.map((m) => (
                              <button
                                key={m.value}
                                onClick={() => {
                                  if (m.value === 'churn') {
                                    // Para churn, abre modal pedindo a data de saída
                                    // Pré-preenche com a data atual em formato yyyy-mm-dd
                                    const today = new Date().toISOString().slice(0, 10)
                                    setChurnDateInput(project.churnDate || today)
                                    setChurnModalOpen(true)
                                    setMomentoOpen(false)
                                    return
                                  }
                                  // Saindo de churn → limpa a data de saída
                                  const patch = project.momento === 'churn'
                                    ? { momento: m.value, churnDate: null }
                                    : { momento: m.value }
                                  updateProject(project.id, patch)
                                  setMomentoOpen(false)
                                }}
                                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all text-left ${
                                  project.momento === m.value
                                    ? `${m.bg} ${m.text} border ${m.border}`
                                    : 'hover:bg-rl-surface text-rl-text'
                                }`}
                              >
                                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${m.dot}`} />
                                {t(m.label)}
                                {project.momento === m.value && <CheckCircle2 className="w-3.5 h-3.5 ml-auto shrink-0" />}
                              </button>
                            ))}
                            {project.momento && (
                              <button
                                onClick={() => {
                                  const patch = project.momento === 'churn'
                                    ? { momento: null, churnDate: null }
                                    : { momento: null }
                                  updateProject(project.id, patch)
                                  setMomentoOpen(false)
                                }}
                                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-rl-muted hover:bg-rl-surface transition-all"
                              >
                                <X className="w-3.5 h-3.5" />
                                {t('cliente.momento.remover')}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })()}
                </div>

                <div className="flex flex-col items-start gap-3 w-full pt-3 border-t border-rl-border/60">

                  {/* ── Links + Dashboard ── */}
                  {(() => {
                    const MAX_VISIBLE = 3
                    const allLinks = [
                      project.dashboardUrl && {
                        key: 'dashboard', label: 'Dashboard', href: project.dashboardUrl,
                        Icon: LayoutDashboard, logo: ehLooker(project.dashboardUrl) && 'looker', pill: 'bg-rl-surface border-rl-border text-rl-text hover:border-rl-muted/60',
                        onRemove: () => updateProject(project.id, { dashboardUrl: null }),
                      },
                      project.clickupListUrl && {
                        key: 'clickup', label: 'ClickUp', href: project.clickupListUrl,
                        Icon: Kanban, logo: 'clickup', pill: 'bg-rl-surface border-rl-border text-rl-text hover:border-rl-muted/60',
                        onRemove: () => updateProject(project.id, { clickup_folder_id: null, clickup_list_id: null, clickup_list_url: null, clickup_chat_channel_id: null }),
                      },
                      project.gchatEspaco && {
                        key: 'gchat', label: 'Google Chat', href: urlDoGrupo(project.gchatEspaco),
                        Icon: MessageSquare, logo: 'gchat', pill: 'bg-rl-surface border-rl-border text-rl-text hover:border-rl-muted/60',
                        onRemove: () => handleVincularGrupo(null),
                      },
                      lnk.instagram && {
                        key: 'instagram', label: 'Instagram', href: lnk.instagram.startsWith('http') ? lnk.instagram : `https://${lnk.instagram}`,
                        Icon: Instagram, logo: 'instagram', pill: 'bg-rl-surface border-rl-border text-rl-text hover:border-rl-muted/60',
                        onRemove: () => updateProject(project.id, { links: { ...lnk, instagram: '' } }),
                      },
                      lnk.website && {
                        key: 'website', label: 'Website', href: lnk.website.startsWith('http') ? lnk.website : `https://${lnk.website}`,
                        Icon: Globe, pill: 'bg-rl-surface border-rl-border text-rl-text hover:border-rl-muted/60',
                        onRemove: () => updateProject(project.id, { links: { ...lnk, website: '' } }),
                      },
                      lnk.googleDrive && {
                        key: 'googleDrive', label: 'Google Drive', href: lnk.googleDrive.startsWith('http') ? lnk.googleDrive : `https://${lnk.googleDrive}`,
                        Icon: HardDrive, logo: 'drive', pill: 'bg-rl-surface border-rl-border text-rl-text hover:border-rl-muted/60',
                        onRemove: () => updateProject(project.id, { links: { ...lnk, googleDrive: '' } }),
                      },
                      ...(lnk.outros || []).filter(o => o.url).map((outro, i) => ({
                        key: `outro-${i}`, label: outro.label || t('cliente.links.link'), href: outro.url.startsWith('http') ? outro.url : `https://${outro.url}`,
                        Icon: Link2, pill: 'bg-rl-surface border-rl-border text-rl-text hover:border-rl-muted/60',
                        onRemove: () => updateProject(project.id, { links: { ...lnk, outros: (lnk.outros || []).filter((_, idx) => idx !== i) } }),
                      })),
                    ].filter(Boolean)

                    const visible  = allLinks.slice(0, MAX_VISIBLE)
                    const overflow = allLinks.slice(MAX_VISIBLE)

                    return (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {visible.map(({ key, label, href, Icon, logo, pill, onRemove }) => (
                          <div key={key} className={`group relative flex items-center px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all ${pill}`}>
                            <a href={href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 hover:opacity-80 transition-opacity pr-3">
                              {logo ? <LogoApp app={logo} className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5 text-rl-muted" />}{label}
                            </a>
                            <button onClick={onRemove} className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-0.5 bg-rl-card text-rl-muted opacity-0 group-hover:opacity-100 hover:text-rl-red transition-all" title={t('comum.remover')}><X className="w-3 h-3" /></button>
                          </div>
                        ))}

                        {/* Botão overflow "Mais N" */}
                        {overflow.length > 0 && (
                          <div className="relative" ref={overflowRef}>
                            <button
                              onClick={() => setOverflowOpen(o => !o)}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rl-surface border border-rl-border text-rl-subtle text-xs font-medium hover:border-rl-muted/60 hover:text-rl-text transition-all"
                            >
                              <ChevronDown className="w-3 h-3" />{t('cliente.links.mais', { n: overflow.length })}
                            </button>
                            {overflowOpen && (
                              <div className="absolute left-0 top-full mt-1 z-50 glass-card p-1 min-w-[180px] shadow-lg border border-rl-border">
                                {overflow.map(({ key, label, href, Icon, logo, pill, onRemove }) => (
                                  <div key={key} className="group relative flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-rl-surface transition-all">
                                    <a href={href} target="_blank" rel="noopener noreferrer" className={`flex items-center gap-2 text-sm font-medium flex-1 min-w-0 hover:opacity-80 transition-opacity ${pill.split(' ').find(c => c.startsWith('text-'))}`}>
                                      {logo ? <LogoApp app={logo} className="w-4 h-4" /> : <Icon className="w-4 h-4 shrink-0" />}
                                      <span className="truncate">{label}</span>
                                    </a>
                                    <button onClick={() => { onRemove(); if (overflow.length === 1) setOverflowOpen(false) }} className="shrink-0 rounded p-0.5 text-rl-muted/50 hover:text-rl-red transition-colors" title={t('comum.remover')}><X className="w-3.5 h-3.5" /></button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Botão + Link com dropdown e popover */}
                        <div className="relative" ref={linkRef}>
                          <button
                            onClick={() => setLinkStep(s => s === 'idle' ? 'dropdown' : 'idle')}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-dashed border-rl-border text-rl-muted text-xs hover:border-rl-muted/60 hover:text-rl-text transition-all"
                          >
                            <Plus className="w-3 h-3" />Link
                          </button>

                          {/* Dropdown de tipos */}
                          {linkStep === 'dropdown' && (
                            <div className="absolute left-0 top-full mt-1 z-50 glass-card p-1 min-w-[180px] shadow-lg border border-rl-border">
                              {[
                                { id: 'instagram',   label: 'Instagram',    Icon: Instagram, logo: 'instagram', color: 'text-rl-red',  hide: !!lnk.instagram        },
                                { id: 'website',     label: 'Website',      Icon: Globe,           color: 'text-rl-blue',  hide: !!lnk.website          },
                                { id: 'googleDrive', label: 'Google Drive', Icon: HardDrive, logo: 'drive', color: 'text-rl-green', hide: !!lnk.googleDrive      },
                                { id: 'dashboard',   label: 'Dashboard',    Icon: LayoutDashboard, color: 'text-rl-cyan',   hide: !!project.dashboardUrl },
                                { id: 'outro',       label: t('cliente.links.personalizado'), Icon: Link2, color: 'text-rl-purple', hide: false     },
                              ].filter(o => !o.hide).map(({ id, label, Icon, logo, color }) => (
                                <button
                                  key={id}
                                  onClick={() => { setLinkPickedType(id); setLinkInput(''); setLinkLabel(''); setLinkStep('input') }}
                                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-rl-text hover:bg-rl-surface transition-all"
                                >
                                  {logo ? <LogoApp app={logo} className="w-4 h-4" /> : <Icon className={`w-4 h-4 ${color} shrink-0`} />}{label}
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Popover de input */}
                          {linkStep === 'input' && (() => {
                            const opts = [
                              { id: 'instagram',   label: 'Instagram',    Icon: Instagram,       color: 'text-rl-red',  placeholder: 'https://instagram.com/...' },
                              { id: 'website',     label: 'Website',      Icon: Globe,           color: 'text-rl-blue',  placeholder: t('cliente.links.websitePh') },
                              { id: 'googleDrive', label: 'Google Drive', Icon: HardDrive,       color: 'text-rl-green', placeholder: 'https://drive.google.com/...' },
                              { id: 'dashboard',   label: 'Dashboard',    Icon: LayoutDashboard, color: 'text-rl-cyan',   placeholder: 'https://lookerstudio.google.com/...' },
                              { id: 'outro',       label: t('cliente.links.personalizado'), Icon: Link2, color: 'text-rl-purple', placeholder: 'https://...' },
                            ]
                            const opt = opts.find(o => o.id === linkPickedType) || opts[0]
                            return (
                              <div className="absolute left-0 top-full mt-2 z-50 glass-card p-4 shadow-xl w-[min(95vw,20rem)] space-y-3 border border-rl-border">
                                <p className={`text-sm font-semibold flex items-center gap-1.5 ${opt.color}`}>
                                  <opt.Icon className="w-4 h-4" />{opt.label}
                                </p>
                                {linkPickedType === 'outro' && (
                                  <input value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} placeholder={t('cliente.links.nomePlataforma')} className="input-field w-full" />
                                )}
                                <div className="flex gap-2 items-center">
                                  <input
                                    autoFocus
                                    value={linkInput}
                                    onChange={(e) => setLinkInput(e.target.value)}
                                    onKeyDown={(e) => { if (e.key === 'Enter') handleSaveLink(); if (e.key === 'Escape') resetLinkState() }}
                                    placeholder={opt.placeholder}
                                    className="input-field flex-1"
                                  />
                                  <button onClick={handleSaveLink} className="w-9 h-9 flex items-center justify-center rounded-lg bg-rl-green/10 border border-rl-green/30 text-rl-green hover:bg-rl-green/20 transition-all"><Check className="w-4 h-4" /></button>
                                  <button onClick={resetLinkState} className="w-9 h-9 flex items-center justify-center rounded-lg bg-rl-surface border border-rl-border text-rl-muted hover:text-rl-text transition-all"><X className="w-4 h-4" /></button>
                                </div>
                              </div>
                            )
                          })()}
                        </div>
                      </div>
                    )
                  })()}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Ações rápidas */}
        <div className="glass-card border border-rl-border/60 grid grid-cols-4 divide-x divide-rl-border/60">
          {[
            { id: 'otimizacao', label: t('hub.tipos.otimizacao'), Icon: Wrench },
            { id: 'anotacao', label: t('hub.tipos.anotacao'), Icon: StickyNote },
            { id: 'tarefa', label: t('hub.tipos.tarefa'), Icon: Kanban },
            { id: 'reuniao', label: t('hub.tipos.reuniao'), Icon: CalendarDays },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => { if (id === 'reuniao') { navigateTo('atas') } else { setActiveSection('hub'); setAcaoRapida({ id, n: Date.now() }) } }}
              className="flex flex-col items-center gap-1 py-3 text-2xs text-rl-subtle hover:text-rl-purple hover:bg-rl-surface/60 transition-colors first:rounded-l-xl last:rounded-r-xl"
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>
        {/* Em Dados do cliente o painel só repetiria a página */}
        {activeSection !== 'dados' && <HubInformacoes project={project} onEditar={() => handleSidebarClick('dados')} />}

        </div>

        {/* Módulos — drawer no mobile (abre pelo hambúrguer) */}
        {sidebarVisible && (
          <div className="xl:hidden">
            <Modal tipo="gaveta" onClose={() => setSidebarVisible(false)} aria-label={t('cliente.topo.modulos')}>
              <div className="flex items-center justify-between px-4 py-3 border-b border-rl-border sticky top-0 bg-rl-card z-10">
                <span className="text-sm font-semibold text-rl-text">{t('cliente.topo.modulos')}</span>
                <button
                  onClick={() => setSidebarVisible(false)}
                  aria-label={t('cliente.topo.fecharMenu')}
                  className="p-1.5 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <MenuClienteLista menus={menus} ativa={chaveAtiva} contagens={contagensMenu}
                onEscolher={(chave) => { abrirItemMenu(chave); setSidebarVisible(false) }} />
            </Modal>
          </div>
        )}

        {/* Centro: hub de atividades ou o módulo aberto */}
        <div className="flex-1 min-w-0 w-full space-y-4">
          <MenuCliente
            menus={menus}
            ativa={chaveAtiva}
            contagens={contagensMenu}
            onEscolher={abrirItemMenu}
            antes={(
              <div className="hidden xl:flex items-center gap-1 shrink-0">
                <button
                  onClick={toggleInfoRecolhida}
                  title={infoRecolhida ? t('cliente.topo.mostrarInfo') : t('cliente.topo.recolherInfo')}
                  aria-label={infoRecolhida ? t('cliente.topo.mostrarInfo') : t('cliente.topo.recolherInfo')}
                  className="p-1.5 rounded-lg text-rl-subtle hover:text-rl-purple hover:bg-rl-surface transition-colors"
                >
                  {infoRecolhida ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
                </button>
                {/* recolhida: o Voltar e o nome do cliente (que moram na coluna) vêm para a barra */}
                {infoRecolhida && (
                  <>
                    {onVoltar && (
                      <button onClick={onVoltar} title={t('cliente.topo.voltarLista')} aria-label={t('cliente.topo.voltarLista')}
                        className="p-1.5 rounded-lg text-rl-subtle hover:text-rl-purple hover:bg-rl-surface transition-colors">
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                    )}
                    <button onClick={toggleInfoRecolhida} title={t('cliente.topo.mostrarInfo')}
                      className="max-w-[200px] truncate px-2 py-1 rounded-lg text-sm font-semibold text-rl-text hover:bg-rl-surface transition-colors">
                      {project.companyName || t('cliente.clienteFallback')}
                    </button>
                    <span className="w-px h-5 bg-rl-border mx-1" />
                  </>
                )}
              </div>
            )}
          />
          {activeSection === 'hub' ? (
            <HubCentro
              project={project}
              hub={hub}
              dash={dash}
              config={configAtividades}
              showToast={showToast}
              onNavigate={navigateTo}
              acaoRapida={acaoRapida}
              tab={abaHub}
              onAbrirTab={abrirAba}
              sugestoes={sugestoesHub}
              nSugestoes={nSugestoes}
            />
          ) : (
            <div className="space-y-3">
              <nav aria-label={t('cliente.topo.voceEstaEm')} className="flex items-center gap-1.5 flex-wrap px-1 text-sm">
                <button onClick={() => abrirAba('resumo')} className="text-rl-subtle hover:text-rl-purple transition-colors">{t('menuCliente.visaoGeral')}</button>
                {[noMenu?.menu.label, noMenu?.grupo.label].filter(Boolean).map((rot) => (
                  <span key={rot} className="flex items-center gap-1.5 text-rl-subtle">
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />{rot}
                  </span>
                ))}
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-rl-subtle" aria-hidden="true" />
                <span aria-current="page" className="font-semibold text-rl-text">{noMenu?.item.label || NAV_ITEMS.find((n) => n.id === activeSection)?.label || ''}</span>
              </nav>
              <div className="glass-card p-4 sm:p-6">
                {renderContent()}
              </div>
            </div>
          )}
        </div>

      </div>

      <Toast toast={toast} />

      {/* Banner flutuante: anúncios na etapa "Subir" da Central. Some na própria
          Central, que já mostra a etapa. Reaparece quando há novos pendentes. */}
      {activeSection !== 'debriefing' && <PendingAdsBanner project={project} onNavigate={setActiveSection} />}

      {churnModalOpen && (
        <Modal onClose={() => setChurnModalOpen(false)} maxWidth="md" className="border-rl-red/30">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-rl-red/10 border border-rl-red/30 flex items-center justify-center text-rl-red shrink-0">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-rl-text">{t('cliente.churn.titulo')}</h3>
              <p className="text-xs text-rl-muted">{t('cliente.churn.pergunta')}</p>
            </div>
          </div>

          <label htmlFor="churn-date-input" className="block text-xs font-semibold text-rl-muted uppercase tracking-wider mb-2">
            {t('cliente.churn.dataSaida')}
          </label>
          <input
            id="churn-date-input"
            type="date"
            value={churnDateInput}
            onChange={(e) => setChurnDateInput(e.target.value)}
            max={new Date().toISOString().slice(0, 10)}
            className="w-full px-3 py-2.5 rounded-xl bg-rl-surface border border-rl-border text-rl-text focus:outline-none focus:border-rl-red/40 transition-colors"
            autoFocus
          />

          <div className="flex items-center justify-end gap-2 mt-5">
            <button
              onClick={() => setChurnModalOpen(false)}
              className="px-4 py-2 rounded-xl text-sm font-medium text-rl-muted hover:bg-rl-surface transition-all"
            >
              {t('comum.cancelar')}
            </button>
            <button
              onClick={() => {
                if (!churnDateInput) return
                updateProject(project.id, { momento: 'churn', churnDate: churnDateInput })
                setChurnModalOpen(false)
                showToast(t('cliente.churn.marcado'))
              }}
              disabled={!churnDateInput}
              className="btn-danger"
            >
              {t('cliente.churn.confirmar')}
            </button>
          </div>
        </Modal>
      )}
      {apresentando && (
        <ModoApresentacao
          project={project}
          hub={hub}
          config={configAtividades}
          showToast={showToast}
          onClose={() => setApresentando(false)}
        />
      )}
    </div>
  )
}
