// Softwares ligados ao cliente (Cliente › Links): um cartão por software (CartaoSoftware), com o que está vinculado e
// as ações de conectar, trocar e desconectar. Os vínculos são os de sempre:
// - VertaTask: tarefas_pastas.project_id. (O cartão do ClickUp saiu em 22/12/2026, com o ClickUp desligado.)
// - Google Chat: projects_v2.gchat_espaco (GrupoChat).
// - Meta e Google Ads: dashboard_accounts.project_id; o id para o gerenciador vem da RPC dash_ids_contas (migration 181).
// - Looker Studio: projects_v2.dashboard_url.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LayoutDashboard, Loader2, Plus, Search } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useApp } from '../context/AppContext'
import { linkGerenciador, fmtCid } from '../lib/playbookSugestoes'
import { STATUSES_PADRAO } from '../lib/tarefas'
import { SeletorContas } from './Resultados/ContasVinculadas'
import GrupoChat from './GrupoChat'
import Section from './UI/Section'
import Pill from './UI/Pill'
import CartaoSoftware, { Recurso, useFora } from './UI/CartaoSoftware'
import { useToast } from '../hooks/useToast'
import Toast from './UI/Toast'
import { useI18n } from '../i18n'

export const ehLooker = (url) => /lookerstudio\.google|datastudio\.google/i.test(url || '')
const normalizar = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const falhou = ({ error }) => { if (error) throw error }

