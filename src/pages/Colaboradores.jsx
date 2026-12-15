import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { ArrowLeft, Menu, RefreshCw } from 'lucide-react'
import { useI18n } from '../i18n'
import { useColaboradores } from '../hooks/useColaboradores'
import { fmtLonga } from '../lib/atividadesCarga'
import { PERIODOS, SEM_SQUAD } from '../lib/colaboradores'
import { Esqueleto, FiltroSquad } from '../components/Colaboradores/pecas'
import VisaoTime from '../components/Colaboradores/VisaoTime'
import PerfilColaborador from '../components/Colaboradores/PerfilColaborador'
import VisoesInicial from '../components/Inicial/VisoesInicial'

// ─────────────────────────────────────────────────────────────────────────────
// Colaboradores: uma das visualizações da página Inicial (a outra é Resultados, em `/`; o
// seletor é o VisoesInicial e a sidebar mantém "Inicial" aceso aqui). Mostra a carga de cada
// pessoa e do time, a daily (em atraso, hoje e próximos, por cliente) e a produtividade.
// `/colaboradores` é a visão do time; `/colaboradores/:id` é o perfil de uma pessoa.
// Dados em src/hooks/useColaboradores.js, regras em src/lib/colaboradores.js.
// ─────────────────────────────────────────────────────────────────────────────

const CHAVE_DIAS = 'colaboradores.dias'
function lerDias() {
  try { const n = Number(localStorage.getItem(CHAVE_DIAS)); return PERIODOS.includes(n) ? n : 7 } catch { return 7 }
}

const CHAVE_SQUAD = 'colaboradores.squad'
function lerSquad() {
  try { return localStorage.getItem(CHAVE_SQUAD) || '' } catch { return '' }
}

