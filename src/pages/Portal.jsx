// Portal do cliente / parceiro: /portal/:projectId
// Sem login Supabase. O visitante digita a senha da chave (ver módulo
// Compartilhamento), api/portal.js emite um token de sessão e devolve só os
// módulos liberados. Tudo aqui é somente leitura.
import { useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import {
  Lock, Loader2, AlertTriangle, Eye, EyeOff, LogOut, Menu, X,
  ClipboardList, Compass, Package, Users, Zap, BarChart3, CalendarDays, Megaphone,
  LayoutTemplate, Search, FlaskConical, Map, Activity, Star, NotebookPen, Link2, Paperclip,
  CheckSquare, Sparkles, Home, LineChart, ListTodo, Mic, ListChecks, Puzzle, Wrench, ClipboardCheck,
} from 'lucide-react'
import {
  PORTAL_MODULES, portalLogin, portalData, getPortalSession, setPortalSession, centralNivel,
} from '../lib/portal'
import PortalModule from '../components/Portal/PortalModule'
import PortalDashboard from '../components/Portal/PortalDashboard'
import PortalCentral from '../components/Portal/PortalCentral'
import PortalSolicitacoes from '../components/Portal/PortalSolicitacoes'
import PortalInicio from '../components/Portal/PortalInicio'
import { usePortalCentral, usePortalPedidos, usePortalDash } from '../hooks/usePortalDados'
import { useI18n } from '../i18n'
import Modal from '../components/UI/Modal'

// Nome do módulo na tela: o `label` de portalModules.js fica em pt (a API importa).
// Módulo sem chave no dicionário mostra o `label` do arquivo.
const rotuloModulo = (t, m) => {
  const chave = `compartilhamento.modulos.${m.id}`
  const v = t(chave)
  return v === chave ? m.label : v
}

const ICONS = {
  inicio: Home, dashboard: LineChart, otimizacoes: Wrench, tarefas: ClipboardCheck, solicitacoes: ListTodo,
  dados: ClipboardList, kickoff: Compass, produtos: Package, icp: Users, oferta: Zap,
  roi: BarChart3, campaign: CalendarDays, debriefing: Megaphone, lpcentral: LayoutTemplate,
  landingpage: LayoutTemplate, googleads: Search, metalab: FlaskConical, estrategiav2: Map,
  resultados: Activity, nps: Star, atas: NotebookPen, links: Link2, anexos: Paperclip,
  aprovacao: CheckSquare, criativos: Sparkles, calls: Mic, metodologia: ListChecks, extensao: Puzzle,
}

// Menu em seções: o dia a dia primeiro, o material de estratégia depois.
const DIA_A_DIA = ['inicio', 'dashboard', 'otimizacoes', 'tarefas', 'debriefing', 'solicitacoes', 'resultados', 'criativos', 'calls', 'metodologia', 'extensao']
const TITULOS = {
  inicio: 'Início',
  dashboard: 'Dashboard de tráfego',
  debriefing: 'Central de anúncios',
  solicitacoes: 'Solicitações',
}
const SUBTITULOS = {
  dashboard: 'Os números das suas campanhas, atualizados de hora em hora.',
  debriefing: 'Roteiros, imagens e vídeos para você aprovar, mês a mês.',
  solicitacoes: 'Peça ao time e acompanhe cada pedido até ficar pronto.',
}

function Shell({ children }) {
  const { t } = useI18n()
  return (
    <div className="min-h-screen bg-gradient-dark flex items-center justify-center px-4 relative overflow-hidden">
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-rl-purple/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-rl-blue/10 rounded-full blur-3xl pointer-events-none" />
      <div className="relative z-10 w-full max-w-md animate-slide-up">
        <div className="text-center mb-8">
          <img src="/verta/logo-vertical.png" alt={t('portal.logoAlt')} className="h-24 w-auto mx-auto mb-3 object-contain dark:hidden" />
          <img src="/verta/logo-branca.png" alt={t('portal.logoAlt')} className="h-9 w-auto mx-auto mb-5 object-contain hidden dark:block" />
          <p className="text-rl-muted text-sm">{t('portal.subtitulo')}</p>
        </div>
        <div className="glass-card p-8">{children}</div>
      </div>
    </div>
  )
}

function LoginScreen({ projectId, onLogged }) {
  const { t } = useI18n()
  const [password, setPassword] = useState('')
  const [show, setShow]         = useState(false)
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState(null)

  async function submit(e) {
    e.preventDefault()
    if (!password) return
    setLoading(true); setError(null)
    try {
      const res = await portalLogin(projectId, password)
      setPortalSession(projectId, res.token)
      onLogged(res.token)
    } catch (err) {
      setError(err.status === 429
        ? t('portal.erroMuitasTentativas')
        : err.status === 404 ? t('portal.erroIndisponivel')
        : t('portal.erroSenha'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Shell>
      <div className="flex items-center gap-3 mb-5">
        <div className="w-10 h-10 rounded-xl bg-rl-purple/10 flex items-center justify-center shrink-0">
          <Lock className="w-5 h-5 text-rl-purple" />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-rl-text">{t('portal.acessoRestrito')}</h1>
          <p className="text-xs text-rl-muted">{t('portal.digiteSenha')}</p>
        </div>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label-field">{t('portal.senha')}</label>
          <div className="relative">
            <input
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field w-full pr-10"
              autoFocus
              autoComplete="current-password"
            />
            <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-rl-muted hover:text-rl-text" aria-label={show ? t('portal.ocultarSenha') : t('portal.mostrarSenha')}>
              {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>
        {error && (
          <p className="flex items-center gap-2 text-sm text-rl-red"><AlertTriangle className="w-4 h-4 shrink-0" />{error}</p>
        )}
        <button type="submit" disabled={loading || !password} className="btn-primary btn-lg w-full">
          {loading && <Loader2 className="w-4 h-4 animate-spin" />} {t('portal.entrar')}
        </button>
      </form>
    </Shell>
  )
}

function NavItem({ m, active, onPick, badge }) {
  const { t } = useI18n()
  const Icon = ICONS[m.id] || ClipboardList
  const isActive = m.id === active
  return (
    <button
      onClick={() => onPick(m.id)}
      aria-current={isActive ? 'page' : undefined}
      className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
        isActive ? 'bg-rl-fill text-white shadow-sm' : 'text-rl-subtle hover:bg-rl-bg hover:text-rl-text'
      }`}
    >
      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-rl-cyan'}`} />
      <span className="truncate flex-1 text-left">{rotuloModulo(t, m)}</span>
      {badge > 0 && <span className={`text-2xs font-bold tabular-nums px-1.5 min-w-[20px] h-5 rounded-full inline-flex items-center justify-center ${isActive ? 'bg-white/25 text-white' : 'bg-rl-gold-fill text-white'}`}>{badge}</span>}
    </button>
  )
}

function NavList({ modules, active, onPick, badges = {} }) {
  const dia = modules.filter((m) => DIA_A_DIA.includes(m.id))
  const resto = modules.filter((m) => !DIA_A_DIA.includes(m.id))
  return (
    <>
      {dia.map((m) => <NavItem key={m.id} m={m} active={active} onPick={onPick} badge={badges[m.id]} />)}
      {resto.length > 0 && (
        <>
          {dia.length > 0 && <p className="px-3 pt-4 pb-1.5 text-2xs font-bold uppercase tracking-[0.12em] text-rl-muted">Sua estratégia</p>}
          {resto.map((m) => <NavItem key={m.id} m={m} active={active} onPick={onPick} badge={badges[m.id]} />)}
        </>
      )}
    </>
  )
}

export default function Portal() {
  const { projectId } = useParams()
  const { t } = useI18n()
  const [token, setToken]     = useState(() => getPortalSession(projectId))
  const [data, setData]       = useState(null)
  const [loading, setLoading] = useState(!!token)
  const [error, setError]     = useState(null)
  const [params, setParams]   = useSearchParams()
  const active = params.get('aba')
  const setActive = (id) => setParams((p) => { const n = new URLSearchParams(p); if (id) n.set('aba', id); else n.delete('aba'); return n }, { replace: !active })
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    if (!token) { setLoading(false); return }
    let cancelled = false
    setLoading(true)
    portalData(projectId, token)
      .then((d) => { if (!cancelled) { setData(d); setError(null) } })
      .catch((err) => {
        if (cancelled) return
        if (err.status === 401 || err.status === 403) { setPortalSession(projectId, null); setToken(null); setData(null) }
        else setError(err.message)
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [projectId, token])

  // A Central de anúncios do portal já tem a aprovação dentro: a chave antiga que só liberava
  // "Aprovação de anúncios e LPs" ganha a Central no lugar, e as duas nunca aparecem juntas.
  const perms = data?.permissions || {}
  const nivelCentral = centralNivel(perms)
  const modules = useMemo(() => {
    const lista = PORTAL_MODULES
      .filter((m) => m.id !== 'aprovacao' && (m.id === 'debriefing' ? nivelCentral : perms[m.id]))
      .map((m) => ({ ...m, label: TITULOS[m.id] || m.label }))
    const temDiaADia = lista.some((m) => ['dashboard', 'debriefing', 'solicitacoes'].includes(m.id))
    return temDiaADia ? [{ id: 'inicio', label: TITULOS.inicio }, ...lista] : lista
  }, [data]) // eslint-disable-line react-hooks/exhaustive-deps

  const central = usePortalCentral(projectId, token, !!data && !!nivelCentral)
  const pedidos = usePortalPedidos(projectId, token, !!data && !!perms.solicitacoes)
  // Linhas do dashboard para "O que mudou" e para o Meta × Google dos Resultados: usam o link de
  // leitura das contas, que só vem com o Dashboard ou com "O que mudou" liberados na chave.
  const contasDash = data?.modules?.dashboard?.contas || data?.modules?.otimizacoes?.contas
  const dash = usePortalDash(contasDash, projectId, ['otimizacoes', 'resultados'].includes(active))
  const badges = useMemo(() => ({
    debriefing: central.itens.filter((i) => i.status === 'pendente').length,
  }), [central.itens])

  useEffect(() => {
    if (modules.length && !modules.some((m) => m.id === active)) setParams((p) => { const n = new URLSearchParams(p); n.set('aba', modules[0].id); return n }, { replace: true })
  }, [modules, active, setParams])
  useEffect(() => { window.scrollTo({ top: 0 }) }, [active])

  useEffect(() => {
    document.title = data?.company ? t('portal.tituloAbaEmpresa', { empresa: data.company }) : t('portal.tituloAba')
  }, [data, t])

  function logout() {
    setPortalSession(projectId, null)
    setToken(null); setData(null); setParams({}, { replace: true })
  }

  if (!token) return <LoginScreen projectId={projectId} onLogged={setToken} />

  if (loading) {
    return (
      <Shell>
        <div className="flex items-center justify-center gap-2 text-sm text-rl-muted py-6">
          <Loader2 className="w-4 h-4 animate-spin" /> {t('portal.carregando')}
        </div>
      </Shell>
    )
  }

  if (error || !data) {
    return (
      <Shell>
        <p className="flex items-center gap-2 text-sm text-rl-red"><AlertTriangle className="w-4 h-4 shrink-0" />{error || t('portal.erroCarregar')}</p>
        <button onClick={logout} className="btn-secondary btn-lg w-full mt-4">{t('portal.voltar')}</button>
      </Shell>
    )
  }

  const current = modules.find((m) => m.id === active)

  return (
    <div className="min-h-screen bg-rl-bg text-rl-text">
      <header className="sticky top-0 z-40 bg-rl-card/90 backdrop-blur border-b border-rl-border">
        <div className="max-w-7xl mx-auto px-4 h-14 flex items-center gap-3">
          <button onClick={() => setMenuOpen(true)} className="lg:hidden p-2 -ml-2 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface" aria-label={t('portal.abrirMenu')}>
            <Menu className="w-5 h-5" />
          </button>
          <img src="/verta/logo-azul.png" alt="Verta" className="h-7 w-auto object-contain dark:hidden" />
          <img src="/verta/logo-branca.png" alt="Verta" className="h-7 w-auto object-contain hidden dark:block" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-rl-text truncate">{data.company}</p>
            <p className="text-2xs text-rl-muted truncate">{t('portal.portalDe', { rotulo: data.label })}</p>
          </div>
          <button onClick={logout} className="p-2 rounded-lg text-rl-muted hover:text-rl-red hover:bg-rl-red/10" title={t('portal.sair')}>
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col lg:flex-row gap-4">
        <aside className="hidden lg:block w-64 shrink-0">
          <div className="glass-card p-2 sticky top-20"><NavList modules={modules} active={active} onPick={setActive} badges={badges} /></div>
        </aside>

        {menuOpen && (
          <div className="lg:hidden">
            <Modal tipo="gaveta" onClose={() => setMenuOpen(false)} aria-label={t('portal.modulos')}>
              <div className="flex items-center justify-between px-4 py-3 border-b border-rl-border">
                <span className="text-sm font-semibold text-rl-text">{t('portal.modulos')}</span>
                <button onClick={() => setMenuOpen(false)} className="p-1.5 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface" aria-label={t('portal.fecharMenu')}><X className="w-4 h-4" /></button>
              </div>
              <div className="p-2"><NavList modules={modules} active={active} onPick={(id) => { setActive(id); setMenuOpen(false) }} badges={badges} /></div>
            </Modal>
          </div>
        )}

        <main className="flex-1 min-w-0">
          {!current ? (
            <div className="glass-card p-8 text-center text-sm text-rl-muted">{t('portal.nenhumModulo')}</div>
          ) : ['inicio', 'dashboard', 'debriefing', 'solicitacoes'].includes(current.id) ? (
            <div className="space-y-4">
              {current.id !== 'inicio' && (
                <div className="px-1">
                  <h2 className="text-lg font-bold text-rl-text">{rotuloModulo(t, current)}</h2>
                  {SUBTITULOS[current.id] && <p className="text-sm text-rl-muted">{SUBTITULOS[current.id]}</p>}
                </div>
              )}
              {current.id === 'inicio' && (
                <PortalInicio
                  company={data.company}
                  dashboard={perms.dashboard ? data.modules?.dashboard : null}
                  central={nivelCentral ? central : null}
                  podeAprovar={nivelCentral === 'edit'}
                  pedidos={perms.solicitacoes ? pedidos : null}
                  onIr={setActive}
                />
              )}
              {current.id === 'dashboard' && <PortalDashboard data={data.modules?.dashboard} />}
              {current.id === 'debriefing' && <PortalCentral projectId={projectId} token={token} level={nivelCentral} central={central} />}
              {current.id === 'solicitacoes' && <PortalSolicitacoes projectId={projectId} token={token} pedidosEstado={pedidos} />}
            </div>
          ) : (
            <PortalModule key={current.id} moduleId={current.id} label={rotuloModulo(t, current)} data={data.modules?.[current.id]} modules={data.modules} dash={contasDash?.length ? dash : null} project={data.project} projectId={projectId} token={token} level={data.permissions?.[current.id]} />
          )}
        </main>
      </div>
    </div>
  )
}
