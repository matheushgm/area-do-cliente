// Grupo do Google Chat do cliente (Cliente › Links): guarda o id do grupo em projects_v2.gchat_espaco, para onde
// vai o aviso de ata pronta (grupoDoCliente em api/_meet.js). A lista são os grupos em que o app VertaTask está.
import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Loader2, Plus, Search } from 'lucide-react'
import { apiFetch } from '../lib/api'
import { useI18n } from '../i18n'
import CartaoSoftware, { Recurso } from './UI/CartaoSoftware'

const normalizar = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
export const urlDoGrupo = (id) => `https://chat.google.com/room/${id.replace('spaces/', '')}`

// A chave do Google só existe em produção: no desenvolvimento, sem a API, a lista vem da fixture gitignored
// src/dev/fixtures/gchat-grupos.json ({ grupos, sugeridos: { projectId: id } }).
const fixtures = import.meta.env.DEV ? import.meta.glob('../dev/fixtures/gchat-grupos.json') : {}

async function lerGrupos(projectId) {
  try { return await apiFetch(`/api/gchat-espaco?projeto=${projectId}`) } catch (e) {
    const fixture = Object.values(fixtures)[0]
    if (!fixture) throw e
    const { grupos, sugeridos } = (await fixture()).default
    return { grupos, sugerido: sugeridos[projectId] || null }
  }
}

function Seletor({ dados, erro, atual, onEscolher, onFechar }) {
  const { t } = useI18n()
  const [busca, setBusca] = useState('')
  const ref = useRef(null)
  useEffect(() => {
    const fora = (e) => { if (ref.current && !ref.current.contains(e.target)) onFechar() }
    const esc = (e) => { if (e.key === 'Escape') onFechar() }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc) }
  }, [onFechar])
  const opcoes = useMemo(() => {
    const q = normalizar(busca.trim())
    return (dados?.grupos || []).filter((g) => g.id !== atual && (!q || normalizar(g.nome).includes(q)))
  }, [dados, atual, busca])

  return (
    <div ref={ref} className="absolute right-0 top-full mt-1.5 z-30 w-[360px] max-w-[calc(100vw-2rem)] glass-card border border-rl-border shadow-xl p-1.5">
      <div className="relative mb-1">
        <Search className="w-4 h-4 text-rl-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t('links.grupo.buscar')} aria-label={t('links.grupo.buscar')} className="input-field !py-2 !pl-9 !pr-3" />
      </div>
      <div className="max-h-72 overflow-y-auto">
        {!dados && !erro && (
          <p className="text-xs text-rl-muted text-center py-4 flex items-center justify-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {t('links.grupo.carregando')}</p>
        )}
        {erro && <p className="text-xs text-rl-red text-center px-3 py-4">{erro}</p>}
        {dados && !opcoes.length && <p className="text-xs text-rl-muted text-center px-3 py-4">{t('links.grupo.nenhumEncontrado')}</p>}
        {opcoes.map((g) => (
          <button key={g.id} type="button" disabled={g.externo} onClick={() => onEscolher(g)} className="w-full px-3 py-2 rounded-lg text-left hover:bg-rl-surface transition-colors disabled:opacity-60 disabled:hover:bg-transparent">
            <span className="block text-sm text-rl-text truncate">{g.nome}</span>
            {g.externo && <span className="block text-xs text-rl-gold">{t('links.grupo.externo')}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function GrupoChat({ project, onVincular }) {
  const { t } = useI18n()
  const [abrir, setAbrir] = useState(false)
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState(null)
  const [criando, setCriando] = useState(false)
  useEffect(() => {
    let vivo = true
    setDados(null)
    setErro(null)
    lerGrupos(project.id).then((d) => { if (vivo) setDados(d) }, (e) => { if (vivo) setErro(e.message) })
    return () => { vivo = false }
  }, [project.id])

  const id = project.gchatEspaco
  const grupo = dados?.grupos.find((g) => g.id === id)
  const sugerido = !id && dados?.grupos.find((g) => g.id === dados.sugerido)
  const aviso = id && dados && (!grupo ? t('links.grupo.semApp') : grupo.externo ? t('links.grupo.comExterno') : null)
  const escolher = (g) => { setAbrir(false); onVincular(g) }

  // Cria o grupo com o nome do cliente e o squad dentro, como o onboarding (POST /api/gchat-espaco).
  async function criar() {
    setCriando(true)
    setErro(null)
    try {
      const r = await apiFetch('/api/gchat-espaco', { body: { nome: project.companyName, squadId: project.squad || null } })
      if (r?.espaco) onVincular({ id: r.espaco, nome: project.companyName })
    } catch (e) { setErro(e.message) } finally { setCriando(false) }
  }

  const status = !id ? 'vazio' : aviso ? 'atencao' : 'ok'
  return (
    <CartaoSoftware
      app="gchat" nome="Google Chat" proposito={t('links.grupo.proposito')}
      status={status}
      acoes={id && [
        { id: 'trocar', label: t('links.grupo.trocar'), onClick: () => setAbrir(true) },
        { id: 'desconectar', label: t('links.softwares.desconectar'), perigo: true, onClick: () => onVincular(null) },
      ]}
      ancora={abrir && <Seletor dados={dados} erro={erro} atual={id} onEscolher={escolher} onFechar={() => setAbrir(false)} />}
      rodape={!id && <>
        {/* o mousedown não chega ao "clique fora" do seletor, senão ele fecharia e reabriria */}
        <button type="button" onMouseDown={(e) => abrir && e.stopPropagation()} onClick={() => setAbrir((v) => !v)} aria-expanded={abrir} className="btn-secondary btn-sm">
          {t('links.softwares.conectar')}
        </button>
        <button type="button" onClick={criar} disabled={criando} className="btn-ghost btn-sm">
          {criando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} {t('links.grupo.criar')}
        </button>
      </>}
    >
      {id
        ? <Recurso href={urlDoGrupo(id)} titulo={grupo?.nome || project.gchatEspacoNome || id} />
        : <p className="text-xs text-rl-muted">{t('links.grupo.semVinculo')}</p>}
      {sugerido && (
        <div className="rounded-lg border border-rl-purple/30 bg-rl-purple/10 px-3 py-2 text-xs text-rl-text">
          {t('links.grupo.sugestao', { nome: sugerido.nome })}{' '}
          <button type="button" onClick={() => escolher(sugerido)} className="font-semibold text-rl-purple hover:underline">{t('links.grupo.usar')}</button>
        </div>
      )}
      {aviso && <p className="text-xs text-rl-gold flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" /> {aviso}</p>}
      {erro && !abrir && <p className="text-xs text-rl-red">{erro}</p>}
    </CartaoSoftware>
  )
}
