// Modo Apresentação: tela cheia pro account percorrer o cliente em 3 telas.
//   1. Resultados: o dashboard de tráfego (API) travado na conta do cliente + Resultados do Funil
//   2. Otimizações: o que mudou no gerenciador, em linguagem de leigo
//   3. Tarefas: o que foi entregue, o que vem aí e o que depende do cliente
import { useMemo, useState, useEffect, useRef, useCallback } from 'react'
import { X, BarChart3, Wrench, ListChecks, Plus, ChevronLeft, ChevronRight, Hand } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useDashboardData } from '../../hooks/useDashboardData'
import { useApresentacaoTarefas } from '../../hooks/useApresentacaoTarefas'
import { ResultadosEmbed } from '../ProjetoHub/HubCentro'
import { ResultadosConteudo } from '../ResultadosModule'
import NovaTarefaClickUpModal from '../ProjetoHub/NovaTarefaClickUpModal'
import { TelaOtimizacoes, TelaTarefas, usePeriodo } from './Telas'
import { dependeDoCliente } from '../../lib/tiposTarefa'
import { apiFetch } from '../../lib/api'
import { useI18n } from '../../i18n'

// Rótulos = chaves do i18n, traduzidas no render.
const TABS = [
  { id: 'resultados', label: 'apresentacao.abas.resultados', Icon: BarChart3 },
  { id: 'otimizacoes', label: 'apresentacao.abas.otimizacoes', Icon: Wrench },
  { id: 'tarefas', label: 'apresentacao.abas.tarefas', Icon: ListChecks },
]
// Log de atividades do Meta com o login do time (fora do componente: identidade estável)
const logDoMeta = (qs) => apiFetch(`/api/meta-activities?${qs}`)

// ── Telas com o viewer do dashboard embutido (altura segue o conteúdo) ─────
// O viewer avisa a altura do conteúdo por postMessage; o iframe cresce em vez de ter barra interna.
function ViewerAutoAltura({ src, title }) {
  const ref = useRef(null)
  const [altura, setAltura] = useState(360)
  useEffect(() => {
    const h = (e) => {
      if (e.origin !== window.location.origin || e.source !== ref.current?.contentWindow) return
      if (e.data?.type === 'rl-embed-lista-h' && Number.isFinite(e.data.h)) setAltura(Math.min(3000, Math.max(260, e.data.h)))
    }
    window.addEventListener('message', h)
    return () => window.removeEventListener('message', h)
  }, [])
  return <iframe ref={ref} key={src} src={src} title={title} className="w-full border-0 block" style={{ height: altura }} />
}

// Tela 1: a lista da tela principal do dashboard, só com as contas do cliente
function VisaoGeralContas({ contas, loading }) {
  const { t } = useI18n()
  const src = useMemo(() => `/dash-teste/viewer.html?embed=1&lista=1&contas=${encodeURIComponent(JSON.stringify(contas))}&apresentacao=1`, [contas])
  if (loading && contas.length === 0) return null
  if (contas.length === 0) return null
  return (
    <section>
      <p className="text-sm font-semibold text-rl-text px-1 mb-2">{t('apresentacao.visaoGeral')} <span className="text-rl-muted font-normal">· Meta Ads + Google Ads</span></p>
      <div className="glass-card overflow-hidden"><ViewerAutoAltura src={src} title={t('apresentacao.visaoGeral')} /></div>
    </section>
  )
}

// ── Tela 3: Tarefas (as telas 2 e 3 são as de ./Telas, que o portal do cliente também usa) ──
function TarefasDoTime({ project, config, showToast }) {
  const { teamMembers } = useApp()
  const { t: tr } = useI18n()
  const per = usePeriodo('7')
  const t = useApresentacaoTarefas(project.id, per.faixa.de)
  const [modal, setModal] = useState(null) // { dependeCliente }
  const nomePorId = useMemo(() => new Map((teamMembers || []).map((m) => [m.id, m.name])), [teamMembers])
  const ehDoCliente = useCallback((x) => dependeDoCliente(x, nomePorId), [nomePorId])
  const respDe = useCallback((x) => [...(x.responsaveis || []).map((id) => nomePorId.get(id)), ...(x.responsaveis_extra || []).map((e) => e.nome)].filter(Boolean).join(', '), [nomePorId])
  const semPasta = !project.clickupFolderId

  return (
    <>
      <TelaTarefas
        abertas={t.abertas} concluidas={t.concluidas} loading={t.loading} erro={t.erro}
        per={per} ehDoCliente={ehDoCliente} respDe={respDe}
        acoes={(
          <>
            <button onClick={() => setModal({ dependeCliente: true })} disabled={semPasta}
              className="btn-secondary btn-sm" title={semPasta ? tr('apresentacao.semPasta') : ''}>
              <Hand className="w-3.5 h-3.5" /> {tr('apresentacao.novaDemanda')}
            </button>
            <button onClick={() => setModal({ dependeCliente: false })} disabled={semPasta}
              className="btn-primary btn-sm" title={semPasta ? tr('apresentacao.semPasta') : ''}>
              <Plus className="w-3.5 h-3.5" /> {tr('apresentacao.novaAtividade')}
            </button>
          </>
        )}
      />
      {modal && (
        <NovaTarefaClickUpModal
          project={project}
          dependeCliente={modal.dependeCliente}
          config={config}
          showToast={showToast}
          onCriada={() => t.recarregar()}
          onClose={() => setModal(null)}
        />
      )}
    </>
  )
}

