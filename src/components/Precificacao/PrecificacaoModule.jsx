import { useState } from 'react'
import { Calculator, Plus, Briefcase, Package, Cloud, Link2, Check } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useToast } from '../../hooks/useToast'
import Toast from '../UI/Toast'
import PrecificacaoCard from './PrecificacaoCard'
import PrecificacaoItemModal from './PrecificacaoItemModal'
import { useI18n } from '../../i18n'
import Tabs from '../UI/Tabs'
import EmptyState from '../UI/EmptyState'

const EMPTY = { servicos: [], produtos: [], saas: [] }

export default function PrecificacaoModule({ project }) {
  const { updateProject } = useApp()
  const { toast, showToast } = useToast()
  const { t } = useI18n()

  const persisted = project.precificacao || EMPTY
  const [tab, setTab] = useState('servicos')          // 'servicos' | 'produtos'
  const [editingItem, setEditingItem] = useState(null) // item ou {} (novo) ou null (fechado)
  const [copied, setCopied] = useState(false)

  const items = persisted[tab] || []

  function persist(next) {
    updateProject(project.id, { precificacao: next })
  }

  // Token de compartilhamento — mesmo client_share_token usado por CRM/B2C/B2B/Matriz
  function getOrCreateShareToken() {
    if (project.clientShareToken) return project.clientShareToken
    const token = crypto.randomUUID()
    updateProject(project.id, { clientShareToken: token })
    return token
  }

  function handleShare() {
    const token = getOrCreateShareToken()
    if (!token) return
    const url = `${window.location.origin}/precificacao/${token}`
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
      showToast(t('precificacao.linkCopiadoToast'))
    }).catch(() => showToast(t('precificacao.linkToast', { url })))
  }

  function handleSaveItem(item) {
    const list = persisted[tab] || []
    const exists = list.some((x) => x.id === item.id)
    const nextList = exists
      ? list.map((x) => (x.id === item.id ? item : x))
      : [...list, item]
    persist({ ...persisted, [tab]: nextList })
    setEditingItem(null)
    showToast(exists ? t('precificacao.itemAtualizado') : t('precificacao.itemSalvo'))
  }

  function handleDeleteItem(id) {
    const list = persisted[tab] || []
    const nextList = list.filter((x) => x.id !== id)
    persist({ ...persisted, [tab]: nextList })
    showToast(t('precificacao.itemRemovido'))
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start gap-3 flex-wrap">
        <div className="w-11 h-11 rounded-xl bg-rl-gold/10 flex items-center justify-center shrink-0">
          <Calculator className="w-5 h-5 text-rl-gold" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="text-xl font-black text-rl-text leading-tight">{t('precificacao.titulo')}</h2>
          <p className="text-sm text-rl-subtle mt-0.5">
            {t('precificacao.descricao')}
          </p>
        </div>
        <button
          onClick={handleShare}
          className={`btn-secondary btn-sm shrink-0 ${copied ? 'bg-rl-green/10 border-rl-green/30 text-rl-green' : ''}`}
          title={t('precificacao.compartilharTitle')}
        >
          {copied
            ? <><Check className="w-4 h-4" /> {t('precificacao.linkCopiado')}</>
            : <><Link2 className="w-4 h-4" /> {t('precificacao.compartilhar')}</>
          }
        </button>
      </div>

      {/* Tabs */}
      <Tabs
        valor={tab} onChange={setTab}
        opcoes={[
          { id: 'servicos', label: t('precificacao.abas.servicos'), icon: Briefcase, n: persisted.servicos?.length || null },
          { id: 'produtos', label: t('precificacao.abas.produtos'), icon: Package, n: persisted.produtos?.length || null },
          { id: 'saas', label: t('precificacao.abas.saas'), icon: Cloud, n: persisted.saas?.length || null },
        ]}
      />

      {/* Botão novo item */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-rl-muted">
          {t(`precificacao.contagem.${tab}`, { count: items.length })}
        </p>
        <button
          onClick={() => setEditingItem({})}
          className="btn-primary"
        >
          <Plus className="w-4 h-4" /> {t(`precificacao.novo.${tab}`)}
        </button>
      </div>

      {/* Lista */}
      {items.length === 0 ? (
        <Vazio mode={tab} onCreate={() => setEditingItem({})} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {items.map((item) => (
            <PrecificacaoCard
              key={item.id}
              item={item}
              mode={tab}
              onEdit={() => setEditingItem(item)}
              onDelete={() => handleDeleteItem(item.id)}
            />
          ))}
        </div>
      )}

      {/* Modal */}
      {editingItem !== null && (
        <PrecificacaoItemModal
          mode={tab}
          initial={editingItem.id ? editingItem : null}
          onSave={handleSaveItem}
          onClose={() => setEditingItem(null)}
        />
      )}

      <Toast toast={toast} />
    </div>
  )
}

// ─── Subcomponentes ──────────────────────────────────────────────────────────
function Vazio({ mode, onCreate }) {
  const { t } = useI18n()
  const Icon = mode === 'servicos' ? Briefcase : mode === 'saas' ? Cloud : Package
  return (
    <EmptyState
      caixa icon={<Icon className="w-8 h-8" />} title={t(`precificacao.vazio.${mode}`)} subtitle={mode === 'saas' ? t('precificacao.vazioSaas') : t('precificacao.vazioItem')}
      action={<button type="button" onClick={onCreate} className="btn-primary"><Plus className="w-4 h-4" /> {t(`precificacao.adicionarPrimeiro.${mode}`)}</button>}
    />
  )
}
