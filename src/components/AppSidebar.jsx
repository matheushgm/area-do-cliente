import { useState, useEffect, useMemo, useRef, useLayoutEffect, Fragment } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { useTheme } from '../hooks/useTheme'
import { useI18n, IDIOMAS } from '../i18n'
import Modal from './UI/Modal'
import VertaTaskIcon from './UI/VertaTaskIcon'
import { canViewSquadsReport } from '../lib/utils'
import NotificacoesModal from './NotificacoesModal'
import { baseProjectsOf, sidebarCounts } from '../lib/dashboardCounts'
import { Sparkles,
  Layers, Home,
  LogOut, Cloud, Loader2,
  X, UserCog, Bell, BookOpen, Library, ExternalLink, GitFork, BarChart3, DollarSign,
  Sun, Moon, Clapperboard, Timer, Layout, PanelLeftClose, PanelLeftOpen, Waypoints, Users2,
  ChevronUp, ChevronDown, Wrench, Percent, Globe, Languages, TrendingUp, Briefcase, FlaskConical, Search,
} from 'lucide-react'

// Sidebar recolhida (só ícones) para sobrar espaço aos módulos. O estado é
// global (localStorage) e vale para todas as páginas; atalho: tecla `[`.
const COLLAPSE_KEY = 'app.sidebar.collapsed'
const COLLAPSE_EVENT = 'app-sidebar-collapsed'

export function lerRecolhida() {
  try { return localStorage.getItem(COLLAPSE_KEY) === '1' } catch { return false }
}