// ─── Seletor de pasta do VertaTask ──────────────────────────────────────────────────────────────
function SeletorPasta({ atual, donoDe, onEscolher, onFechar }) {
  const { t } = useI18n()
  const ref = useRef(null)
  useFora(ref, onFechar)
  const [busca, setBusca] = useState('')
  const [pastas, setPastas] = useState(null)
  useEffect(() => {
    supabase.from('tarefas_pastas').select('id,nome,project_id').eq('arquivada', false).order('nome')
      .then(({ data }) => setPastas(data || []))
  }, [])
  const opcoes = useMemo(() => {
    const q = normalizar(busca.trim())
    return (pastas || []).filter((p) => p.id !== atual && (!q || normalizar(p.nome).includes(q)))
  }, [pastas, atual, busca])
  return (
    <div ref={ref} className="absolute right-0 top-0 z-40 w-[360px] max-w-[calc(100vw-2rem)] glass-card border border-rl-border shadow-xl p-1.5">
      <div className="relative mb-1">
        <Search className="w-4 h-4 text-rl-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t('links.softwares.buscarPasta')} aria-label={t('links.softwares.buscarPasta')} className="input-field !py-2 !pl-9 !pr-3" />
      </div>
      <div className="max-h-72 overflow-y-auto">
        {!pastas && <p className="text-xs text-rl-muted text-center py-4 flex items-center justify-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {t('links.softwares.carregando')}</p>}
        {pastas && !opcoes.length && <p className="text-xs text-rl-muted text-center py-4">{t('links.softwares.nenhumaPasta')}</p>}
        {opcoes.map((p) => {
          const dono = donoDe(p)
          return (
            <button key={p.id} type="button" onClick={() => onEscolher(p)} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left hover:bg-rl-surface transition-colors">
              <span className="flex-1 min-w-0">
                <span className="block text-sm text-rl-text truncate">{p.nome}</span>
                {dono && <span className="block text-xs text-rl-gold truncate">{t('links.softwares.hojeEm', { cliente: dono })}</span>}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

// Pasta do VertaTask do cliente e a lista Geral dela.
// Preview sem login (/dev/hub): window.__DEV_HUB.pasta, se existir.
function usePastas(project) {
  const [estado, setEstado] = useState({ pasta: undefined, lista: null })
  const ler = useCallback(async () => {
    const dev = import.meta.env.DEV ? window.__DEV_HUB : null
    if (dev && 'pasta' in dev) return setEstado({ pasta: dev.pasta, lista: null })
    const { data } = await supabase.from('tarefas_pastas').select('id,nome').eq('project_id', project.id).eq('arquivada', false).limit(1)
    const pasta = data?.[0] || null
    const { data: ls } = pasta ? await supabase.from('tarefas_listas').select('id,nome').eq('pasta_id', pasta.id).eq('arquivada', false).order('posicao') : { data: [] }
    setEstado({ pasta, lista: (ls || []).find((l) => normalizar(l.nome) === 'geral') || ls?.[0] || null })
  }, [project.id])
  useEffect(() => { ler().catch(() => setEstado({ pasta: null, lista: null })) }, [ler])
  return { ...estado, ler }
}

function CartaoPasta({ project, pastas, showToast }) {
  const { t } = useI18n()
  const { projects } = useApp()
  const { pasta, lista, ler } = pastas
  const [seletor, setSeletor] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const nomeProjeto = (id) => projects.find((p) => p.id === id)?.companyName || t('links.softwares.outroCliente')

  async function executar(fn, ok) {
    setSeletor(false)
    setSalvando(true)
    try { await fn(); await ler(); showToast?.(ok) } catch (e) { showToast?.(e.message || t('links.softwares.erro'), 'error') } finally { setSalvando(false) }
  }

  // a pasta escolhida passa a ser a deste cliente (sai de quem a tinha; a antiga deste fica sem cliente)
  const conectarPasta = (p) => executar(async () => {
    falhou(await supabase.from('tarefas_pastas').update({ project_id: null }).eq('project_id', project.id).neq('id', p.id))
    falhou(await supabase.from('tarefas_pastas').update({ project_id: project.id }).eq('id', p.id))
  }, t('links.softwares.pastaConectada'))
  const desconectarPasta = () => executar(async () => {
    falhou(await supabase.from('tarefas_pastas').update({ project_id: null }).eq('project_id', project.id))
  }, t('links.softwares.desconectado'))
  // pasta nova com a lista Geral
  const criarPasta = () => executar(async () => {
    const { data, error } = await supabase.from('tarefas_pastas').insert({ nome: project.companyName, project_id: project.id, posicao: Date.now() }).select().single()
    falhou({ error })
    falhou(await supabase.from('tarefas_listas').insert({ pasta_id: data.id, nome: 'Geral', statuses: STATUSES_PADRAO, posicao: 0 }))
  }, t('links.softwares.pastaCriada'))


  const carregando = pasta === undefined
  const seletorAberto = seletor && (
    <SeletorPasta
      atual={pasta?.id}
      donoDe={(p) => (p.project_id && p.project_id !== project.id ? nomeProjeto(p.project_id) : null)}
      onEscolher={conectarPasta}
      onFechar={() => setSeletor(false)}
    />
  )
  const botaoConectar = (
    <button type="button" onMouseDown={(e) => seletor && e.stopPropagation()} onClick={() => setSeletor((s) => !s)} disabled={salvando} className="btn-secondary btn-sm">
      {salvando && <Loader2 className="w-4 h-4 animate-spin" />}{t('links.softwares.conectar')}
    </button>
  )

  return (
      <CartaoSoftware
        app="vertatask" nome="VertaTask" proposito={t('links.softwares.propVertatask')}
        status={pasta ? 'ok' : 'vazio'}
        acoes={pasta && [
          { id: 'trocar', label: t('links.softwares.trocarPasta'), onClick: () => setSeletor(true) },
          { id: 'desconectar', label: t('links.softwares.desconectar'), perigo: true, onClick: desconectarPasta },
        ]}
        ancora={seletorAberto}
        rodape={!carregando && !pasta && <>
          {botaoConectar}
          <button type="button" onClick={criarPasta} disabled={salvando} className="btn-ghost btn-sm"><Plus className="w-4 h-4" /> {t('links.softwares.criarPasta')}</button>
        </>}
      >
        {carregando ? <p className="text-xs text-rl-muted">{t('links.softwares.carregando')}</p>
          : pasta ? <Recurso interno href={`/tarefas?pasta=${pasta.id}${lista ? `&lista=${lista.id}` : ''}`} titulo={pasta.nome} detalhe={lista?.nome && t('links.softwares.lista', { nome: lista.nome })} />
            : <p className="text-xs text-rl-muted">{t('links.softwares.semPasta')}</p>}
      </CartaoSoftware>
  )
}

// ─── Meta Ads e Google Ads ───────────────────────────────────────────────────────────────────────────────
// canais de uma conta: os que têm id (dash_ids_contas) mais os do dash_daily; conta sem dado ainda fica sem canal.
const canaisDa = (n, ids, dash) => [...new Set([...ids.filter((i) => i.conta === n).map((i) => i.canal), ...(dash?.accountChannels?.[n] || [])])]

function CartaoAnuncios({ canal, project, dash, ids, showToast }) {
  const { t, locale } = useI18n()
  const [abrir, setAbrir] = useState(false)
  const [salvando, setSalvando] = useState(null)
  // Conta sem dado ainda não tem canal conhecido: aparece nos dois cartões.
  const contas = useMemo(() => Object.entries(dash.accounts || {})
    .filter(([n, a]) => a.projectId === project.id && (!canaisDa(n, ids, dash).length || canaisDa(n, ids, dash).includes(canal)))
    .map(([n]) => n).sort((a, b) => a.localeCompare(b, locale)), [dash, ids, project.id, canal, locale])

  async function mudar(nome, projectId, ok) {
    setAbrir(false)
    setSalvando(nome)
    try { await dash.linkProject(nome, projectId); showToast?.(ok) }
    catch (e) { showToast?.(e.message || t('links.softwares.erro'), 'error') }
    finally { setSalvando(null) }
  }
  return (
    <CartaoSoftware
      app={canal} nome={canal === 'meta' ? 'Meta Ads' : 'Google Ads'} proposito={t('links.softwares.propAnuncios')}
      status={contas.length ? 'ok' : 'vazio'}
      statusTexto={contas.length > 1 ? t('links.softwares.nContas', { count: contas.length }) : undefined}
      ancora={abrir && (
        <div className="absolute right-0 top-0 z-40 w-[360px] max-w-[calc(100vw-2rem)]">
          <SeletorContas dash={dash} projectId={project.id} canal={canal} onVincular={(n) => mudar(n, project.id, t('links.softwares.contaConectada'))} onFechar={() => setAbrir(false)} />
        </div>
      )}
      rodape={
        <button type="button" onMouseDown={(e) => abrir && e.stopPropagation()} onClick={() => setAbrir((v) => !v)} aria-expanded={abrir}
          className={contas.length ? 'btn-ghost btn-sm' : 'btn-secondary btn-sm'}>
          {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} {t(contas.length ? 'links.softwares.outraConta' : 'links.softwares.conectarConta')}
        </button>
      }
    >
      {!contas.length && <p className="text-xs text-rl-muted">{t('links.softwares.semConta')}</p>}
      {contas.map((n) => {
        const id = ids.find((i) => i.conta === n && i.canal === canal)?.id
        const href = id && linkGerenciador(canal, canal === 'meta' ? { accountId: id } : { customerId: id })
        return (
          <Recurso key={n} href={href} titulo={n}
            detalhe={!id ? t('links.softwares.semId') : canal === 'google' ? `CID ${fmtCid(id)}` : `ID ${id}`}
            onRemover={() => mudar(n, null, t('links.softwares.desconectado'))} rotuloRemover={t('links.softwares.desconectarConta', { conta: n })} />
        )
      })}
    </CartaoSoftware>
  )
}

// ─── Looker Studio (ou outro dashboard) ──────────────────────────────────────────────────────────────────
function CartaoDashboard({ project, showToast }) {
  const { t } = useI18n()
  const { updateProject } = useApp()
  const url = project.dashboardUrl || ''
  const [editando, setEditando] = useState(false)
  const [valor, setValor] = useState(url)
  const outro = url && !ehLooker(url)

  function salvar(v = valor.trim()) {
    if (v && !/^https?:\/\/\S+\.\S+/i.test(v)) return showToast?.(t('links.softwares.urlInvalida'), 'error')
    updateProject(project.id, { dashboardUrl: v || null })
    setEditando(false)
    showToast?.(t(v ? 'links.softwares.dashboardSalvo' : 'links.softwares.desconectado'))
  }
  const editar = () => { setValor(url); setEditando(true) }
  let caminho = url
  try { const u = new URL(url); caminho = u.host + (u.pathname.length > 1 ? u.pathname : '') } catch { /* mostra como veio */ }

  return (
    <CartaoSoftware
      app={outro ? null : 'looker'} icone={<LayoutDashboard className="w-5 h-5 text-rl-muted" />}
      nome={outro ? t('links.softwares.dashboard') : 'Looker Studio'} proposito={t('links.softwares.propDashboard')}
      status={url ? 'ok' : 'vazio'}
      acoes={url && !editando && [
        { id: 'editar', label: t('links.softwares.editarLink'), onClick: editar },
        { id: 'desconectar', label: t('links.softwares.desconectar'), perigo: true, onClick: () => salvar('') },
      ]}
      rodape={!url && !editando && <button type="button" onClick={editar} className="btn-secondary btn-sm"><Plus className="w-4 h-4" /> {t('links.softwares.adicionarLink')}</button>}
    >
      {editando ? (
        <div className="space-y-2">
          <input autoFocus value={valor} onChange={(e) => setValor(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') salvar(); if (e.key === 'Escape') setEditando(false) }}
            placeholder="https://lookerstudio.google.com/reporting/..." aria-label={t('links.softwares.linkDashboard')} className="input-field w-full" />
          <div className="flex gap-2">
            <button type="button" onClick={() => salvar()} className="btn-primary btn-sm">{t('links.softwares.salvar')}</button>
            <button type="button" onClick={() => setEditando(false)} className="btn-ghost btn-sm">{t('links.softwares.cancelar')}</button>
          </div>
        </div>
      ) : url ? <Recurso href={url} titulo={t('links.softwares.dashboardCliente')} detalhe={caminho} />
        : <p className="text-xs text-rl-muted">{t('links.softwares.semDashboard')}</p>}
    </CartaoSoftware>
  )
}

export default function SoftwaresConectados({ project, dash, onVincularGrupo }) {
  const { t } = useI18n()
  const { toast, showToast } = useToast()
  const pastas = usePastas(project)
  const [ids, setIds] = useState([])
  const contas = useMemo(() => Object.entries(dash?.accounts || {}).filter(([, a]) => a.projectId === project.id).map(([n]) => n).sort(), [dash?.accounts, project.id])
  const chave = contas.join('|')
  useEffect(() => {
    if (!chave) return setIds([])
    supabase.rpc('dash_ids_contas', { p_contas: chave.split('|') }).then(({ data }) => setIds(data || []))
  }, [chave])

  const temCanal = (canal) => contas.some((n) => { const c = canaisDa(n, ids, dash); return !c.length || c.includes(canal) })
  const conectados = [pastas.pasta, project.gchatEspaco, temCanal('meta'), temCanal('google'), project.dashboardUrl]

  return (
    <Section
      className="relative z-10"
      title={t('links.softwares.titulo')}
      subtitle={t('links.softwares.sub')}
      right={<Pill cor="muted">{t('links.softwares.contador', { n: conectados.filter(Boolean).length, total: conectados.length })}</Pill>}
    >
      {/* em pares: tarefas e conversa (VertaTask | Chat), anúncios (Meta | Google), dados (Looker) */}
      <div className="grid gap-3 sm:grid-cols-2">
        <CartaoPasta project={project} pastas={pastas} showToast={showToast} />
        {onVincularGrupo && <GrupoChat project={project} onVincular={onVincularGrupo} />}
        {dash && <CartaoAnuncios canal="meta" project={project} dash={dash} ids={ids} showToast={showToast} />}
        {dash && <CartaoAnuncios canal="google" project={project} dash={dash} ids={ids} showToast={showToast} />}
        <CartaoDashboard project={project} showToast={showToast} />
      </div>
      <Toast toast={toast} />
    </Section>
  )
}
