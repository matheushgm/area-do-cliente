import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  Calculator, Plus, Briefcase, Package, Cloud, Loader2, AlertTriangle, CheckCircle2,
} from 'lucide-react'
import PrecificacaoCard from '../components/Precificacao/PrecificacaoCard'
import PrecificacaoItemModal from '../components/Precificacao/PrecificacaoItemModal'
import { useI18n, idiomaAtual, t as tSolto } from '../i18n'
import Tabs from '../components/UI/Tabs'
import EmptyState from '../components/UI/EmptyState'

const EMPTY = { servicos: [], produtos: [], saas: [] }

// Rótulos por aba (botões, contadores e estados vazios): ferramentasPublicas.precificacao.*.<aba>.

function SaveBadge({ status }) {
  const { t } = useI18n()
  if (status === 'saving') return (
    <span className="flex items-center gap-1.5 text-xs text-rl-muted">
      <Loader2 className="w-3 h-3 animate-spin" /> {t('ferramentasPublicas.salvando')}
    </span>
  )
  if (status === 'saved') return (
    <span className="flex items-center gap-1.5 text-xs text-rl-green">
      <CheckCircle2 className="w-3 h-3" /> {t('ferramentasPublicas.salvo')}
    </span>
  )
  return null
}

export default function PrecificacaoPublico() {
  const { token } = useParams()
  const { t } = useI18n()
  const [loading, setLoading]       = useState(true)
  const [error,   setError]         = useState(null)
  const [company, setCompany]       = useState('')
  const [data,    setData]          = useState(EMPTY)   // { servicos, produtos }
  const [tab,     setTab]           = useState('servicos')
  const [editingItem, setEditingItem] = useState(null)  // item | {} (novo) | null (fechado)
  const [saveStatus, setSaveStatus] = useState('idle')
  const debounceRef = useRef(null)

  const items = data[tab] || []

  // ── Load ───────────────────────────────────────────────────────────────
  useEffect(() => {
    async function load() {
      try {
        const res  = await fetch(`/api/precificacao-form?token=${encodeURIComponent(token)}`, { headers: { 'X-Idioma': idiomaAtual() } })
        const body = await res.json()
        if (!res.ok) throw new Error(body.error || tSolto('ferramentasPublicas.erroCarregar'))
        setCompany(body.companyName || '')
        setData({
          servicos: Array.isArray(body.precificacao?.servicos) ? body.precificacao.servicos : [],
          produtos: Array.isArray(body.precificacao?.produtos) ? body.precificacao.produtos : [],
          saas:     Array.isArray(body.precificacao?.saas)     ? body.precificacao.saas     : [],
        })
      } catch (e) {
        setError(e.message)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [token])

  // ── Debounced save ─────────────────────────────────────────────────────
  const scheduleSave = useCallback((next) => {
    clearTimeout(debounceRef.current)
    setSaveStatus('saving')
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch('/api/precificacao-form', {
          method:  'PATCH',
          headers: { 'Content-Type': 'application/json', 'X-Idioma': idiomaAtual() },
          body:    JSON.stringify({ token, precificacao: next }),
        })
        if (!res.ok) throw new Error()
        setSaveStatus('saved')
        setTimeout(() => setSaveStatus('idle'), 2500)
      } catch {
        setSaveStatus('idle')
      }
    }, 1000)
  }, [token])

  function persist(next) {
    setData(next)
    scheduleSave(next)
  }

  function handleSaveItem(item) {
    const list = data[tab] || []
    const exists = list.some((x) => x.id === item.id)
    const nextList = exists
      ? list.map((x) => (x.id === item.id ? item : x))
      : [...list, item]
    persist({ ...data, [tab]: nextList })
    setEditingItem(null)
  }

  function handleDeleteItem(id) {
    const list = data[tab] || []
    persist({ ...data, [tab]: list.filter((x) => x.id !== id) })
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-rl-bg flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-8 h-8 text-rl-gold animate-spin" />
          <p className="text-rl-muted text-sm">{t('ferramentasPublicas.carregando')}</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-rl-bg flex items-center justify-center p-6">
        <div className="glass-card p-8 max-w-md w-full text-center space-y-4">
          <AlertTriangle className="w-10 h-10 text-red-400 mx-auto" />
          <h2 className="text-lg font-bold text-rl-text">{t('ferramentasPublicas.linkInvalido')}</h2>
          <p className="text-sm text-rl-muted">{error}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-rl-bg">
      {/* Header */}
      <div className="border-b border-rl-border bg-white/85 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rl-gold/10 flex items-center justify-center shrink-0">
              <Calculator className="w-5 h-5 text-rl-gold" />
            </div>
            <div className="min-w-0">
              <p className="text-2xs uppercase tracking-wider text-rl-muted font-bold">{t('ferramentasPublicas.precificacao.eyebrow')}</p>
              <h1 className="text-base font-black text-rl-text leading-tight truncate">{company}</h1>
            </div>
          </div>
          <SaveBadge status={saveStatus} />
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
        {/* Instrução */}
        <div className="glass-card p-5 border-l-4 border-rl-gold/50">
          <p className="text-sm text-rl-text font-semibold mb-1">{t('ferramentasPublicas.comoPreencher')}</p>
          <p className="text-sm text-rl-muted leading-relaxed">
            {t('ferramentasPublicas.precificacao.instrucao')}
          </p>
        </div>

        {/* Tabs */}
        <Tabs
          valor={tab} onChange={setTab}
          opcoes={[
            { id: 'servicos', label: t('ferramentasPublicas.precificacao.abas.servicos'), icon: Briefcase, n: data.servicos?.length || null },
            { id: 'produtos', label: t('ferramentasPublicas.precificacao.abas.produtos'), icon: Package, n: data.produtos?.length || null },
            { id: 'saas', label: t('ferramentasPublicas.precificacao.abas.saas'), icon: Cloud, n: data.saas?.length || null },
          ]}
        />

        {/* Botão novo item */}
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-rl-muted">
            {t(`ferramentasPublicas.precificacao.contagem.${tab}`, { count: items.length })}
          </p>
          <button
            onClick={() => setEditingItem({})}
            className="btn-primary"
          >
            <Plus className="w-4 h-4" /> {t(`ferramentasPublicas.precificacao.novo.${tab}`)}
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

        {/* Rodapé */}
        <div className="pt-2 pb-8 text-center">
          <p className="text-xs text-rl-muted">{t('ferramentasPublicas.salvoAuto')}</p>
          <p className="text-xs text-rl-muted/60 mt-1">{t('ferramentasPublicas.copyright', { ano: new Date().getFullYear() })}</p>
        </div>
      </div>

      {/* Modal */}
      {editingItem !== null && (
        <PrecificacaoItemModal
          mode={tab}
          initial={editingItem.id ? editingItem : null}
          onSave={handleSaveItem}
          onClose={() => setEditingItem(null)}
        />
      )}
    </div>
  )
}

// ─── Subcomponentes ──────────────────────────────────────────────────────────
function Vazio({ mode, onCreate }) {
  const { t } = useI18n()
  const Icon = mode === 'servicos' ? Briefcase : mode === 'saas' ? Cloud : Package
  return (
    <EmptyState
      caixa icon={<Icon className="w-8 h-8" />} title={t(`ferramentasPublicas.precificacao.vazio.${mode}`)} subtitle={mode === 'saas' ? t('ferramentasPublicas.precificacao.vazioTextoSaas') : t('ferramentasPublicas.precificacao.vazioTexto')}
      action={<button type="button" onClick={onCreate} className="btn-primary"><Plus className="w-4 h-4" /> {t(`ferramentasPublicas.precificacao.primeiro.${mode}`)}</button>}
    />
  )
}