// Fora do hook para o AppLayout recolher a sidebar sem instanciar outro
// `useSidebarCollapsed` (cada instância registra o atalho `[`, e dois
// listeners desfariam o toggle um do outro).
export function definirRecolhida(v) {
  const next = typeof v === 'function' ? v(lerRecolhida()) : v
  try { localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0') } catch { /* noop */ }
  window.dispatchEvent(new Event(COLLAPSE_EVENT))
}

export function useSidebarCollapsed() {
  const [collapsed, setCollapsedState] = useState(lerRecolhida)
  const setCollapsed = definirRecolhida
  useEffect(() => {
    const sync = () => setCollapsedState(lerRecolhida())
    window.addEventListener(COLLAPSE_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener(COLLAPSE_EVENT, sync); window.removeEventListener('storage', sync) }
  }, [])
  useEffect(() => {
    const h = (e) => {
      if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey) return
      const el = document.activeElement
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      e.preventDefault()
      setCollapsed((c) => !c)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [setCollapsed])
  return [collapsed, setCollapsed]
}

// Bloco do topo. "Clientes" é um "filtro" da lista (link `/clientes?lista=`), então
// sobrevive a um refresh e dá para abrir em outra aba. "Novos Clientes" e
// "Churn" saíram daqui em 2026-10-18: viraram botões de filtro na toolbar da
// própria página de Clientes (Dashboard.jsx), ao lado de "Onboarding (90d)".
// O Dashboard é rota normal e convive no mesmo bloco.
const NAV_ITEMS = [
  // Inicial: a página de entrada da operação (pendências do dia e alterações nas contas).
  // `tambem`: rotas que são visualizações da Inicial (seletor VisoesInicial) e mantêm o item aceso.
  { id: 'inicial',   label: 'sidebar.inicial', Icon: Home,         type: 'route', to: '/', tambem: ['/colaboradores'] },
  { id: 'all',       label: 'sidebar.clientes', Icon: Layers,       type: 'filter' },
  { id: 'dashboard', label: 'sidebar.dashboard', Icon: BarChart3,    type: 'route', to: '/dashboard', badge: 'API' },
]

// Menu agrupado por área. Cada seção vira um rótulo na sidebar expandida e um
// separador na recolhida. `gate` esconde o item de quem não tem acesso.
const NAV_SECTIONS = [
  {
    label: 'sidebar.secoes.operacao',
    items: [
      { id: 'otimizacoes', label: 'sidebar.itens.otimizacoes', Icon: Sparkles,      type: 'route', to: '/otimizacoes' },
      { id: 'tarefas',     label: 'sidebar.itens.vertatask', Icon: VertaTaskIcon, type: 'route', to: '/tarefas' },
      // Grupo com dropdown. Novas ferramentas entram em `children` e aparecem
      // no mesmo dropdown.
      { id: 'ferramentas', label: 'sidebar.itens.ferramentas', Icon: Wrench,        type: 'group', children: [
        { id: 'atividades',  label: 'sidebar.itens.atividades15', Icon: Timer,         type: 'route', to: '/atividades-15min' },
        { id: 'roteiros',    label: 'sidebar.itens.roteiros', Icon: Clapperboard,  type: 'route', to: '/roteiros-express' },
        { id: 'funil',       label: 'sidebar.itens.funil', Icon: GitFork,       type: 'route', to: '/funil' },
        { id: 'calculadora-roi', label: 'sidebar.itens.calculadoraRoi', Icon: Percent,    type: 'route', to: '/calculadora-roi' },
        { id: 'site-plataforma', label: 'sidebar.itens.sitePlataforma', Icon: Globe,      type: 'route', to: '/site-plataforma' },
        { id: 'precificacao',label: 'sidebar.itens.precificacao', Icon: DollarSign,    type: 'route', to: '/ferramenta-precificacao' },
        { id: 'dashboard-comercial', label: 'sidebar.itens.dashboardComercial', Icon: TrendingUp, type: 'route', to: '/dashboard-comercial' },
      ] },
    ],
  },
  {
    label: 'sidebar.secoes.biblioteca',
    items: [
      { id: 'banco',       label: 'sidebar.itens.bancoAnuncios', Icon: Library,       type: 'route', to: '/banco-de-anuncios' },
      { id: 'banco-lps',   label: 'sidebar.itens.bancoLp', Icon: Layout,        type: 'route', to: '/banco-de-lps' },
      { id: 'playbook',    label: 'sidebar.itens.playbook', Icon: BookOpen,      type: 'external', href: 'https://app.clickup.com/9009170774/v/dc/8cfu2ap-40333/8cfu2ap-18173' },
    ],
  },
  {
    label: 'sidebar.secoes.dados',
    items: [
      { id: 'ads-roadmap', label: 'sidebar.itens.adsRoadmap', Icon: Waypoints,     type: 'route', to: '/ads-roadmap' },
      { id: 'testes-ab',   label: 'sidebar.itens.testesAB', Icon: FlaskConical,  type: 'route', to: '/testes-ab' },
      // Antes só existia como botão dentro do Dashboard — ninguém achava.
      { id: 'squads',      label: 'sidebar.itens.relatorioSquads', Icon: Users2,      type: 'route', to: '/relatorio-squads', gate: canViewSquadsReport },
    ],
  },
  {
    label: 'sidebar.secoes.time',
    items: [
      // Entrevistas pontuadas + banco de talentos. Só admin (dados de candidatos).
      { id: 'contratacao', label: 'sidebar.itens.contratacao', Icon: Briefcase,     type: 'route', to: '/contratacao', gate: (u) => u?.role === 'admin' },
    ],
  },
]

// Busca geral (BuscaGeral.jsx): o AppLayout ouve este evento e o Ctrl+K.
export const EVENTO_BUSCA = 'abrir-busca'
const abrirBusca = () => window.dispatchEvent(new Event(EVENTO_BUSCA))
const ATALHO_BUSCA = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform) ? '⌘K' : 'Ctrl K'

// Páginas que a busca geral oferece: as rotas do menu, sem as áreas que ficaram fora dela
// (Ferramentas, Biblioteca, ADS Roadmap, Testes A/B e Contratação; pedido do Matheus em 22/12/2026).
const FORA_DA_BUSCA = new Set(['ferramentas', 'ads-roadmap', 'testes-ab', 'contratacao'])
export const paginasDaBusca = (user) => [
  ...NAV_ITEMS.map((i) => ({ ...i, to: i.to || '/clientes' })),
  ...NAV_SECTIONS.filter((s) => s.label !== 'sidebar.secoes.biblioteca').flatMap((s) => s.items),
].filter((i) => !FORA_DA_BUSCA.has(i.id) && (!i.gate || i.gate(user)))

// Chave do rótulo do item do menu que corresponde à rota: título padrão da aba (AppLayout).
// Vale a rota mais longa que casa; '/' só casa exatamente.
export function chaveDaRota(pathname) {
  const itens = [...NAV_ITEMS, ...NAV_SECTIONS.flatMap((s) => s.items.flatMap((i) => [i, ...(i.children || [])]))]
  let achado = null
  for (const it of itens) {
    for (const to of [it.to, ...(it.tambem || [])]) {
      if (!to) continue
      const casa = to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`)
      if (casa && (!achado || to.length > achado.to.length)) achado = { to, label: it.label }
    }
  }
  return achado?.label || null
}

// Os rótulos acima são chaves do i18n; aqui viram texto no idioma atual.
const traduzItem = (t) => (it) => ({
  ...it,
  label: t(it.label),
  ...(it.children ? { children: it.children.map(traduzItem(t)) } : {}),
})

// Lista achatada — usada pelo modo recolhido, que não mostra rótulo de seção.
// Usuário só VertaTask (user.restrito): o menu fica só com o VertaTask.
const navItemsFor = (user, t) => NAV_SECTIONS.map((sec) => ({
  ...sec,
  label: t(sec.label),
  items: sec.items
    .filter((it) => !user?.restrito || it.id === 'tarefas')
    .filter((it) => !it.gate || it.gate(user))
    .map((it) => it.type !== 'group' ? it : { ...it, children: it.children.filter((c) => !c.gate || c.gate(user)) })
    .filter((it) => it.type !== 'group' || it.children.length > 0)
    .map(traduzItem(t)),
})).filter((sec) => sec.items.length > 0)

// Rota ativa também nas subpáginas (/contratacao/gestor-trafego/... acende Contratação).
const rotaAtiva = (pathname, to) => pathname === to || (!!to && pathname.startsWith(`${to}/`))
// Item do topo: a própria rota ou uma das rotas de `tambem`.
const itemAtivo = (pathname, { to, tambem }) => rotaAtiva(pathname, to) || (tambem || []).some((r) => rotaAtiva(pathname, r))

// Grupo está "ativo" quando a rota atual é de um dos filhos.
const grupoAtivo = (item, pathname) => item.children.some((c) => c.to === pathname)


// Menu do avatar: status da nuvem, tema, usuários e sair. Vai num portal com
// position:fixed porque o <aside> tem overflow-y-auto, que recortaria um menu
// posicionado por absolute. Abre pra cima — o avatar fica no rodapé.
//
// A mecânica (portal, clique fora, Escape, clamp na viewport) é a mesma do
// Popover de Tarefas/Campos.jsx, mas aquele é do design system `ln`; aqui
// precisa dos tokens `rl-*` da sidebar.
const MENU_WIDTH = 216

function UserMenu({ anchorRef, open, onClose, user, logout, loadingProjects, navigate, location, onCloseSidebar }) {
  const ref = useRef(null)
  const [pos, setPos] = useState(null)
  const { theme, toggleTheme } = useTheme()
  const { t, lang } = useI18n()
  // Grava também no perfil (profiles.idioma), para valer em qualquer navegador.
  const { mudarIdioma } = useApp()
  const isAdmin = user?.role === 'admin'
  // fica fora do menu (o menu fecha ao abrir o painel) e no body (dentro da sidebar fica atrás da página)
  const [notificacoes, setNotificacoes] = useState(false)
  const painel = notificacoes && createPortal(<NotificacoesModal userId={user.id} onClose={() => setNotificacoes(false)} />, document.body)

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return
    const r = anchorRef.current.getBoundingClientRect()
    const left = Math.max(8, Math.min(r.left, window.innerWidth - MENU_WIDTH - 8))
    setPos({
      left,
      bottom: Math.max(8, window.innerHeight - r.top + 6),
    })
  }, [open, anchorRef])

  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      if (ref.current?.contains(e.target)) return
      if (anchorRef.current?.contains(e.target)) return
      onClose()
    }
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open, onClose, anchorRef])

  if (!open || !pos) return painel || null

  const item = 'w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-left transition-colors'

  return <>{painel}{createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={t('sidebar.menuUsuario')}
      style={{ position: 'fixed', left: pos.left, bottom: pos.bottom, width: MENU_WIDTH, zIndex: 90 }}
      className="rounded-xl border border-rl-border bg-rl-surface shadow-xl overflow-hidden py-1"
    >
      {/* Identificação — não é ação, só contexto de quem está logado */}
      <div className="px-3 py-2 border-b border-rl-border/60">
        <p className="text-xs font-semibold text-rl-text truncate">{user.name}</p>
        <p className="text-2xs text-rl-muted truncate">{user.email}</p>
      </div>

      {/* Status da sincronização — informativo, não clicável */}
      <div className={`${item} ${loadingProjects ? 'text-rl-gold' : 'text-rl-green'}`}>
        {loadingProjects
          ? <><Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" /><span>{t('comum.sincronizando')}</span></>
          : <><Cloud className="w-3.5 h-3.5 shrink-0" /><span>{t('sidebar.dadosNuvem')}</span></>}
      </div>

      <div className="border-t border-rl-border/60 my-1" />

      <button
        role="menuitem"
        onClick={() => { toggleTheme(); onClose() }}
        className={`${item} text-rl-muted hover:bg-rl-bg hover:text-rl-text`}
      >
        {theme === 'dark'
          ? <><Sun className="w-3.5 h-3.5 shrink-0" /><span>{t('sidebar.temaClaro')}</span></>
          : <><Moon className="w-3.5 h-3.5 shrink-0" /><span>{t('sidebar.temaEscuro')}</span></>}
      </button>

      {/* Idioma: troca na hora e não fecha o menu, para a pessoa ver o efeito. */}
      <div className={`${item} text-rl-muted`}>
        <Languages className="w-3.5 h-3.5 shrink-0" />
        <span className="flex-1">{t('idioma.titulo')}</span>
        <div role="radiogroup" aria-label={t('idioma.titulo')} className="flex rounded-lg border border-rl-border p-0.5 gap-0.5">
          {IDIOMAS.map((i) => (
            <button
              key={i.id}
              role="radio"
              aria-checked={lang === i.id}
              title={i.rotulo}
              onClick={() => mudarIdioma(i.id)}
              className={`px-1.5 py-0.5 rounded-md text-2xs font-semibold transition-colors ${
                lang === i.id ? 'bg-rl-purple/15 text-rl-purple' : 'text-rl-muted hover:text-rl-text'
              }`}
            >
              {i.curto}
            </button>
          ))}
        </div>
      </div>

      <button
        role="menuitem"
        onClick={() => { setNotificacoes(true); onClose() }}
        className={`${item} text-rl-muted hover:bg-rl-bg hover:text-rl-text`}
      >
        <Bell className="w-3.5 h-3.5 shrink-0" />
        <span>{t('notificacoes.menu')}</span>
      </button>

      {isAdmin && (
        <button
          role="menuitem"
          onClick={() => { navigate('/usuarios'); onClose(); onCloseSidebar() }}
          className={`${item} ${
            location.pathname === '/usuarios'
              ? 'text-rl-purple bg-rl-purple/10'
              : 'text-rl-muted hover:bg-rl-bg hover:text-rl-text'
          }`}
        >
          <UserCog className="w-3.5 h-3.5 shrink-0" />
          <span>{t('sidebar.usuarios')}</span>
        </button>
      )}

      <div className="border-t border-rl-border/60 my-1" />

      <button
        role="menuitem"
        onClick={() => { onClose(); logout() }}
        className={`${item} text-rl-muted hover:bg-rl-red/10 hover:text-rl-red`}
      >
        <LogOut className="w-3.5 h-3.5 shrink-0" />
        <span>{t('sidebar.sair')}</span>
      </button>
    </div>,
    document.body,
  )}</>
}

function SidebarContent({
  user, logout,
  filter, counts, sections,
  loadingProjects,
  onNav, onClose,
  navigate, location,
  collapsed = false, onToggleCollapse,
}) {
  const { t } = useI18n()
  const avatarRef = useRef(null)
  const [menuOpen, setMenuOpen] = useState(false)
  // Dropdowns dos grupos (ex.: Ferramentas). Sem valor salvo, o grupo começa
  // aberto quando a rota atual é de um filho dele.
  const [openGroups, setOpenGroups] = useState({})
  const grupoAberto = (item) => openGroups[item.id] ?? grupoAtivo(item, location.pathname)
  const toggleGroup = (item) => setOpenGroups((g) => ({ ...g, [item.id]: !grupoAberto(item) }))

  if (collapsed) {
    const iconBtn = (active) => `w-10 h-10 flex items-center justify-center rounded-xl transition-all duration-150 border ${
      active ? 'bg-rl-purple/15 text-rl-purple border-rl-purple/25' : 'text-rl-muted hover:bg-rl-surface hover:text-rl-text border-transparent'
    }`
    return (
      <div className="flex flex-col items-center h-full py-4 px-2 gap-1">
        <img src="/verta/simbolo.png" alt="Verta" className="w-8 h-8 shrink-0 object-contain mb-2" onError={(e) => { e.currentTarget.style.display = 'none' }} />
        <button onClick={onToggleCollapse} aria-label={t('sidebar.expandir')} title={`${t('sidebar.expandir')} ( [ )`} className={iconBtn(false)}>
          <PanelLeftOpen className="w-4 h-4" />
        </button>
        <button onClick={abrirBusca} aria-label={t('busca.abrir')} title={`${t('busca.abrir')} (${ATALHO_BUSCA})`} className={iconBtn(false)}>
          <Search className="w-4 h-4" />
        </button>
        {(user?.restrito ? [] : NAV_ITEMS).map(({ id, label: chave, Icon, type, to, tambem }) => {
          const label = t(chave)
          const ativo = type === 'filter'
            ? filter === id && location.pathname === '/clientes'
            : itemAtivo(location.pathname, { to, tambem })
          return (
            <button
              key={id}
              onClick={() => (type === 'filter' ? onNav(id) : (navigate(to), onClose()))}
              aria-label={label}
              title={label}
              className={iconBtn(ativo)}
            >
              <Icon className="w-4 h-4" />
            </button>
          )
        })}
        {/* Sem rótulo de seção no modo recolhido — só o separador. */}
        {sections.map((sec) => (
          <Fragment key={sec.label}>
            <div className="border-t border-rl-border/50 w-8 my-1" />
            {/* Grupo no modo recolhido: os filhos entram direto, o tooltip já
                diz o nome (ex.: "Ferramentas · Atividades 15min"). */}
            {sec.items.flatMap((it) => it.type === 'group'
              ? it.children.map((c) => ({ ...c, label: `${it.label} · ${c.label}` }))
              : [it]
            ).map(({ id, label, Icon, type, to, href }) => (
              type === 'external'
                ? <a key={id} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} className={iconBtn(false)}><Icon className="w-4 h-4" /></a>
                : <button key={id} onClick={() => { navigate(to); onClose() }} aria-label={label} title={label} className={iconBtn(rotaAtiva(location.pathname, to))}><Icon className="w-4 h-4" /></button>
            ))}
          </Fragment>
        ))}
        <div className="flex-1" />
        <button
          ref={avatarRef}
          onClick={() => setMenuOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={t('sidebar.abrirMenuUsuario')}
          title={`${user.name} · ${t(`papeis.${user.role}`)}`}
          className="relative shrink-0 rounded-full"
        >
          <div className="w-8 h-8 rounded-full bg-gradient-rl flex items-center justify-center text-xs font-bold text-white">
            {user.avatar}
          </div>
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-rl-surface ${
              loadingProjects ? 'bg-rl-gold animate-pulse' : 'bg-rl-green'
            }`}
          />
        </button>

        <UserMenu
          anchorRef={avatarRef}
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          user={user}
          logout={logout}
          loadingProjects={loadingProjects}
          navigate={navigate}
          location={location}
          onCloseSidebar={onClose}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full py-4 px-3">

      {/* ── Header ───────────────────────────────────────── */}
      <div className="flex items-center justify-between px-2 mb-5">
        <div className="flex items-center gap-2.5">
          {/* Troca por CSS (`darkMode: 'class'`) em vez de ler o tema no JS: não
              cria uma segunda instância do useTheme — que teria estado próprio e
              deixaria a logo defasada até o próximo mount. Só uma das duas fica
              em `display:block`, então só ela entra na árvore de acessibilidade. */}
          <img
            src="/verta/logo-azul.png"
            alt="Verta"
            className="h-7 w-auto shrink-0 object-contain dark:hidden"
          />
          <img
            src="/verta/logo-branca.png"
            alt="Verta"
            className="h-7 w-auto shrink-0 object-contain hidden dark:block"
          />
          <div>
            <p className="text-2xs text-rl-muted mt-0.5">{t('sidebar.internalTool')}</p>
          </div>
        </div>
        {/* Recolher (desktop) */}
        <button
          onClick={onToggleCollapse}
          aria-label={t('sidebar.recolher')}
          title={`${t('sidebar.recolher')} ( [ )`}
          className="hidden lg:inline-flex p-1.5 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface transition-all"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
        {/* Mobile close */}
        <button
          onClick={onClose}
          aria-label={t('sidebar.fecharNavegacao')}
          className="lg:hidden p-1.5 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface transition-all"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <button onClick={() => { abrirBusca(); onClose() }} className="w-full flex items-center gap-2.5 px-3 py-2 mb-2 rounded-lg border border-rl-border text-sm text-rl-muted hover:text-rl-text hover:bg-rl-surface transition-colors">
        <Search className="w-4 h-4 shrink-0" />
        <span className="flex-1 text-left">{t('busca.abrir')}</span>
        <kbd className="text-2xs">{ATALHO_BUSCA}</kbd>
      </button>

      {/* ── Navigation ──────────────────────────────────── */}
      <nav className="space-y-0.5 mb-2">
        {(user?.restrito ? [] : NAV_ITEMS).map(({ id, label: chave, Icon, type, to, badge, tambem }) => {
          const label = t(chave)
          const isFiltro = type === 'filter'
          const count = isFiltro ? (counts?.[id] ?? 0) : 0
          const active = isFiltro
            ? filter === id && location.pathname === '/clientes'
            : itemAtivo(location.pathname, { to, tambem })
          return (
            <button
              key={id}
              onClick={() => (isFiltro ? onNav(id) : (navigate(to), onClose()))}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 group border ${
                active
                  ? 'bg-rl-purple/15 text-rl-purple border-rl-purple/25'
                  : 'text-rl-muted hover:bg-rl-surface hover:text-rl-text border-transparent'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Icon className="w-4 h-4 shrink-0" />
                {label}
              </div>
              {count > 0 && (
                <span className={`text-2xs font-bold px-1.5 py-0.5 rounded-full ${
                  active ? 'bg-rl-purple/30 text-rl-purple' : 'bg-rl-surface text-rl-muted'
                }`}>
                  {count}
                </span>
              )}
              {badge && (
                <span className="text-2xs font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-rl-green/15 text-rl-green border border-rl-green/30">
                  {badge}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      {sections.map((sec) => (
        <div key={sec.label}>
          <div className="border-t border-rl-border/50 mx-1 my-2" />
          <p className="px-3 pb-1 text-2xs font-semibold uppercase tracking-wider text-rl-muted/70">
            {sec.label}
          </p>
          <nav className="space-y-0.5">
            {sec.items.map((item) => {
              const { id, label, Icon, type, to, href, badge } = item
              if (type === 'group') {
                const aberto = grupoAberto(item)
                const ativo = grupoAtivo(item, location.pathname)
                return (
                  <div key={id}>
                    <button
                      onClick={() => toggleGroup(item)}
                      aria-expanded={aberto}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 border ${
                        ativo && !aberto
                          ? 'bg-rl-purple/15 text-rl-purple border-rl-purple/25'
                          : 'text-rl-muted hover:bg-rl-surface hover:text-rl-text border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 shrink-0" />
                        {label}
                      </div>
                      <ChevronDown className={`w-3.5 h-3.5 shrink-0 opacity-60 transition-transform duration-150 ${aberto ? 'rotate-180' : ''}`} />
                    </button>
                    {aberto && (
                      <div className="ml-4 pl-2.5 border-l border-rl-border/60 mt-0.5 space-y-0.5">
                        {item.children.map((c) => {
                          const cAtivo = c.type === 'route' && location.pathname === c.to
                          const cClass = `w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition-all duration-150 border ${
                            cAtivo
                              ? 'bg-rl-purple/15 text-rl-purple border-rl-purple/25'
                              : 'text-rl-muted hover:bg-rl-surface hover:text-rl-text border-transparent'
                          }`
                          const cContent = (
                            <>
                              <div className="flex items-center gap-2.5">
                                <c.Icon className="w-4 h-4 shrink-0" />
                                {c.label}
                              </div>
                              {c.type === 'external' && <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-50" />}
                            </>
                          )
                          if (c.type === 'external') {
                            return (
                              <a key={c.id} href={c.href} target="_blank" rel="noopener noreferrer" className={cClass}>
                                {cContent}
                              </a>
                            )
                          }
                          return (
                            <button key={c.id} onClick={() => { navigate(c.to); onClose() }} className={cClass}>
                              {cContent}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              }
              const active = type === 'route' && rotaAtiva(location.pathname, to)
              const baseClass = `w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 group border ${
                active
                  ? 'bg-rl-purple/15 text-rl-purple border-rl-purple/25'
                  : 'text-rl-muted hover:bg-rl-surface hover:text-rl-text border-transparent'
              }`
              const content = (
                <>
                  <div className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    {label}
                  </div>
                  {badge && (
                    <span className="text-2xs font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-rl-green/15 text-rl-green border border-rl-green/30">
                      {badge}
                    </span>
                  )}
                  {type === 'external' && <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-50" />}
                </>
              )
              if (type === 'external') {
                return (
                  <a key={id} href={href} target="_blank" rel="noopener noreferrer" className={baseClass}>
                    {content}
                  </a>
                )
              }
              return (
                <button key={id} onClick={() => { navigate(to); onClose() }} className={baseClass}>
                  {content}
                </button>
              )
            })}
          </nav>
        </div>
      ))}

      {/* ── Spacer ──────────────────────────────────────── */}
      <div className="flex-1" />

      {/* ── Divider ─────────────────────────────────────── */}
      <div className="border-t border-rl-border mx-1 mb-3" />

      {/* ── Usuário — abre o menu (nuvem, tema, usuários, sair) ── */}
      <button
        ref={avatarRef}
        onClick={() => setMenuOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={t('sidebar.abrirMenuUsuario')}
        className={`flex items-center gap-2 px-2 py-1.5 mx-0.5 rounded-xl border transition-all ${
          menuOpen
            ? 'bg-rl-bg border-rl-border'
            : 'border-transparent hover:bg-rl-bg'
        }`}
      >
        <div className="relative shrink-0">
          <div className="w-8 h-8 rounded-full bg-gradient-rl flex items-center justify-center text-xs font-bold text-white">
            {user.avatar}
          </div>
          {/* O indicador de sincronização mudou de lugar para dentro do menu;
              o ponto mantém o sinal visível sem precisar abrir nada. */}
          <span
            title={loadingProjects ? t('comum.sincronizando') : t('sidebar.dadosNuvem')}
            className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-rl-surface ${
              loadingProjects ? 'bg-rl-gold animate-pulse' : 'bg-rl-green'
            }`}
          />
        </div>
        <div className="flex-1 min-w-0 text-left">
          <p className="text-xs font-semibold text-rl-text leading-none truncate">{user.name.split(' ')[0]}</p>
          <p className="text-2xs text-rl-muted capitalize mt-0.5">{t(`papeis.${user.role}`)}</p>
        </div>
        <ChevronUp className={`w-3.5 h-3.5 shrink-0 text-rl-muted transition-transform ${menuOpen ? '' : 'rotate-180'}`} />
      </button>

      <UserMenu
        anchorRef={avatarRef}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        user={user}
        logout={logout}
        loadingProjects={loadingProjects}
        navigate={navigate}
        location={location}
        onCloseSidebar={onClose}
      />

    </div>
  )
}

// A sidebar não recebe mais estado por prop: lê o filtro da URL (`/clientes?lista=`) e
// calcula os contadores do próprio AppContext. Antes isso vinha do Dashboard,
// e nas outras 11 páginas chegava vazio — os números apareciam zerados.
export default function AppSidebar({ open, onClose }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const { user, logout, loadingProjects, projects, squads } = useApp()
  const [collapsed, setCollapsed] = useSidebarCollapsed()
  const { t } = useI18n()

  const filter = searchParams.get('lista') || 'all'
  const counts = useMemo(
    () => sidebarCounts(baseProjectsOf(projects, squads)),
    [projects, squads],
  )
  const sections = useMemo(() => navItemsFor(user, t), [user, t])

  // `replace` (só dentro da lista) para que alternar filtro não encha o histórico de
  // voltas; vindo de outra tela, empilha, e o Voltar do navegador volta para ela.
  const handleNav = (id) => {
    navigate(id === 'all' ? '/clientes' : `/clientes?lista=${id}`, { replace: location.pathname === '/clientes' })
    onClose()
  }

  const sharedProps = {
    user, logout, filter, counts, sections,
    loadingProjects,
    onNav: handleNav, onClose,
    navigate, location,
  }

  return (
    <>
      {/* ── Desktop sidebar ─────────────────────────────── */}
      <aside className={`hidden lg:flex flex-col ${collapsed ? 'w-14' : 'w-60'} shrink-0 sticky top-0 h-screen border-r border-rl-border bg-rl-surface overflow-y-auto scroll-hide shadow-[1px_0_0_rgb(var(--rl-border))] transition-[width] duration-200`}>
        <SidebarContent {...sharedProps} collapsed={collapsed} onToggleCollapse={() => setCollapsed((c) => !c)} />
      </aside>

      {/* ── Mobile overlay ──────────────────────────────── */}
      {open && (
        <div className="lg:hidden">
          <Modal tipo="gaveta" onClose={onClose} aria-label={t('sidebar.navegacao')} className="!w-60 !bg-rl-surface scroll-hide">
            <SidebarContent {...sharedProps} />
          </Modal>
        </div>
      )}
    </>
  )
}