// ── Shell ───────────────────────────────────────────────────────────────────
export default function ModoApresentacao({ project, hub, config, showToast, onClose }) {
  const { t } = useI18n()
  const [tab, setTab] = useState('resultados')
  const dash = useDashboardData({ source: 'api', projectId: project.id, dias: 75 })
  const [contaAtiva, setContaAtiva] = useState(0)

  const contasDash = useMemo(() => {
    const out = []
    for (const ch of ['meta', 'google']) {
      const nomes = new Set((dash.raw?.[ch] || []).map((r) => (r['Nome da conta'] || '').trim()).filter(Boolean))
      for (const n of [...nomes].sort()) out.push({ canal: ch, conta: n })
    }
    return out
  }, [dash.raw])

  // Esc fecha; ← → trocam de tela (ignora quando há modal aberto ou campo em foco)
  useEffect(() => {
    const h = (e) => {
      const alvo = e.target
      if (alvo?.closest?.('input, textarea, select, [role="dialog"]')) return
      if (document.querySelector('[data-modal-open], .fixed.inset-0.z-50')) return
      const i = TABS.findIndex((x) => x.id === tab)
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight' && i < TABS.length - 1) setTab(TABS[i + 1].id)
      else if (e.key === 'ArrowLeft' && i > 0) setTab(TABS[i - 1].id)
    }
    window.addEventListener('keydown', h, true) // captura: roda antes do Esc do modal
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', h, true); document.body.style.overflow = prev }
  }, [tab, onClose])

  const idx = TABS.findIndex((x) => x.id === tab)

  return (
    <div className="fixed inset-0 z-[60] bg-rl-bg flex flex-col">
      <header className="shrink-0 flex items-center gap-4 px-4 sm:px-6 h-16 border-b border-rl-border bg-rl-card">
        <div className="min-w-0">
          <p className="text-2xs font-semibold uppercase tracking-wider text-rl-muted">{t('apresentacao.titulo')}</p>
          <p className="text-sm font-bold text-rl-text truncate">{project.companyName}</p>
        </div>
        <nav className="flex items-center gap-1 mx-auto">
          {TABS.map(({ id, label, Icon }, i) => (
            <button key={id} onClick={() => setTab(id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${tab === id ? 'bg-rl-fill text-white shadow-sm' : 'text-rl-subtle hover:bg-rl-surface hover:text-rl-text'}`}>
              <span className="text-2xs opacity-70">{i + 1}</span><Icon className="w-4 h-4" /> <span className="hidden sm:inline">{t(label)}</span>
            </button>
          ))}
        </nav>
        <button onClick={onClose} className="btn-secondary btn-sm shrink-0" title={t('apresentacao.sairTitulo')}>
          <X className="w-3.5 h-3.5" /> {t('apresentacao.sair')}
        </button>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-6">
        {tab === 'resultados' && (
          <div className="max-w-[1600px] mx-auto space-y-6">
            <VisaoGeralContas contas={contasDash} loading={dash.loading} />
            {contasDash.length > 0 && <p className="text-sm font-semibold text-rl-text px-1 -mb-3">{t('apresentacao.detalheConta')}</p>}
            <ResultadosEmbed apresentacao contas={contasDash} ativa={contaAtiva} onTrocar={setContaAtiva} loading={dash.loading} />
            <ResultadosConteudo project={project} dash={dash} />
          </div>
        )}
        {tab === 'otimizacoes' && <TelaOtimizacoes raw={dash.raw} carregando={dash.loading} contas={contasDash} registradas={hub.otimizacoes} buscarLog={logDoMeta} />}
        {tab === 'tarefas' && <TarefasDoTime project={project} config={config} showToast={showToast} />}
      </main>

      <footer className="shrink-0 flex items-center justify-between px-4 sm:px-6 h-12 border-t border-rl-border bg-rl-card">
        <button onClick={() => idx > 0 && setTab(TABS[idx - 1].id)} disabled={idx === 0} className="flex items-center gap-1 text-sm text-rl-subtle hover:text-rl-text disabled:opacity-30">
          <ChevronLeft className="w-4 h-4" /> {idx > 0 ? t(TABS[idx - 1].label) : ''}
        </button>
        <span className="text-2xs text-rl-muted">{t('apresentacao.rodape', { n: idx + 1, total: TABS.length })}</span>
        <button onClick={() => idx < TABS.length - 1 && setTab(TABS[idx + 1].id)} disabled={idx === TABS.length - 1} className="flex items-center gap-1 text-sm text-rl-subtle hover:text-rl-text disabled:opacity-30">
          {idx < TABS.length - 1 ? t(TABS[idx + 1].label) : ''} <ChevronRight className="w-4 h-4" />
        </button>
      </footer>
    </div>
  )
}
