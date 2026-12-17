// Softwares ligados ao cliente (Cliente › Links): um cartão por software (CartaoSoftware), com o que está vinculado e
// as ações de conectar, trocar e desconectar. Os vínculos são os de sempre:
// - VertaTask: tarefas_pastas.project_id. Conectar uma pasta que existe no ClickUp também conecta o ClickUp.
// - ClickUp: projects_v2.clickup_folder_id/list_id/list_url (usados pelo Atividades e pelas Otimizações).
// - Google Chat: projects_v2.gchat_espaco (GrupoChat).
// - Meta e Google Ads: dashboard_accounts.project_id; o id para o gerenciador vem da RPC dash_ids_contas (migration 181).
// - Looker Studio: projects_v2.dashboard_url.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LayoutDashboard, Loader2, Plus, Search } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useApp } from '../context/AppContext'
import { linkGerenciador, fmtCid } from '../lib/playbookSugestoes'
import { STATUSES_PADRAO, urlClickUpPasta, urlClickUpLista } from '../lib/tarefas'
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
const SEM_CLICKUP = { clickup_folder_id: null, clickup_list_id: null, clickup_list_url: null, clickup_chat_channel_id: null }
const falhou = ({ error }) => { if (error) throw error }

// Campos do ClickUp no projeto a partir de uma pasta do espelho: a lista Geral (ou a primeira que existe lá).
async function camposClickUp(pasta) {
  const { data } = await supabase.from('tarefas_listas').select('nome,clickup_list_id').eq('pasta_id', pasta.id).eq('arquivada', false).order('posicao')
  const geral = (data || []).find((l) => normalizar(l.nome) === 'geral' && l.clickup_list_id) || (data || []).find((l) => l.clickup_list_id)
  return { clickup_folder_id: pasta.clickup_folder_id, clickup_list_id: geral?.clickup_list_id || null, clickup_list_url: urlClickUpLista(geral) }
}

