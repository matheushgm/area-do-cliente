// Busca geral (paleta): Ctrl+K ou o botão "Buscar" da sidebar, aberta pelo AppLayout e carregada
// sob demanda. Fase 1: clientes, seções do cliente, pastas e listas do VertaTask, contas do
// Dashboard, pessoas e páginas, sem consulta de busca no banco. As regras ficam em src/lib/buscaGeral.js.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Building2, FolderOpen, BarChart3, User, Compass, Folder, List } from 'lucide-react'
import Modal from './UI/Modal'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n'
import { supabase } from '../lib/supabase'
import { MENU_CLIENTE } from './ProjetoHub/MenuCliente'
import { paginasDaBusca } from './AppSidebar'
import { slugFromSection } from '../lib/clientSections'
import { montarIndice, buscar } from '../lib/buscaGeral'
import ptCliente from '../i18n/locales/pt/cliente'
import enCliente from '../i18n/locales/en/cliente'
import ptMenu from '../i18n/locales/pt/menuCliente'
import enMenu from '../i18n/locales/en/menuCliente'
import ptSidebar from '../i18n/locales/pt/sidebar'
import enSidebar from '../i18n/locales/en/sidebar'

const ICONES = { cliente: Building2, secao: FolderOpen, pasta: Folder, lista: List, conta: BarChart3, pessoa: User, pagina: Compass }

// Seção e página casam pelo rótulo nos dois idiomas, qualquer que seja o da tela.
const DICS = [{ cliente: ptCliente, menuCliente: ptMenu, sidebar: ptSidebar }, { cliente: enCliente, menuCliente: enMenu, sidebar: enSidebar }]
const nosDois = (chave) => DICS.map((d) => chave.split('.').reduce((o, k) => o?.[k], d) || '').join(' ')

// Seções do menu do cliente com endereço próprio. As abas do hub ('aba:…') ainda não têm link.
const FORA = new Set(['ferramentas'])
const CHAVE_MODULO = { 'banco-midia': 'bancoMidia' }
const SECOES = MENU_CLIENTE.flatMap((m) => m.grupos.flatMap((g) => g.itens))
  .map((it) => (typeof it === 'string' ? { id: it } : it))
  .filter((it) => !FORA.has(it.id) && slugFromSection(it.id))
  .map((it) => ({ slug: slugFromSection(it.id), chave: it.label || `cliente.modulos.${CHAVE_MODULO[it.id] || it.id}` }))

// Só as chaves: o nome sai do índice de quem está logado, então nada de cliente fica gravado no navegador
// e o que a pessoa não enxerga (ou outra pessoa abriu neste navegador) não aparece.
const RECENTES = 'busca.recentes'
const lerRecentes = () => { try { return (JSON.parse(localStorage.getItem(RECENTES)) || []).filter((c) => typeof c === 'string') } catch { return [] } }
const guardarRecente = (chave) => {
  try { localStorage.setItem(RECENTES, JSON.stringify([chave, ...lerRecentes().filter((c) => c !== chave)].slice(0, 5))) } catch { /* noop */ }
}