export default function Colaboradores() {
  const { openSidebar } = useOutletContext() || {}
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { id } = useParams()
  const { t, locale } = useI18n()
  // Filtro por squad: lembrado por navegador, vale para a visão do time e para a daily.
  const [squadEscolhido, setSquadState] = useState(lerSquad)
  const setSquad = useCallback((v) => {
    setSquadState(v)
    try { localStorage.setItem(CHAVE_SQUAD, v) } catch { /* sem espaço: vale só nesta visita */ }
  }, [])
  const painel = useColaboradores({ squad: squadEscolhido })
  const { pessoas, todas, squad, squads, temSemSquad, loading, error, atualizadoEm, hoje, pronto, recarregar } = painel
  const nomeSquad = squad === SEM_SQUAD ? null : squads.find((s) => s.id === squad)?.name
  const filtroSquad = <FiltroSquad squads={squads} temSemSquad={temSemSquad} valor={squad} onChange={setSquad} t={t} />

  const [dias, setDiasState] = useState(lerDias)
  const setDias = useCallback((n) => {
    setDiasState(n)
    try { localStorage.setItem(CHAVE_DIAS, String(n)) } catch { /* sem espaço: vale só nesta visita */ }
  }, [])

  // No harness DEV a página mora em /dev/colaboradores.
  const base = import.meta.env.DEV && pathname.startsWith('/dev/') ? '/dev/colaboradores' : '/colaboradores'
  const abrir = useCallback((pid) => navigate(`${base}/${pid}`), [navigate, base])
  const voltar = useCallback(() => navigate(base), [navigate, base])

  // Ordem da daily: alfabética (não muda no meio da reunião), com o perfil "Cliente" por último.
  // Segue o filtro de squad; abrir alguém de fora do squad filtrado anda pelo time inteiro.
  const naOrdem = (lista) => [...lista.filter((p) => !p.externo), ...lista.filter((p) => p.externo)]
  const pessoa = id ? todas.find((p) => p.id === id) || null : null
  const ordem = useMemo(() => naOrdem(pessoa && !pessoas.some((p) => p.id === pessoa.id) ? todas : pessoas), [pessoa, pessoas, todas])

  // ← → passam para a pessoa anterior / próxima; Esc volta para o time.
  useEffect(() => {
    if (!pessoa) return undefined
    const tecla = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const el = document.activeElement
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      const i = ordem.findIndex((p) => p.id === pessoa.id)
      if (e.key === 'ArrowRight') abrir(ordem[(i + 1) % ordem.length].id)
      else if (e.key === 'ArrowLeft') abrir(ordem[(i - 1 + ordem.length) % ordem.length].id)
      else if (e.key === 'Escape') voltar()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [pessoa, ordem, abrir, voltar])

  // Trocar de pessoa (ou voltar ao time) começa do alto da página.
  const topo = useRef(null)
  useEffect(() => { topo.current?.scrollIntoView({ block: 'start' }) }, [id])

  const hora = atualizadoEm ? atualizadoEm.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : null

  return (
    <div
      ref={topo}
      className="flex-1 min-w-0 flex flex-col overflow-x-clip bg-[#020027] text-white"
      style={{ backgroundImage: 'radial-gradient(1100px 520px at 12% -8%, rgba(42,37,240,0.38), transparent 62%), radial-gradient(900px 480px at 100% 0%, rgba(53,49,254,0.16), transparent 60%)' }}
    >
      {/* Top bar mobile */}
      <div className="lg:hidden sticky top-0 z-40 flex items-center gap-3 px-4 h-14 border-b border-white/10 bg-[#020027]/90 backdrop-blur-xl">
        <button onClick={openSidebar} aria-label={t('colaboradores.abrirMenu')} className="p-2 rounded-lg text-indigo-100/70 hover:text-white hover:bg-white/10 transition-all">
          <Menu className="w-5 h-5" />
        </button>
        <span className="font-semibold text-sm truncate">{pessoa ? pessoa.nome : t('inicial.titulo')}</span>
      </div>

      <div className="relative flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
        <div className="mx-auto max-w-[1500px]">
          {!id && (
            <header className="flex flex-wrap items-end justify-between gap-4 mb-6">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-indigo-200/70">{t('inicial.rotulo')}</p>
                <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">{t('inicial.titulo')}</h1>
                <div className="mt-3"><VisoesInicial atual="colaboradores" /></div>
                <p className="mt-2.5 text-xs text-indigo-100/60">
                  <span className="first-letter:uppercase inline-block">{fmtLonga(hoje)}</span>
                  {hora && <> · {t('colaboradores.atualizadoAs', { hora })}</>}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {filtroSquad}
                <button
                  type="button" onClick={recarregar} disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/15 hover:border-white/25 transition disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  {t('colaboradores.atualizar')}
                </button>
              </div>
            </header>
          )}

          {squad && pronto && !id && (
            <p className="-mt-2 mb-5 text-xs leading-relaxed text-indigo-100/70">
              {nomeSquad ? t('colaboradores.squad.nota', { squad: nomeSquad }) : t('colaboradores.squad.notaSem')}
            </p>
          )}

          {error && (
            <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-100">
              <span>{t('colaboradores.erro', { msg: error })}</span>
              <button type="button" onClick={recarregar} className="rounded-full border border-red-300/40 px-3 py-1 text-xs font-medium hover:bg-red-500/20 transition">{t('colaboradores.tentarDeNovo')}</button>
            </div>
          )}

          {!pronto && !error ? (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((k) => <Esqueleto key={k} className="h-56" />)}</div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((k) => <Esqueleto key={k} className="h-64" />)}</div>
            </div>
          ) : id && !pessoa ? (
            <div className="rounded-[28px] border border-white/10 bg-white/[.06] px-6 py-10 text-center">
              <p className="text-sm text-indigo-100/80">{t('colaboradores.naoEncontrado')}</p>
              <button type="button" onClick={voltar} className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/15 transition">
                <ArrowLeft className="w-3.5 h-3.5" />
                {t('colaboradores.titulo')}
              </button>
            </div>
          ) : pessoa ? (
            <PerfilColaborador key={pessoa.id} painel={painel} pessoa={pessoa} ordem={ordem} dias={dias} setDias={setDias} onVoltar={voltar} onIr={abrir} filtroSquad={filtroSquad} />
          ) : pronto ? (
            <VisaoTime painel={painel} dias={dias} setDias={setDias} onAbrir={abrir} />
          ) : null}
        </div>
      </div>
    </div>
  )
}
