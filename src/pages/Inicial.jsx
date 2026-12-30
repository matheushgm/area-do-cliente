import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import {
  Menu, RefreshCw, TrendingUp, TrendingDown, Gauge, Bot, ArrowUpRight,
  ZapOff, Rocket, History, AlertTriangle, User, Palette, MousePointerClick, Loader2, Activity, ArrowDownRight, ArrowRight,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n'
import { useInicial } from '../hooks/useInicial'
import { useDashboardData } from '../hooks/useDashboardData'
import { useSugestoesGlobais } from '../hooks/useSugestoesGlobais'
import { separarItens } from '../lib/otimizacoesTela'
import { cliente as pathCliente } from '../routes/paths'
import VisoesInicial from '../components/Inicial/VisoesInicial'
import { BOTAO_NAVY, CARTAO, COR, FRACO, FUNDO, LINHA, Esqueleto, InfoRegra, Segmento } from '../components/Inicial/bento'
import { fmtCurrency } from '../lib/utils'
import {
  somaDias, mapaDeContas, linhasValidas, fundoSemConversao, janelaCpl, cplPorProjeto,
  acimaDoCpl, escalaveis, MIN_CONV_ESCALA, orcamentoVigente, paceDosProjetos, DIAS_PARADA,
  abaixoDoPace, acimaDoPace, PACE_MIN, PACE_MAX, alteracoes,
  precisamDeCriativo, MOTIVOS_CRIATIVO, tendencia3d, landingPagesAbaixo, TAXA_LP_MIN, MIN_VISITAS_LP,
} from '../lib/inicial'

// ─────────────────────────────────────────────────────────────────────────────
// Inicial: a página de entrada da operação. Seis blocos num bento escuro (visual
// da referência "cool-dashboard" do Banco de referências): fundo sem conversão,
// acima do CPL alvo, podem escalar, alterações nas contas e pace do orçamento
// (abaixo e acima). As regras estão em src/lib/inicial.js.
// ─────────────────────────────────────────────────────────────────────────────

const LOGO_CANAL = { meta: '/dash-teste/vendor/logos/meta.svg', google: '/dash-teste/vendor/logos/google-ads.svg' }
const NOME_CANAL = { meta: 'Meta Ads', google: 'Google Ads' }

function CanalLogo({ canal, className = 'w-4 h-4' }) {
  if (!LOGO_CANAL[canal]) return null
  return <img src={LOGO_CANAL[canal]} alt={NOME_CANAL[canal]} title={NOME_CANAL[canal]} className={`${className} shrink-0`} />
}

const pct = (r) => `${Math.round(r * 100)}%`

// ─── Peças do bento ─────────────────────────────────────────────────────────
// `tom`: 'vermelho' | 'verde' | 'azul' | 'amarelo' | 'neutro'. Os cartões coloridos usam texto
// branco (navy, no amarelo) e linhas translúcidas; `sobre` é o das peças de Inicial/bento.
const NA_COR = {
  sobre: 'cor', chip: 'bg-white/15 border-white/25', eyebrow: 'text-white/85', sub: 'text-white/85',
  linha: 'bg-white/10 hover:bg-white/[.16] border-white/10', fraco: 'text-white/80', tracejado: 'border-white/20',
}
const TONS = {
  vermelho: { ...NA_COR, card: COR.vermelho },
  verde: { ...NA_COR, card: COR.verde },
  azul: { ...NA_COR, card: COR.azul },
  amarelo: {
    sobre: 'amarelo', card: COR.amarelo, chip: 'bg-rl-navy/10 border-rl-navy/15', eyebrow: 'text-rl-navy/75', sub: 'text-rl-navy/75',
    linha: 'bg-rl-navy/[.07] hover:bg-rl-navy/[.12] border-rl-navy/10', fraco: 'text-rl-navy/75', tracejado: 'border-rl-navy/20',
  },
  neutro: {
    sobre: 'claro', card: CARTAO, chip: 'bg-rl-surface border-rl-border text-rl-subtle', eyebrow: FRACO, sub: FRACO,
    linha: LINHA, fraco: FRACO, tracejado: 'border-rl-border',
  },
}

// Cor de destaque dos cartões neutros: o ícone e o rótulo ganham a cor do assunto do bloco.
const ACENTOS = {
  vermelho: { chip: 'bg-rl-red/10 border-rl-red/20 text-rl-red', rotulo: 'text-rl-red' },
  azul: { chip: 'bg-rl-purple/10 border-rl-purple/20 text-rl-purple', rotulo: 'text-rl-purple' },
  ceu: { chip: 'bg-rl-cyan/10 border-rl-cyan/20 text-rl-cyan', rotulo: 'text-rl-cyan' },
  verde: { chip: 'bg-rl-green/10 border-rl-green/20 text-rl-green', rotulo: 'text-rl-green' },
  laranja: { chip: 'bg-rl-gold/10 border-rl-gold/20 text-rl-gold', rotulo: 'text-rl-gold' },
}

function Bloco({ tom, Icon, rotulo, numero, unidade, descricao, controle, children, info, acento, className = '' }) {
  const c = TONS[tom]
  const a = tom === 'neutro' && acento ? ACENTOS[acento] : null
  return (
    <section
      className={`relative flex flex-col min-w-0 rounded-2xl p-5 sm:p-6 min-h-0 ${c.card} ${className}`}
    >
      <div className="relative flex flex-col flex-1 min-h-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <span className={`grid place-items-center w-10 h-10 rounded-full border ${a ? a.chip : c.chip}`}>
            <Icon className="w-[18px] h-[18px]" />
          </span>
          {controle}
        </div>
        <div className="mt-6 flex items-center gap-2">
          <p className={`text-2xs font-semibold uppercase tracking-[0.14em] ${a ? a.rotulo : c.eyebrow}`}>{rotulo}</p>
          {info}
        </div>
        {numero != null && (
          <p className="mt-1 flex items-baseline gap-2">
            <span className="text-4xl font-semibold tracking-tight tabular-nums">{numero}</span>
            {unidade && <span className={`text-sm ${c.sub}`}>{unidade}</span>}
          </p>
        )}
        {descricao && <p className={`mt-1.5 text-xs leading-relaxed ${c.sub}`}>{descricao}</p>}
        <div className="mt-4 flex-1 min-h-0">{children}</div>
      </div>
    </section>
  )
}

function Lista({ tom, vazio, itens, render, max = 'max-h-[340px]' }) {
  const c = TONS[tom]
  if (!itens.length) {
    return <p className={`rounded-2xl border border-dashed px-4 py-6 text-center text-xs ${c.fraco} ${c.tracejado}`}>{vazio}</p>
  }
  return <ul className={`space-y-1.5 overflow-y-auto pr-1 -mr-1 ${max} inicial-scroll`}>{itens.map(render)}</ul>
}

// ─── Página ─────────────────────────────────────────────────────────────────
export default function Inicial() {
  const { openSidebar } = useOutletContext() || {}
  const navigate = useNavigate()
  const { projects, squads, user } = useApp()
  const { t, locale } = useI18n()
  const { loading, error, dados, atualizadoEm, recarregar } = useInicial()

  const [diasFundo, setDiasFundo] = useState(3)
  const [janela, setJanela] = useState('7d')
  const [janelaLp, setJanelaLp] = useState('14d')
  const [filtroTend, setFiltroTend] = useState('todas')
  const [quemAlt, setQuemAlt] = useState('agentes')
  const [periodoAlt, setPeriodoAlt] = useState(7)
  const [limiteAlt, setLimiteAlt] = useState(50)
  const [squad, setSquadBruto] = useState(() => { try { return localStorage.getItem('inicial.squad') || 'todos' } catch { return 'todos' } })
  const setSquad = (v) => { setSquadBruto(v); try { localStorage.setItem('inicial.squad', v) } catch { /* noop */ } }

  const dataCurta = (iso) => iso ? new Date(iso + 'T12:00:00').toLocaleDateString(locale, { day: '2-digit', month: '2-digit' }) : ''
  const brl = (v, casas = 0) => fmtCurrency(v, casas)

  // Projetos: nome e churn (projeto em churn não entra em nenhum quadrante).
  const projetos = useMemo(() => {
    const m = new Map()
    for (const p of dados?.projetosDev || projects || []) m.set(p.id, { nome: p.company_name || p.companyName, churn: p.momento === 'churn', logo: p.logo_url, squad: p.squad || null })
    return m
  }, [projects, dados])

  // Quem não é admin vê só os clientes dos seus squads (os que vieram em `projects`).
  const restrito = !dados?.projetosDev && user?.role !== 'admin'

  // Filtro por squad (21/12/2026, pedido do Matheus): só os squads que têm cliente ativo na lista
  // de quem está logado (quem não é admin só vê os seus), mais "Sem squad" se houver cliente sem.
  const opcoesSquad = useMemo(() => {
    const ativos = [...projetos.values()].filter((p) => !p.churn)
    const comCliente = new Set(ativos.map((p) => p.squad).filter(Boolean))
    const lista = (dados?.squadsDev || squads || []).filter((sq) => comCliente.has(sq.id)).map((sq) => ({ v: sq.id, l: `${sq.emoji ? `${sq.emoji} ` : ''}${sq.name}` }))
    if (ativos.some((p) => !p.squad)) lista.push({ v: 'sem', l: t('inicial.squad.sem') })
    return lista
  }, [projetos, squads, dados, t])
  const squadAtivo = opcoesSquad.some((o) => o.v === squad) ? squad : 'todos'
  // Clientes que entram nos blocos: todos os da lista, ou só os do squad escolhido.
  const doSquad = useMemo(() => {
    if (squadAtivo === 'todos') return projetos
    const m = new Map()
    for (const [id, p] of projetos) if (squadAtivo === 'sem' ? !p.squad : p.squad === squadAtivo) m.set(id, p)
    return m
  }, [projetos, squadAtivo])
  const filtrado = restrito || squadAtivo !== 'todos'
  const visivel = useCallback((id) => !filtrado || doSquad.has(id), [filtrado, doSquad])

  const base = useMemo(() => {
    if (!dados) return null
    const contas = mapaDeContas(dados.contas)
    const linhas = linhasValidas(dados.linhas, contas, doSquad, { restrito: filtrado })
    const metas = new Map(dados.metas.filter((m) => Number(m.cpl_target) > 0).map((m) => [m.project_id, Number(m.cpl_target)]))
    const ecommerce = new Set(dados.metas.filter((m) => m.funil === 'ecommerce').map((m) => m.project_id))
    const orcamentos = new Map()
    for (const [id, p] of doSquad) {
      if (p.churn) continue
      const o = orcamentoVigente({ plano: dados.planoDe.get(id), roi: dados.roiDe.get(id), hoje: dados.hoje })
      if (o) orcamentos.set(id, o)
    }
    const pace = paceDosProjetos(linhas, { hoje: dados.hoje, contas, orcamentos })
    const primeiroDia = dados.linhas.reduce((m, r) => (!m || r.day < m ? r.day : m), null)
    return { contas, linhas, metas, ecommerce, pace, paceDe: new Map(pace.map((p) => [p.projectId, p])), primeiroDia }
  }, [dados, doSquad, filtrado])

  const fundo = useMemo(() => base ? fundoSemConversao(base.linhas, { dias: diasFundo, hoje: dados.hoje, contas: base.contas }) : [], [base, diasFundo, dados])
  const jan = useMemo(() => dados ? janelaCpl(janela, dados.hoje) : null, [janela, dados])
  const cpl = useMemo(() => base ? cplPorProjeto(base.linhas, { ...jan, contas: base.contas, metas: base.metas }) : [], [base, jan])
  const acima = useMemo(() => acimaDoCpl(cpl), [cpl])
  const escala = useMemo(() => escalaveis(cpl), [cpl])
  const tend = useMemo(() => base ? tendencia3d(base.linhas, { hoje: dados.hoje, contas: base.contas, metas: base.metas }) : [], [base, dados])
  const tendFiltrada = useMemo(() => (filtroTend === 'todas' ? tend : tend.filter((x) => x.tendencia === filtroTend)), [tend, filtroTend])
  const janLp = useMemo(() => dados ? janelaCpl(janelaLp, dados.hoje) : null, [janelaLp, dados])
  const lps = useMemo(() => base ? landingPagesAbaixo(base.linhas, { ...janLp, contas: base.contas, ecommerce: base.ecommerce }) : [], [base, janLp])
  const churnSet = useMemo(() => new Set([...projetos].filter(([, p]) => p.churn).map(([id]) => id)), [projetos])
  const paceAbaixo = useMemo(() => base ? abaixoDoPace(base.pace) : [], [base])
  const paceAcima = useMemo(() => base ? acimaDoPace(base.pace) : [], [base])

  const alts = useMemo(() => {
    if (!dados) return []
    // Conta a partir da hora da leitura (não do relógio do render).
    const corte = (atualizadoEm?.getTime() ?? 0) - periodoAlt * 864e5
    const hojeInicio = new Date(dados.hoje + 'T00:00:00-03:00').getTime()
    return alteracoes(dados.sugestoes.filter((r) => visivel(r.project_id)))
      .filter((a) => (quemAlt === 'agentes' ? a.agente : true))
      .filter((a) => {
        const ts = new Date(a.quando).getTime()
        return periodoAlt === 0 ? ts >= hojeInicio : ts >= corte
      })
  }, [dados, quemAlt, periodoAlt, atualizadoEm, visivel])

  const nomeProjeto = (id) => projetos.get(id)?.nome
  const abrirCliente = (id) => id && navigate(pathCliente(id))
  const abrirDash = (conta, canal) => navigate(`/dashboard?cliente=${encodeURIComponent(conta)}&canal=${canal}`)

  // Ícone "i" de cada bloco: o que mostra, como calculamos e o que fazer, em linguagem de leigo.
  const ajuda = (bloco, tom, vars = {}) => (
    <InfoRegra
      sobre={TONS[tom].sobre}
      rotuloBotao={t('inicial.ajuda.botao')}
      titulo={t(`inicial.ajuda.${bloco}.titulo`)}
      itens={['mostra', 'calculo', 'fazer'].map((k) => ({ nome: t(`inicial.ajuda.${k}`), regra: t(`inicial.ajuda.${bloco}.${k}`, vars) }))}
    />
  )
  const comum = { t, nomeProjeto, abrirCliente, navigate }
  // Mesma conta da aba Aprovar da Central (sem as vencidas); chega com o bloco de criativos, que lê o motor.
  const [nCriticas, setNCriticas] = useState(0)
  const ontem = dados ? somaDias(dados.hoje, -1) : null
  const deFundo = dados ? somaDias(dados.hoje, -diasFundo) : null

  return (
    <div
      className={`flex-1 min-w-0 flex flex-col overflow-x-clip ${FUNDO.className}`}
      style={FUNDO.style}
    >
      {/* Top bar mobile */}
      <div className="lg:hidden sticky top-0 z-40 flex items-center gap-3 px-4 h-14 border-b border-white/10 bg-rl-navy/90 backdrop-blur-xl">
        <button onClick={openSidebar} aria-label={t('inicial.abrirMenu')} className="p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-all">
          <Menu className="w-5 h-5" />
        </button>
        <span className="font-semibold text-sm">{t('inicial.titulo')}</span>
      </div>

      <div
        className="relative flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8"
      >
        <div className="mx-auto max-w-[1500px]">
          {/* Cabeçalho */}
          <header className="flex flex-wrap items-end justify-between gap-4 mb-6">
            <div>
              <p className="text-2xs font-medium uppercase tracking-[0.14em] text-white/70">{t('inicial.rotulo')}</p>
              <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">{t('inicial.titulo')}</h1>
              <div className="mt-3"><VisoesInicial atual="resultados" /></div>
              {dados && (
                <p className="mt-2.5 text-xs text-white/70">
                  {t('inicial.dadosAte', { data: dataCurta(ontem) })}
                  {atualizadoEm && <> · {t('inicial.atualizadoAs', { hora: atualizadoEm.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) })}</>}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {opcoesSquad.length > 1 && (
                <Segmento
                  sobre="navy"
                  rotulo={t('inicial.squad.rotulo')}
                  valor={squadAtivo}
                  onChange={setSquad}
                  opcoes={[{ v: 'todos', l: t('inicial.squad.todos') }, ...opcoesSquad]}
                />
              )}
              <button
                type="button"
                onClick={recarregar}
                disabled={loading}
                className={BOTAO_NAVY}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                {t('inicial.atualizar')}
              </button>
            </div>
          </header>

          {error && (
            <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-white/20 bg-rl-red-fill px-4 py-3 text-sm text-white">
              <AlertTriangle className="w-4 h-4" />
              <span className="flex-1">{t('inicial.erro', { msg: error })}</span>
              <button onClick={recarregar} className="rounded-full bg-white/15 px-3 py-1 text-xs hover:bg-white/25">{t('inicial.tentarDeNovo')}</button>
            </div>
          )}

          {!dados ? (
            <div className="grid gap-4 lg:grid-cols-3">
              <Esqueleto className="h-[420px]" /><Esqueleto className="h-[420px]" /><Esqueleto className="h-[420px]" />
              <Esqueleto className="h-[360px] lg:col-span-3" />
              <Esqueleto className="h-[360px] lg:col-span-1" /><Esqueleto className="h-[360px] lg:col-span-2" />
            </div>
          ) : (
            <div className="space-y-4">
              {/* ── Linha 1: fundo sem conversão · acima do CPL · podem escalar ──
                  3 colunas só a partir de 1440 px: com a sidebar aberta, abaixo disso os nomes cortavam. */}
              <div className="grid gap-4 md:grid-cols-2 min-[1440px]:grid-cols-3">
                <Bloco
                  tom="vermelho"
                  Icon={ZapOff}
                  rotulo={t('inicial.fundo.rotulo')}
                  info={ajuda('fundo', 'vermelho', { dias: DIAS_PARADA })}
                  numero={fundo.length}
                  unidade={t('inicial.fundo.contas', { count: fundo.length })}
                  descricao={diasFundo === 1
                    ? t('inicial.fundo.descricao1', { ate: dataCurta(ontem) })
                    : t('inicial.fundo.descricao', { de: dataCurta(deFundo), ate: dataCurta(ontem) })}
                  controle={(
                    <Segmento
                      sobre="cor"
                      valor={diasFundo}
                      onChange={setDiasFundo}
                      opcoes={[{ v: 3, l: t('inicial.janelas.d3') }, { v: 2, l: t('inicial.janelas.d2') }, { v: 1, l: t('inicial.janelas.d1') }]}
                    />
                  )}
                >
                  <Lista
                    tom="vermelho"
                    vazio={t('inicial.fundo.vazio')}
                    itens={fundo}
                    render={(f) => {
                      const nomeCli = nomeProjeto(f.projectId)
                      return (
                        <li key={f.chave}>
                          <button
                            type="button"
                            onClick={() => abrirDash(f.conta, f.canal)}
                            title={t('inicial.fundo.abrirDash')}
                            className={`w-full text-left flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition ${f.parada ? 'bg-black/25 hover:bg-black/35 border-white/60 ring-1 ring-white/40' : TONS.vermelho.linha}`}
                          >
                            <span className="grid place-items-center w-7 h-7 rounded-full bg-white shrink-0"><CanalLogo canal={f.canal} className="w-3.5 h-3.5" /></span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-medium truncate">{nomeCli || f.conta}</span>
                              <span className="block text-2xs text-white/80 truncate">
                                {nomeCli && nomeCli !== f.conta ? `${f.conta} · ` : ''}
                                {f.campanhas[0]?.nome}
                                {f.campanhas.length > 1 && ` ${t('inicial.fundo.maisCampanhas', { n: f.campanhas.length - 1 })}`}
                              </span>
                            </span>
                            <span className="text-right shrink-0 max-w-[42%]">
                              {f.parada ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-white text-rl-red-fill px-2 py-0.5 text-2xs font-bold uppercase tracking-wide">
                                  <span className="w-1.5 h-1.5 rounded-full bg-rl-red-fill animate-pulse" aria-hidden="true" />
                                  {t('inicial.fundo.parou')}
                                </span>
                              ) : (
                                <span className="block text-sm font-semibold tabular-nums">{brl(f.gasto)}</span>
                              )}
                              {f.parada && (
                                <span className="block text-2xs text-white/90 truncate mt-0.5">
                                  {t('inicial.fundo.ultimoGasto', { data: dataCurta(f.ultimoGasto) })}
                                </span>
                              )}
                              <span className="block text-2xs text-white/80 truncate">
                                {f.ultimaConversao
                                  ? t('inicial.fundo.ultima', { data: dataCurta(f.ultimaConversao) })
                                  : t('inicial.fundo.nunca', { data: dataCurta(base.primeiroDia) })}
                              </span>
                            </span>
                          </button>
                        </li>
                      )
                    }}
                  />
                </Bloco>

                <Bloco
                  tom="neutro"
                  Icon={TrendingUp}
                  acento="vermelho"
                  rotulo={t('inicial.cpl.rotuloAcima')}
                  info={ajuda('acimaCpl', 'neutro')}
                  numero={acima.length}
                  unidade={t('inicial.cpl.clientes', { count: acima.length })}
                  descricao={t('inicial.cpl.descAcima', { de: dataCurta(jan.de), ate: dataCurta(jan.ate) })}
                  controle={<SeletorJanela tom="neutro" valor={janela} onChange={setJanela} t={t} />}
                >
                  <Lista
                    tom="neutro"
                    vazio={t('inicial.cpl.vazioAcima')}
                    itens={acima}
                    render={(p) => (
                      <li key={p.projectId}>
                        <button type="button" onClick={() => abrirCliente(p.projectId)} className={`w-full text-left flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition ${TONS.neutro.linha}`}>
                          <Canais canais={p.canais} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium truncate">{nomeProjeto(p.projectId) || '-'}</span>
                            <span className="block text-2xs text-rl-muted truncate">
                              {p.cpl != null
                                ? `${t('inicial.cpl.linha', { cpl: brl(p.cpl, 2), alvo: brl(p.alvo, 2) })} · ${t('inicial.cpl.detalhe', { conv: Math.round(p.conv), gasto: brl(p.gasto) })}`
                                : t('inicial.cpl.semConv', { gasto: brl(p.gasto) })}
                            </span>
                          </span>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-2xs font-semibold tabular-nums ${p.razao == null || p.razao >= 1.5 ? 'bg-rl-red/10 text-rl-red' : 'bg-rl-gold/10 text-rl-gold'}`}>
                            {p.razao == null ? '∞' : `+${Math.round((p.razao - 1) * 100)}%`}
                          </span>
                        </button>
                      </li>
                    )}
                  />
                </Bloco>

                <Bloco
                  className="md:col-span-2 min-[1440px]:col-span-1"
                  tom="verde"
                  Icon={Rocket}
                  rotulo={t('inicial.cpl.rotuloEscala')}
                  info={ajuda('escala', 'verde', { min: MIN_CONV_ESCALA })}
                  numero={escala.length}
                  unidade={t('inicial.cpl.clientes', { count: escala.length })}
                  descricao={t('inicial.cpl.descEscala', { min: MIN_CONV_ESCALA })}
                  controle={<SeletorJanela tom="verde" valor={janela} onChange={setJanela} t={t} />}
                >
                  <Lista
                    tom="verde"
                    vazio={t('inicial.cpl.vazioEscala')}
                    itens={escala}
                    render={(p) => {
                      const pc = base.paceDe.get(p.projectId)
                      return (
                        <li key={p.projectId}>
                          <button type="button" onClick={() => abrirCliente(p.projectId)} className={`w-full text-left flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition ${TONS.verde.linha}`}>
                            <Canais canais={p.canais} claro />
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-medium truncate">{nomeProjeto(p.projectId) || '-'}</span>
                              <span className="block text-2xs text-white/80 truncate">
                                {t('inicial.cpl.linha', { cpl: brl(p.cpl, 2), alvo: brl(p.alvo, 2) })} · {t('inicial.cpl.detalhe', { conv: Math.round(p.conv), gasto: brl(p.gasto) })}
                              </span>
                            </span>
                            <span className="shrink-0 flex flex-col items-end gap-1">
                              <span className="rounded-full bg-white/90 px-2 py-0.5 text-2xs font-semibold text-rl-green-fill tabular-nums">
                                −{Math.round((1 - p.razao) * 100)}%
                              </span>
                              {pc && <span className="text-2xs text-white/80 tabular-nums">{t('inicial.cpl.pace', { p: pct(pc.razao) })}</span>}
                            </span>
                          </button>
                        </li>
                      )
                    }}
                  />
                </Bloco>
              </div>

              {/* ── Linha 2: tendência dos últimos 3 dias (a mesma do Dashboard) ── */}
              <Bloco
                tom="neutro"
                Icon={Activity}
                acento="azul"
                  rotulo={t('inicial.tend.rotulo')}
                info={ajuda('tend', 'neutro')}
                numero={tendFiltrada.length}
                unidade={t('inicial.fundo.contas', { count: tendFiltrada.length })}
                descricao={t('inicial.tend.descricao', { de: dataCurta(somaDias(dados.hoje, -3)), ate: dataCurta(ontem) })}
                controle={(
                  <Segmento sobre="claro" valor={filtroTend} onChange={setFiltroTend}
                    opcoes={[
                      { v: 'todas', l: t('inicial.tend.todas') },
                      { v: 'queda', l: `${t('inicial.tend.queda')} ${tend.filter((x) => x.tendencia === 'queda').length}` },
                      { v: 'alta', l: `${t('inicial.tend.alta')} ${tend.filter((x) => x.tendencia === 'alta').length}` },
                    ]} />
                )}
              >
                <TabelaTendencia linhas={tendFiltrada} t={t} locale={locale} brl={brl} nomeProjeto={nomeProjeto} abrirDash={abrirDash} />
              </Bloco>

              {/* ── Linha 3: precisam de criativos · precisam de teste de LP ── */}
              <div className="grid gap-4 lg:grid-cols-2">
                {dados.criativosDev
                  ? <BlocoCriativos sugestoes={dados.criativosDev} loading={false} churn={churnSet} visivel={visivel} {...comum} />
                  : <CriativosAoVivo onCriticas={setNCriticas} churn={churnSet} visivel={visivel} {...comum} />}
                <Bloco
                  tom="neutro"
                  Icon={MousePointerClick}
                  acento="ceu"
                  rotulo={t('inicial.lp.rotulo')}
                  info={ajuda('lp', 'neutro', { p: TAXA_LP_MIN, min: MIN_VISITAS_LP })}
                  numero={lps.length}
                  unidade={t('inicial.fundo.contas', { count: lps.length })}
                  descricao={t('inicial.lp.descricao', { p: TAXA_LP_MIN, min: MIN_VISITAS_LP, de: dataCurta(janLp.de), ate: dataCurta(janLp.ate) })}
                  controle={<SeletorJanela tom="neutro" valor={janelaLp} onChange={setJanelaLp} t={t} />}
                >
                  <Lista
                    tom="neutro"
                    vazio={t('inicial.lp.vazio')}
                    itens={lps}
                    render={(l) => {
                      const nomeCli = nomeProjeto(l.projectId)
                      const pior = l.piores[0]
                      return (
                        <li key={l.chave}>
                          <button type="button" onClick={() => abrirDash(l.conta, l.canal)} title={t('inicial.fundo.abrirDash')}
                            className={`w-full text-left flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition ${TONS.neutro.linha}`}>
                            <span className="grid place-items-center w-7 h-7 rounded-full bg-white border border-rl-border shrink-0"><CanalLogo canal={l.canal} className="w-3.5 h-3.5" /></span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-medium truncate">{nomeCli || l.conta}</span>
                              <span className="block text-2xs text-rl-muted truncate">
                                {nomeCli && nomeCli !== l.conta ? `${l.conta} · ` : ''}
                                {t(l.canal === 'meta' ? 'inicial.lp.linhaMeta' : 'inicial.lp.linhaGoogle', { v: Math.round(l.visitas).toLocaleString(locale), c: Math.round(l.conv).toLocaleString(locale) })}
                                {pior && l.piores.length > 0 && ` · ${pior.nome}`}
                              </span>
                            </span>
                            <span className={`shrink-0 rounded-full px-2 py-0.5 text-2xs font-semibold tabular-nums ${l.taxa < TAXA_LP_MIN / 2 ? 'bg-rl-red/10 text-rl-red' : 'bg-rl-gold/10 text-rl-gold'}`}>
                              {l.taxa.toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%
                            </span>
                          </button>
                        </li>
                      )
                    }}
                  />
                </Bloco>
              </div>

              {/* ── Linha 4: alterações nas contas ── */}
              <Bloco
                tom="neutro"
                Icon={History}
                acento="verde"
                  rotulo={t('inicial.alteracoes.rotulo')}
                  info={ajuda('alteracoes', 'neutro')}
                numero={alts.length}
                unidade={t('inicial.alteracoes.unidade', { count: alts.length })}
                controle={(
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {nCriticas > 0 && (
                      <button
                        type="button"
                        onClick={() => navigate('/otimizacoes?aba=aprovar')}
                        className="inline-flex items-center gap-1 rounded-full border border-rl-gold/30 bg-rl-gold/10 px-2.5 py-1 text-2xs font-medium text-rl-gold hover:bg-rl-gold/20 transition"
                      >
                        <AlertTriangle className="w-3 h-3" />
                        {t('inicial.alteracoes.criticas', { count: nCriticas })}
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    )}
                    <Segmento sobre="claro" valor={quemAlt} onChange={(v) => { setQuemAlt(v); setLimiteAlt(50) }}
                      opcoes={[{ v: 'agentes', l: t('inicial.alteracoes.agentes') }, { v: 'todos', l: t('inicial.alteracoes.todos') }]} />
                    <Segmento sobre="claro" valor={periodoAlt} onChange={(v) => { setPeriodoAlt(v); setLimiteAlt(50) }}
                      opcoes={[{ v: 0, l: t('inicial.alteracoes.hoje') }, { v: 7, l: t('inicial.alteracoes.d7') }, { v: 30, l: t('inicial.alteracoes.d30') }]} />
                  </div>
                )}
              >
                {alts.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-rl-border px-4 py-6 text-center text-xs text-rl-muted">{t('inicial.alteracoes.vazio')}</p>
                ) : (
                  <div className="overflow-auto -mx-1 max-h-[460px] inicial-scroll">
                    <table className="w-full min-w-[860px] text-left text-13">
                      <thead className="sticky top-0 z-10 bg-rl-card">
                        <tr className="text-2xs uppercase tracking-[0.12em] text-rl-muted">
                          <th className="px-3 py-2 font-medium w-[110px]">{t('inicial.alteracoes.quando')}</th>
                          <th className="px-3 py-2 font-medium w-[190px]">{t('inicial.alteracoes.cliente')}</th>
                          <th className="px-3 py-2 font-medium w-[240px]">{t('inicial.alteracoes.onde')}</th>
                          <th className="px-3 py-2 font-medium">{t('inicial.alteracoes.feito')}</th>
                          <th className="px-3 py-2 font-medium w-[170px]">{t('inicial.alteracoes.quem')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rl-border">
                        {alts.slice(0, limiteAlt).map((a) => {
                          const quando = new Date(a.quando)
                          return (
                            <tr key={a.id} className="align-top hover:bg-rl-surface">
                              <td className="px-3 py-2.5 text-rl-muted tabular-nums whitespace-nowrap">
                                {quando.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' })}
                                <span className="text-rl-muted"> · {quando.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</span>
                              </td>
                              <td className="px-3 py-2.5">
                                <button type="button" onClick={() => abrirCliente(a.projectId)} className="text-left font-medium text-rl-text hover:underline underline-offset-2 line-clamp-1">
                                  {nomeProjeto(a.projectId) || a.conta || '-'}
                                </button>
                              </td>
                              <td className="px-3 py-2.5">
                                <span className="flex items-start gap-2 min-w-0">
                                  <CanalLogo canal={a.canal} className="w-3.5 h-3.5 mt-0.5" />
                                  <span className="min-w-0">
                                    <span className="block text-rl-subtle truncate max-w-[210px]" title={a.campanha || ''}>{a.campanha || a.conta || '-'}</span>
                                    {a.alvo && a.alvo !== a.campanha && <span className="block text-2xs text-rl-muted truncate max-w-[210px]" title={a.alvo}>{a.alvo}</span>}
                                  </span>
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-rl-subtle">
                                <ul className="space-y-0.5">
                                  {a.acoes.map((x, i) => <li key={i} className="leading-snug">{x}</li>)}
                                </ul>
                              </td>
                              <td className="px-3 py-2.5">
                                <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-2xs ${a.agente ? 'bg-rl-cyan/10 text-rl-cyan' : 'bg-rl-surface text-rl-subtle'}`}>
                                  {a.agente ? <Bot className="w-3 h-3" /> : <User className="w-3 h-3" />}
                                  <span className="truncate max-w-[130px]">{a.quem.replace(/\s*\(agente\)\s*/i, '') || '-'}</span>
                                </span>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                    {alts.length > limiteAlt && (
                      <div className="pt-3 text-center">
                        <button type="button" onClick={() => setLimiteAlt((l) => l + 100)} className="rounded-full border border-rl-border bg-rl-card px-3 py-1.5 text-xs text-rl-subtle hover:bg-rl-surface">
                          {t('inicial.alteracoes.mostrarMais', { n: alts.length - limiteAlt })}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </Bloco>

              {/* ── Linha 5: pace abaixo · pace acima ── */}
              <div className="grid gap-4 lg:grid-cols-2">
                <Bloco
                  tom="amarelo"
                  Icon={TrendingDown}
                  rotulo={t('inicial.pace.rotuloAbaixo')}
                  info={ajuda('paceAbaixo', 'amarelo', { p: pct(PACE_MIN) })}
                  numero={paceAbaixo.length}
                  unidade={t('inicial.cpl.clientes', { count: paceAbaixo.length })}
                  descricao={t('inicial.pace.descAbaixo', { p: pct(PACE_MIN) })}
                >
                  <Lista tom="amarelo" vazio={t('inicial.pace.vazioAbaixo')} itens={paceAbaixo}
                    render={(p) => <LinhaPace key={p.projectId} p={p} tom="amarelo" nome={nomeProjeto(p.projectId)} onClick={() => abrirCliente(p.projectId)} t={t} brl={brl} />} />
                </Bloco>
                <Bloco
                  tom="neutro"
                  Icon={Gauge}
                  acento="laranja"
                  rotulo={t('inicial.pace.rotuloAcima')}
                  info={ajuda('paceAcima', 'neutro', { p: pct(PACE_MAX) })}
                  numero={paceAcima.length}
                  unidade={t('inicial.cpl.clientes', { count: paceAcima.length })}
                  descricao={t('inicial.pace.descAcima', { p: pct(PACE_MAX) })}
                >
                  <Lista tom="neutro" vazio={t('inicial.pace.vazioAcima')} itens={paceAcima}
                    render={(p) => <LinhaPace key={p.projectId} p={p} tom="neutro" acima nome={nomeProjeto(p.projectId)} onClick={() => abrirCliente(p.projectId)} t={t} brl={brl} />} />
                </Bloco>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function SeletorJanela({ tom, valor, onChange, t }) {
  return (
    <Segmento sobre={TONS[tom].sobre} valor={valor} onChange={onChange}
      opcoes={[{ v: '7d', l: t('inicial.janelas.s7') }, { v: '14d', l: t('inicial.janelas.s14') }, { v: 'mes', l: t('inicial.janelas.mes') }]} />
  )
}

function Canais({ canais, claro = false }) {
  return (
    <span className="flex -space-x-1.5 shrink-0 w-10">
      {(canais.length ? canais : ['meta']).map((c) => (
        <span key={c} className={`grid place-items-center w-7 h-7 rounded-full ${claro ? 'bg-white' : 'bg-white ring-2 ring-rl-surface border border-rl-border'}`}>
          <CanalLogo canal={c} className="w-3.5 h-3.5" />
        </span>
      ))}
    </span>
  )
}

// Linha de pace: barra do gasto sobre o orçamento, com a marca do esperado até ontem
// e o previsto de fechamento à direita.
function LinhaPace({ p, tom, nome, onClick, t, brl, acima = false }) {
  const c = TONS[tom]
  const amarelo = tom === 'amarelo'
  const cheio = Math.min(100, (p.gasto / p.orcamento) * 100)
  const marca = Math.min(100, (p.esperado / p.orcamento) * 100)
  return (
    <li>
      <button type="button" onClick={onClick} className={`w-full text-left rounded-2xl border px-3.5 py-3 transition ${c.linha}`}>
        <span className="flex items-center gap-3">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium truncate">{nome || '-'}</span>
            <span className={`block text-2xs truncate ${c.fraco}`}>
              {t('inicial.pace.gastoDe', { gasto: brl(p.gasto), orc: brl(p.orcamento) })}
              {' · '}
              {p.restantes <= 0
                ? t('inicial.pace.ritmoFim', { gasto: brl(p.gasto) })
                : !acima
                  ? t('inicial.pace.ritmo', { nec: brl(p.necessario), ritmo: brl(p.ritmo) })
                  : p.gasto >= p.orcamento
                    ? t('inicial.pace.estourado', { ritmo: brl(p.ritmo) })
                    : t('inicial.pace.cabe', { nec: brl(p.necessario), ritmo: brl(p.ritmo) })}
            </span>
          </span>
          <span className="text-right shrink-0">
            <span className={`block text-sm font-semibold tabular-nums ${amarelo ? '' : 'text-rl-gold'}`}>{t('inicial.pace.previsto', { p: pct(p.razao) })}</span>
            <span className={`block text-2xs ${c.fraco}`}>{p.fonte === 'plano' ? t('inicial.pace.fontePlano') : t('inicial.pace.fonteRoi')}</span>
          </span>
        </span>
        <span className={`relative mt-2.5 block h-1.5 rounded-full ${amarelo ? 'bg-rl-navy/15' : 'bg-rl-border'}`} title={t('inicial.pace.esperado', { v: brl(p.esperado) })}>
          <span className={`absolute inset-y-0 left-0 rounded-full ${amarelo ? 'bg-rl-navy/80' : 'bg-rl-yellow'}`} style={{ width: `${cheio}%` }} />
          <span className={`absolute -top-1 h-3.5 w-0.5 rounded ${amarelo ? 'bg-rl-navy' : 'bg-rl-text'}`} style={{ left: `calc(${marca}% - 1px)` }} />
        </span>
      </button>
    </li>
  )
}

// ─── Precisam de criativos ──────────────────────────────────────────────────
// Lê as sugestões pendentes do playbook pelo mesmo hook da Central de Otimizações
// (20 dias de dados por anúncio, no cache local compartilhado com o /otimizacoes).
// Fica num componente à parte para os outros blocos não esperarem essa leitura.
function CriativosAoVivo({ onCriticas, ...props }) {
  const dash = useDashboardData({ source: 'api', dias: 20, status: true })
  const sg = useSugestoesGlobais(dash)
  const { visivel } = props
  const n = useMemo(() => (sg.loading ? 0 : separarItens({
    pendentes: sg.pendentes, criticas: sg.criticas, historico: [], vigentes: sg.vigentes, analisados: sg.projetosComDados,
  }).aprovar.filter((i) => visivel(i.projectId)).length), [sg.loading, sg.pendentes, sg.criticas, sg.vigentes, sg.projetosComDados, visivel])
  useEffect(() => { onCriticas(n) }, [n, onCriticas])
  return <BlocoCriativos sugestoes={sg.pendentes} loading={sg.loading} erro={sg.erro} {...props} />
}

const ROTULO_MOTIVO = {
  ctr_baixo: 'inicial.criativos.motivos.ctr_baixo',
  saturacao: 'inicial.criativos.motivos.saturacao',
  poucos_criativos: 'inicial.criativos.motivos.poucos_criativos',
  topo_gancho: 'inicial.criativos.motivos.topo_gancho',
  ad_trocar: 'inicial.criativos.motivos.ad_trocar',
}

function BlocoCriativos({ sugestoes, loading, erro, churn, visivel, t, nomeProjeto, abrirCliente, navigate }) {
  const lista = useMemo(() => precisamDeCriativo((sugestoes || []).filter((s) => visivel(s.projectId)), { churn }), [sugestoes, churn, visivel])
  const vazio = loading && !lista.length
  return (
    <Bloco
      tom="azul"
      Icon={Palette}
      rotulo={t('inicial.criativos.rotulo')}
      info={(
        <InfoRegra
          sobre="cor"
          rotuloBotao={t('inicial.criativos.info.botao')}
          titulo={t('inicial.criativos.info.titulo')}
          rodape={t('inicial.criativos.info.rodape')}
          itens={[
            { nome: t('inicial.ajuda.mostra'), regra: t('inicial.criativos.info.mostra') },
            ...MOTIVOS_CRIATIVO.map((m) => ({ nome: t(ROTULO_MOTIVO[m]), regra: t(`inicial.criativos.info.${m}`) })),
          ]}
        />
      )}
      numero={vazio ? null : lista.length}
      unidade={t('inicial.cpl.clientes', { count: lista.length })}
      descricao={t('inicial.criativos.descricao')}
      controle={(
        <button type="button" onClick={() => navigate('/otimizacoes?aba=fazer')}
          className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/10 px-2.5 py-1 text-2xs font-medium hover:bg-white/20 transition">
          {t('inicial.alteracoes.abrirCentral')}<ArrowUpRight className="w-3 h-3" />
        </button>
      )}
    >
      {vazio ? (
        <p className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-white/20 px-4 py-6 text-xs text-white/80">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />{t('inicial.criativos.carregando')}
        </p>
      ) : erro && !lista.length ? (
        <p className="rounded-2xl border border-dashed border-white/20 px-4 py-6 text-center text-xs text-white/80">{t('inicial.erro', { msg: erro })}</p>
      ) : (
        <Lista
          tom="azul"
          vazio={t('inicial.criativos.vazio')}
          itens={lista}
          render={(g) => (
            <li key={g.projectId}>
              <button type="button" onClick={() => abrirCliente(g.projectId)}
                className={`w-full text-left flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition ${TONS.azul.linha}`}>
                <Canais canais={g.canais} claro />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium truncate">{nomeProjeto(g.projectId) || g.contas[0] || '-'}</span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    {g.motivos.map(([m, n]) => (
                      <span key={m} className="rounded-full bg-white/15 px-1.5 py-px text-2xs text-white">
                        {ROTULO_MOTIVO[m] ? t(ROTULO_MOTIVO[m]) : m}{n > 1 ? ` ×${n}` : ''}
                      </span>
                    ))}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-semibold tabular-nums">{g.total}</span>
                  <span className="block text-2xs text-white/80">{t('inicial.criativos.sugestoes', { count: g.total })}</span>
                </span>
              </button>
            </li>
          )}
        />
      )}
    </Bloco>
  )
}

// ─── Tabela de tendência ────────────────────────────────────────────────────
const SELO_TEND = {
  queda: { cls: 'bg-rl-red/10 text-rl-red', Icon: ArrowDownRight, chave: 'inicial.tend.queda' },
  alta: { cls: 'bg-rl-green/10 text-rl-green', Icon: ArrowUpRight, chave: 'inicial.tend.alta' },
  estavel: { cls: 'bg-rl-surface text-rl-subtle', Icon: ArrowRight, chave: 'inicial.tend.estavel' },
}

function TabelaTendencia({ linhas, t, locale, brl, nomeProjeto, abrirDash }) {
  if (!linhas.length) {
    return <p className="rounded-2xl border border-dashed border-rl-border px-4 py-6 text-center text-xs text-rl-muted">{t('inicial.tend.vazio')}</p>
  }
  const int = (v) => Math.round(v).toLocaleString(locale)
  return (
    <div className="overflow-auto -mx-1 max-h-[420px] inicial-scroll">
      <table className="w-full min-w-[760px] text-left text-13">
        <thead className="sticky top-0 z-10 bg-rl-card">
          <tr className="text-2xs uppercase tracking-[0.12em] text-rl-muted">
            <th className="px-3 py-2 font-medium">{t('inicial.tend.conta')}</th>
            <th className="px-3 py-2 font-medium text-right">{t('inicial.tend.conv3')}</th>
            <th className="px-3 py-2 font-medium text-right">{t('inicial.tend.cpl3')}</th>
            <th className="px-3 py-2 font-medium text-right">{t('inicial.tend.alvo')}</th>
            <th className="px-3 py-2 font-medium">{t('inicial.tend.tendencia')}</th>
            <th className="px-3 py-2 font-medium text-right">{t('inicial.tend.previsao')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rl-border">
          {linhas.map((x) => {
            const nomeCli = nomeProjeto(x.projectId)
            const selo = SELO_TEND[x.tendencia]
            const maior = Math.max(1, ...x.t1vals)
            const acimaAlvo = x.alvo != null && (x.cpl3 == null ? x.gasto3 > x.alvo : x.cpl3 > x.alvo)
            return (
              <tr key={x.chave} onClick={() => abrirDash(x.conta, x.canal)} className="cursor-pointer hover:bg-rl-surface" title={t('inicial.fundo.abrirDash')}>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="grid place-items-center w-6 h-6 rounded-full bg-white border border-rl-border shrink-0"><CanalLogo canal={x.canal} className="w-3 h-3" /></span>
                    <span className="min-w-0">
                      <span className="block font-medium text-rl-text truncate max-w-[260px]">{x.conta}</span>
                      {nomeCli && nomeCli !== x.conta && <span className="block text-2xs text-rl-muted truncate max-w-[260px]">{nomeCli}</span>}
                    </span>
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right">
                  <span className="inline-flex items-center gap-2.5">
                    <span className="flex items-end gap-0.5 h-5" aria-hidden="true">
                      {x.t1vals.map((v, i) => (
                        <span key={i} className={`w-1.5 rounded-sm ${x.tendencia === 'queda' ? 'bg-rl-red/70' : x.tendencia === 'alta' ? 'bg-rl-green/70' : 'bg-rl-muted/60'}`} style={{ height: `${Math.max(8, (v / maior) * 100)}%` }} />
                      ))}
                    </span>
                    <span className="font-semibold tabular-nums text-rl-text">{int(x.conv3)}</span>
                  </span>
                  <span className="block text-2xs text-rl-muted tabular-nums">{t('inicial.tend.antes', { n: int(x.conv0) })}</span>
                </td>
                <td className={`px-3 py-2.5 text-right tabular-nums font-medium ${x.alvo == null ? 'text-rl-subtle' : acimaAlvo ? 'text-rl-red' : 'text-rl-green'}`}>
                  {x.cpl3 != null ? brl(x.cpl3, 2) : '-'}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-rl-muted">{x.alvo != null ? brl(x.alvo, 2) : '-'}</td>
                <td className="px-3 py-2.5">
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-medium ${selo.cls}`}>
                    <selo.Icon className="w-3 h-3" />{t(selo.chave)}
                    {x.conv0 > 0 && (x.tendencia !== 'queda' || x.pct < 0) && <span className="tabular-nums opacity-80">{x.pct > 0 ? '+' : ''}{Math.round(x.pct)}%</span>}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-rl-subtle">{int(x.previsaoMes)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