export function Paleta({ indice, onClose }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [ativo, setAtivo] = useState(0)
  const [chaves] = useState(lerRecentes)
  const recentes = useMemo(() => chaves.map((c) => indice.find((i) => i.chave === c)).filter(Boolean), [chaves, indice])

  const grupos = useMemo(
    () => (q.trim() ? buscar(indice, q) : recentes.length ? [{ tipo: 'recentes', itens: recentes }] : []),
    [indice, q, recentes],
  )
  const plano = grupos.flatMap((g) => g.itens)
  const abrir = (item) => { if (!item) return; guardarRecente(item.chave); onClose(); navigate(item.to) }
  const tecla = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); abrir(plano[ativo]) }
    const passo = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (passo && plano.length) { e.preventDefault(); setAtivo((a) => (a + passo + plano.length) % plano.length) }
  }

  return (
    <Modal onClose={onClose} maxWidth="xl" className="!p-0 overflow-hidden self-start mt-[12vh]" aria-label={t('busca.titulo')}>
      <div className="flex items-center gap-2.5 px-4 border-b border-rl-border">
        <Search className="w-4 h-4 shrink-0 text-rl-muted" />
        <input
          autoFocus
          value={q}
          onChange={(e) => { setQ(e.target.value); setAtivo(0) }}
          onKeyDown={tecla}
          placeholder={t('busca.placeholder')}
          aria-label={t('busca.titulo')}
          role="combobox"
          aria-expanded={plano.length > 0}
          aria-controls="busca-resultados"
          aria-activedescendant={plano[ativo] ? `busca-${ativo}` : undefined}
          className="flex-1 min-w-0 py-3.5 bg-transparent text-sm text-rl-text placeholder:text-rl-muted outline-none"
        />
      </div>
      <div id="busca-resultados" role="listbox" aria-label={t('busca.resultados')} className="max-h-[55vh] overflow-y-auto p-2">
        {!plano.length && (
          <p className="px-3 py-6 text-13 text-rl-muted text-center">{q.trim() ? t('busca.nada', { q: q.trim() }) : t('busca.dica')}</p>
        )}
        {grupos.map((g) => (
          <div key={g.tipo} role="group" aria-label={t(`busca.grupos.${g.tipo}`)} className="mb-1">
            <p className="px-3 pt-2 pb-1 text-2xs font-semibold uppercase tracking-wide text-rl-muted">{t(`busca.grupos.${g.tipo}`)}</p>
            {g.itens.map((item) => {
              const n = plano.indexOf(item)
              const Icone = ICONES[item.tipo] || Search
              return (
                <button
                  key={item.chave}
                  id={`busca-${n}`}
                  role="option"
                  aria-selected={n === ativo}
                  ref={n === ativo ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                  onMouseMove={() => setAtivo(n)}
                  onClick={() => abrir(item)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-sm ${n === ativo ? 'bg-rl-purple/10 text-rl-text' : 'text-rl-subtle'}`}
                >
                  <Icone className={`w-4 h-4 shrink-0 ${n === ativo ? 'text-rl-purple' : 'text-rl-muted'}`} />
                  <span className="truncate">{item.titulo}</span>
                  {item.sub && <span className="ml-auto pl-3 shrink-0 max-w-[45%] truncate text-xs text-rl-muted">{item.sub}</span>}
                </button>
              )
            })}
          </div>
        ))}
      </div>
      <p className="px-4 py-2 border-t border-rl-border text-2xs text-rl-muted">{t('busca.atalhos')}</p>
    </Modal>
  )
}

export default function BuscaGeral({ onClose }) {
  const { user, projects, teamMembers } = useApp()
  const { t } = useI18n()
  // Lidos a cada abertura, em leituras pequenas: contas do Dashboard (conta + canal, e o vínculo com o
  // cliente) e pastas e listas do VertaTask. A que falhar só deixa o grupo dela de fora.
  // O usuário só VertaTask fica só com pastas e listas (a RLS já limita às dos clientes dele).
  const restrito = !!user?.restrito
  const [lido, setLido] = useState({})
  useEffect(() => {
    let vivo = true
    const ler = (chave, consulta) => consulta.then(({ data }) => { if (vivo && data) setLido((x) => ({ ...x, [chave]: data })) }, () => {})
    ler('pastas', supabase.from('tarefas_pastas').select('id,nome,project_id,espaco').eq('arquivada', false))
    ler('listas', supabase.from('tarefas_listas').select('id,nome,pasta_id,dono_id').eq('arquivada', false))
    if (!restrito) {
      ler('contas', supabase.from('dash_accounts_public').select('channel,account'))
      ler('vinculos', supabase.from('dashboard_accounts_public').select('account_name,project_id,hidden,hidden_channels'))
    }
    return () => { vivo = false }
  }, [restrito])

  const indice = useMemo(() => montarIndice(restrito ? { pastas: lido.pastas, listas: lido.listas } : {
    projetos: projects,
    secoes: SECOES.map((s) => ({ slug: s.slug, titulo: t(s.chave), busca: nosDois(s.chave) })),
    paginas: paginasDaBusca(user).map((p) => ({ to: p.to, titulo: t(p.label), busca: nosDois(p.label) })),
    pessoas: teamMembers,
    ...lido,
    admin: user?.role === 'admin',
    // `t` muda com o idioma, e os títulos com ele
  }), [projects, teamMembers, lido, user, restrito, t])

  return <Paleta indice={indice} onClose={onClose} />
}