// ─── Seletor de pasta (VertaTask e ClickUp) ──────────────────────────────────────────────────────────────
function SeletorPasta({ atual, soClickUp, donoDe, onEscolher, onFechar }) {
  const { t } = useI18n()
  const ref = useRef(null)
  useFora(ref, onFechar)
  const [busca, setBusca] = useState('')
  const [pastas, setPastas] = useState(null)
  useEffect(() => {
    supabase.from('tarefas_pastas').select('id,nome,project_id,clickup_folder_id').eq('arquivada', false).order('nome')
      .then(({ data }) => setPastas(data || []))
  }, [])
  const opcoes = useMemo(() => {
    const q = normalizar(busca.trim())
    return (pastas || []).filter((p) => p.id !== atual && (!soClickUp || p.clickup_folder_id) && (!q || normalizar(p.nome).includes(q)))
  }, [pastas, atual, soClickUp, busca])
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
              {!soClickUp && !p.clickup_folder_id && <span className="text-2xs text-rl-muted shrink-0">{t('links.softwares.soVertaTask')}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// Pasta do VertaTask do cliente e a pasta do ClickUp gravada no projeto (podem divergir).
// Preview sem login (/dev/hub): window.__DEV_HUB.pasta, se existir.
function usePastas(project) {
  const [estado, setEstado] = useState({ pasta: undefined, lista: null, pastaCu: null })
  const ler = useCallback(async () => {
    const dev = import.meta.env.DEV ? window.__DEV_HUB : null
    if (dev && 'pasta' in dev) {
      const p = dev.pasta
      return setEstado({ pasta: p, lista: null, pastaCu: p && p.clickup_folder_id === project.clickupFolderId ? p : null })
    }
    const { data } = await supabase.from('tarefas_pastas').select('id,nome,clickup_folder_id').eq('project_id', project.id).eq('arquivada', false).limit(1)
    const pasta = data?.[0] || null
    const [ls, cu] = await Promise.all([
      pasta ? supabase.from('tarefas_listas').select('id,nome').eq('pasta_id', pasta.id).eq('arquivada', false).order('posicao') : { data: [] },
      project.clickupFolderId && pasta?.clickup_folder_id !== project.clickupFolderId
        ? supabase.from('tarefas_pastas').select('id,nome,clickup_folder_id').eq('clickup_folder_id', project.clickupFolderId).limit(1)
        : { data: null },
    ])
    setEstado({
      pasta,
      lista: (ls.data || []).find((l) => normalizar(l.nome) === 'geral') || ls.data?.[0] || null,
      pastaCu: pasta && pasta.clickup_folder_id === project.clickupFolderId ? pasta : cu.data?.[0] || null,
    })
  }, [project.id, project.clickupFolderId])
  useEffect(() => { ler().catch(() => setEstado({ pasta: null, lista: null, pastaCu: null })) }, [ler])
  return { ...estado, ler }
}

function CartoesPasta({ project, pastas, showToast }) {
  const { t } = useI18n()
  const { updateProject, projects } = useApp()
  const { pasta, lista, pastaCu, ler } = pastas
  const [seletor, setSeletor] = useState(null) // 'vertatask' | 'clickup'
  const [salvando, setSalvando] = useState(false)
  const nomeProjeto = (id) => projects.find((p) => p.id === id)?.companyName || t('links.softwares.outroCliente')

  async function executar(fn, ok) {
    setSeletor(null)
    setSalvando(true)
    try { await fn(); await ler(); showToast?.(ok) } catch (e) { showToast?.(e.message || t('links.softwares.erro'), 'error') } finally { setSalvando(false) }
  }

  // VertaTask: a pasta escolhida passa a ser a deste cliente (sai de quem a tinha; a antiga deste fica sem cliente).
  // Se ela existe no ClickUp, o ClickUp do projeto acompanha, para os dois não apontarem para pastas diferentes.
  const conectarPasta = (p) => executar(async () => {
    falhou(await supabase.from('tarefas_pastas').update({ project_id: null }).eq('project_id', project.id).neq('id', p.id))
    falhou(await supabase.from('tarefas_pastas').update({ project_id: project.id }).eq('id', p.id))
    if (p.project_id && p.project_id !== project.id) {
      const outro = projects.find((x) => x.id === p.project_id)
      if (outro?.clickupFolderId && outro.clickupFolderId === p.clickup_folder_id) updateProject(outro.id, SEM_CLICKUP)
    }
    if (p.clickup_folder_id) updateProject(project.id, await camposClickUp(p))
  }, t('links.softwares.pastaConectada'))
  const desconectarPasta = () => executar(async () => {
    falhou(await supabase.from('tarefas_pastas').update({ project_id: null }).eq('project_id', project.id))
  }, t('links.softwares.desconectado'))
  // Nasce só no VertaTask, com a lista Geral; o push cria a pasta no ClickUp junto com a primeira tarefa.
  const criarPasta = () => executar(async () => {
    const { data, error } = await supabase.from('tarefas_pastas').insert({ nome: project.companyName, project_id: project.id, posicao: Date.now() }).select().single()
    falhou({ error })
    falhou(await supabase.from('tarefas_listas').insert({ pasta_id: data.id, nome: 'Geral', statuses: STATUSES_PADRAO, posicao: 0 }))
  }, t('links.softwares.pastaCriada'))

  const conectarClickUp = (p) => executar(async () => { updateProject(project.id, await camposClickUp(p)) }, t('links.softwares.clickupConectado'))
  const desconectarClickUp = () => executar(async () => { updateProject(project.id, SEM_CLICKUP) }, t('links.softwares.desconectado'))

  const carregando = pasta === undefined
  const cuDiverge = project.clickupFolderId && pasta?.clickup_folder_id && pasta.clickup_folder_id !== project.clickupFolderId
  const cuPendente = !project.clickupFolderId && pasta && !pasta.clickup_folder_id
  const urlCu = urlClickUpPasta({ clickup_folder_id: project.clickupFolderId }) || project.clickupListUrl?.replace(/\s/g, '')
  const seletorDe = (tipo) => seletor === tipo && (
    <SeletorPasta
      atual={tipo === 'vertatask' ? pasta?.id : pastaCu?.id}
      soClickUp={tipo === 'clickup'}
      donoDe={(p) => {
        const dono = tipo === 'vertatask' ? p.project_id : projects.find((x) => x.clickupFolderId && x.clickupFolderId === p.clickup_folder_id)?.id
        return dono && dono !== project.id ? nomeProjeto(dono) : null
      }}
      onEscolher={tipo === 'vertatask' ? conectarPasta : conectarClickUp}
      onFechar={() => setSeletor(null)}
    />
  )
  const botaoConectar = (tipo) => (
    <button type="button" onMouseDown={(e) => seletor === tipo && e.stopPropagation()} onClick={() => setSeletor((s) => (s === tipo ? null : tipo))} disabled={salvando} className="btn-secondary btn-sm">
      {salvando && <Loader2 className="w-4 h-4 animate-spin" />}{t('links.softwares.conectar')}
    </button>
  )

  return (
    <>
      <CartaoSoftware
        app="vertatask" nome="VertaTask" proposito={t('links.softwares.propVertatask')}
        status={pasta ? 'ok' : 'vazio'}
        acoes={pasta && [
          { id: 'trocar', label: t('links.softwares.trocarPasta'), onClick: () => setSeletor('vertatask') },
          { id: 'desconectar', label: t('links.softwares.desconectar'), perigo: true, onClick: desconectarPasta },
        ]}
        ancora={seletorDe('vertatask')}
        rodape={!carregando && !pasta && <>
          {botaoConectar('vertatask')}
          <button type="button" onClick={criarPasta} disabled={salvando} className="btn-ghost btn-sm"><Plus className="w-4 h-4" /> {t('links.softwares.criarPasta')}</button>
        </>}
      >
        {carregando ? <p className="text-xs text-rl-muted">{t('links.softwares.carregando')}</p>
          : pasta ? <Recurso interno href={`/tarefas?pasta=${pasta.id}${lista ? `&lista=${lista.id}` : ''}`} titulo={pasta.nome} detalhe={lista?.nome && t('links.softwares.lista', { nome: lista.nome })} />
            : <p className="text-xs text-rl-muted">{t('links.softwares.semPasta')}</p>}
      </CartaoSoftware>

      <CartaoSoftware
        app="clickup" nome="ClickUp" proposito={t('links.softwares.propClickup')}
        status={cuDiverge || cuPendente ? 'atencao' : project.clickupFolderId ? 'ok' : 'vazio'}
        statusTexto={cuPendente ? t('links.softwares.status.pendente') : undefined}
        acoes={project.clickupFolderId && [
          { id: 'trocar', label: t('links.softwares.trocarPasta'), onClick: () => setSeletor('clickup') },
          { id: 'desconectar', label: t('links.softwares.desconectar'), perigo: true, onClick: desconectarClickUp },
        ]}
        ancora={seletorDe('clickup')}
        rodape={!carregando && !project.clickupFolderId && !cuPendente && (
          pasta?.clickup_folder_id
            ? <button type="button" onClick={() => conectarClickUp(pasta)} disabled={salvando} className="btn-secondary btn-sm">{t('links.softwares.usarPasta', { nome: pasta.nome })}</button>
            : botaoConectar('clickup')
        )}
      >
        {project.clickupFolderId
          ? <Recurso href={urlCu} titulo={pastaCu?.nome || t('links.softwares.pastaClickup')} detalhe={pastaCu && pastaCu.id === pasta?.id ? t('links.softwares.mesmaPasta') : null} />
          : <p className="text-xs text-rl-muted">{t(cuPendente ? 'links.softwares.cuPendente' : 'links.softwares.semClickup')}</p>}
        {cuDiverge && (
          <p className="text-xs text-rl-gold">
            {t('links.softwares.cuDiverge')}{' '}
            <button type="button" onClick={() => conectarClickUp(pasta)} className="font-semibold text-rl-purple hover:underline">{t('links.softwares.usarPasta', { nome: pasta.nome })}</button>
          </p>
        )}
      </CartaoSoftware>
    </>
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
  const conectados = [pastas.pasta, project.clickupFolderId, project.gchatEspaco, temCanal('meta'), temCanal('google'), project.dashboardUrl]

  return (
    <Section
      className="relative z-10"
      title={t('links.softwares.titulo')}
      subtitle={t('links.softwares.sub')}
      right={<Pill cor="muted">{t('links.softwares.contador', { n: conectados.filter(Boolean).length, total: conectados.length })}</Pill>}
    >
      {/* em pares: tarefas (VertaTask | ClickUp), anúncios (Meta | Google), comunicação e dados (Chat | Looker) */}
      <div className="grid gap-3 sm:grid-cols-2">
        <CartoesPasta project={project} pastas={pastas} showToast={showToast} />
        {dash && <CartaoAnuncios canal="meta" project={project} dash={dash} ids={ids} showToast={showToast} />}
        {dash && <CartaoAnuncios canal="google" project={project} dash={dash} ids={ids} showToast={showToast} />}
        {onVincularGrupo && <GrupoChat project={project} onVincular={onVincularGrupo} />}
        <CartaoDashboard project={project} showToast={showToast} />
      </div>
      <Toast toast={toast} />
    </Section>
  )
}
