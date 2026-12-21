import { fmtCurrency } from '../lib/utils'
import { useState, useEffect, useCallback } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import {
  KanbanSquare, Plus, X, Check, Trash2, Edit2,
  Phone, Mail, ChevronDown, Loader2,
} from 'lucide-react'
import { useI18n, t } from '../i18n'
import Modal from '../components/UI/Modal'

// ─── Constants (duplicated from CRMModule — standalone page, no shared import) ─

// `name` das etapas padrão é gravado em crm_data (dado, em português); o rótulo da
// categoria é traduzido na leitura (getter, mesmas chaves do CRMModule interno).
const CATEGORIES = [
  { id: 'lead_novo',    label: 'Lead Novo',        color: '#2563EB', bgClass: 'bg-rl-blue/10',   textClass: 'text-rl-blue',   borderClass: 'border-rl-blue/30'   },
  { id: 'conectado',    label: 'Lead Conectado',   color: '#0891B2', bgClass: 'bg-rl-cyan/10',   textClass: 'text-rl-cyan',   borderClass: 'border-rl-cyan/30'   },
  { id: 'qualificado',  label: 'Lead Qualificado', color: '#7C3AED', bgClass: 'bg-rl-purple/10', textClass: 'text-rl-purple', borderClass: 'border-rl-purple/30' },
  { id: 'oportunidade', label: 'Oportunidade',     color: '#B45309', bgClass: 'bg-rl-gold/10',  textClass: 'text-rl-gold',  borderClass: 'border-rl-gold/30'  },
  { id: 'venda',        label: 'Venda',            color: '#16A34A', bgClass: 'bg-rl-green/10',  textClass: 'text-rl-green',  borderClass: 'border-rl-green/30'  },
]

const DEFAULT_STAGES = CATEGORIES.map((c, i) => ({
  id: crypto.randomUUID(),
  name: c.label,
  category: c.id,
  color: c.color,
  order: i,
}))

for (const c of CATEGORIES) Object.defineProperty(c, 'label', { get: () => t(`crm.categorias.${c.id}`), enumerable: true })
const CAT_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]))

function initCRM(existing) {
  if (existing?.stages?.length) return existing
  return { stages: DEFAULT_STAGES, contacts: [] }
}

// ─── Contact Card ─────────────────────────────────────────────────────────────

function ContactCard({ contact, onDelete, onDragStart }) {
  const { t } = useI18n()
  return (
    <div
      draggable
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; onDragStart(contact.id) }}
      className="group bg-rl-card rounded-xl border border-rl-border p-3 shadow-sm cursor-grab active:cursor-grabbing select-none"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-rl-text leading-tight">{contact.nome}</p>
        <button
          onClick={() => onDelete(contact.id)}
          title={t('crm.removerContato')}
          className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-rl-muted hover:text-rl-red transition-all shrink-0"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
      {contact.valor > 0 && (
        <p className="text-xs font-bold text-rl-green mt-1">{fmtCurrency(contact.valor)}</p>
      )}
      {contact.email && (
        <p className="text-2xs text-rl-muted flex items-center gap-1 mt-1 truncate">
          <Mail className="w-3 h-3 shrink-0" />{contact.email}
        </p>
      )}
      {contact.telefone && (
        <p className="text-2xs text-rl-muted flex items-center gap-1 truncate">
          <Phone className="w-3 h-3 shrink-0" />{contact.telefone}
        </p>
      )}
    </div>
  )
}

// ─── Add Contact Form ─────────────────────────────────────────────────────────

function AddContactForm({ onAdd, onCancel }) {
  const { t } = useI18n()
  const [form, setForm] = useState({ nome: '', email: '', telefone: '', valor: '' })
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  function handleSubmit(e) {
    e.preventDefault()
    if (!form.nome.trim()) return
    onAdd({
      id: crypto.randomUUID(),
      nome: form.nome.trim(),
      email: form.email.trim(),
      telefone: form.telefone.trim(),
      valor: parseFloat(form.valor.replace(',', '.')) || 0,
      createdAt: new Date().toISOString(),
    })
  }

  const inputClass = 'w-full border border-rl-border rounded-lg px-3 py-2 text-xs text-rl-text placeholder:text-rl-muted outline-none focus:border-rl-purple focus:ring-1 focus:ring-rl-purple/30'

  return (
    <form onSubmit={handleSubmit} className="bg-rl-card rounded-xl border border-rl-border p-3 space-y-2 shadow-sm">
      <input autoFocus value={form.nome} onChange={(e) => set('nome', e.target.value)} placeholder={t('crm.form.nome')} className={inputClass} required />
      <input value={form.email} onChange={(e) => set('email', e.target.value)} placeholder={t('crm.form.email')} type="email" className={inputClass} />
      <input value={form.telefone} onChange={(e) => set('telefone', e.target.value)} placeholder={t('crm.form.telefone')} className={inputClass} />
      <input value={form.valor} onChange={(e) => set('valor', e.target.value)} placeholder={t('crm.form.valor')} className={inputClass} />
      <div className="flex gap-2">
        <button type="submit" className="flex-1 bg-rl-fill hover:bg-rl-fill-hover text-white text-xs py-1.5 rounded-lg flex items-center justify-center gap-1 transition-colors">
          <Check className="w-3 h-3" /> {t('comum.adicionar')}
        </button>
        <button type="button" onClick={onCancel} className="px-3 border border-rl-border rounded-lg text-rl-muted hover:bg-rl-surface transition-colors">
          <X className="w-3 h-3" />
        </button>
      </div>
    </form>
  )
}

// ─── Stage Modal ──────────────────────────────────────────────────────────────

function StageModal({ initial, onSave, onClose }) {
  const { t } = useI18n()
  const [name,     setName]     = useState(initial?.name     || '')
  const [category, setCategory] = useState(initial?.category || 'lead_novo')

  function handleSubmit(e) {
    e.preventDefault()
    if (!name.trim()) return
    onSave({ name: name.trim(), category, color: CAT_MAP[category].color })
    onClose()
  }

  return (
    <Modal onClose={onClose} maxWidth="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-rl-text">{initial ? t('crm.etapa.editar') : t('crm.etapa.nova')}</h3>
          <button type="button" onClick={onClose} aria-label={t('comum.fechar')}><X className="w-4 h-4 text-rl-muted" /></button>
        </div>
        <div>
          <label className="label-field">{t('crm.etapa.nome')}</label>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)}
            className="input-field w-full" required />
        </div>
        <div>
          <label className="label-field">{t('crm.etapa.categoria')}</label>
          <div className="relative">
            <select value={category} onChange={(e) => setCategory(e.target.value)}
              className="input-field w-full appearance-none pr-8">
              {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-rl-muted pointer-events-none" />
          </div>
          <div className={`mt-2 flex items-center gap-2 text-xs px-3 py-1.5 rounded-lg ${CAT_MAP[category].bgClass} ${CAT_MAP[category].textClass} border ${CAT_MAP[category].borderClass}`}>
            <span className="w-2 h-2 rounded-full" style={{ background: CAT_MAP[category].color }} />
            {CAT_MAP[category].label}
          </div>
        </div>
        <div className="flex gap-2">
          <button type="submit" className="btn-primary flex-1">{t('comum.salvar')}</button>
          <button type="button" onClick={onClose} className="btn-secondary">{t('comum.cancelar')}</button>
        </div>
      </form>
    </Modal>
  )
}

// ─── Kanban Column ────────────────────────────────────────────────────────────

function KanbanColumn({ stage, contacts, draggingId, onDragStart, onDrop, onAddContact, onDeleteContact, onEditStage, onDeleteStage }) {
  const { t } = useI18n()
  const [adding, setAdding] = useState(false)
  const [over,   setOver]   = useState(false)
  const cat = CAT_MAP[stage.category] || CATEGORIES[0]
  const total = contacts.reduce((s, c) => s + (c.valor || 0), 0)

  return (
    <div
      className={`flex flex-col min-w-[260px] w-[260px] rounded-2xl border transition-all ${
        over ? 'border-rl-purple bg-rl-purple/10' : 'border-rl-border bg-rl-surface'
      }`}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onDrop(stage.id) }}
    >
      <div className="p-3 border-b border-rl-border">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: stage.color }} />
            <span className="text-sm font-bold text-rl-text truncate">{stage.name}</span>
            <span className="text-2xs font-bold px-1.5 py-0.5 rounded-full bg-rl-card border border-rl-border text-rl-muted shrink-0">{contacts.length}</span>
          </div>
          <div className="flex gap-1 shrink-0">
            <button onClick={() => onEditStage(stage)} title={t('crm.etapa.editar')} className="p-1 rounded text-rl-muted hover:text-rl-subtle transition-colors">
              <Edit2 className="w-3 h-3" />
            </button>
            <button onClick={() => onDeleteStage(stage.id)} title={t('crm.etapa.excluir')} className="p-1 rounded text-rl-muted hover:text-rl-red transition-colors">
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>
        <div className={`mt-1.5 text-2xs px-2 py-0.5 rounded-full w-fit ${cat.bgClass} ${cat.textClass} border ${cat.borderClass}`}>
          {cat.label}
        </div>
        {total > 0 && <p className="text-2xs font-semibold text-rl-green mt-1">{fmtCurrency(total)}</p>}
      </div>

      <div className="flex-1 p-2 space-y-2 overflow-y-auto max-h-[420px]">
        {contacts.map((c) => (
          <div key={c.id} style={{ opacity: draggingId === c.id ? 0.4 : 1 }}>
            <ContactCard contact={c} onDelete={onDeleteContact} onDragStart={onDragStart} />
          </div>
        ))}
        {adding ? (
          <AddContactForm
            onAdd={(data) => { onAddContact(stage.id, data); setAdding(false) }}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <button
            onClick={() => setAdding(true)}
            className="w-full text-2xs text-rl-muted hover:text-rl-subtle border border-dashed border-rl-muted/40 hover:border-rl-purple rounded-xl py-2 transition-all flex items-center justify-center gap-1"
          >
            <Plus className="w-3 h-3" /> {t('crm.novoContato')}
          </button>
        )}
      </div>
    </div>
  )
}

// ─── Public CRM Page ──────────────────────────────────────────────────────────

export default function CRMPublico() {
  const { token } = useParams()
  const { t } = useI18n()
  const [companyName, setCompanyName] = useState('')
  const [projectId,   setProjectId]   = useState(null)
  const [crm,         setCRM]         = useState(null)
  const [loading,     setLoading]     = useState(true)
  const [notFound,    setNotFound]    = useState(false)
  const [versao,      setVersao]      = useState(null)   // updated_at lido: trava de versão ao gravar
  const [conflito,    setConflito]    = useState(false)
  const [draggingId,  setDraggingId]  = useState(null)
  const [stageModal,  setStageModal]  = useState(null)

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase
        .from('projects_v2')
        .select('id, company_name, crm_data, updated_at')
        .eq('client_share_token', token)
        .single()

      if (error || !data) { setNotFound(true); setLoading(false); return }

      setProjectId(data.id)
      setCompanyName(data.company_name)
      setCRM(initCRM(data.crm_data))
      setVersao(data.updated_at)
      setLoading(false)
    }
    load()
  }, [token])

  const save = useCallback(async (next) => {
    setCRM(next)
    // Só grava se ninguém (o time, pelo módulo interno) gravou desde a leitura; senão relê e avisa,
    // em vez de devolver o CRM inteiro por cima do que o outro mudou.
    const { data } = await supabase
      .from('projects_v2')
      .update({ crm_data: next })
      .eq('id', projectId)
      .eq('updated_at', versao)
      .select('updated_at')
    if (data?.length) { setVersao(data[0].updated_at); setConflito(false); return }
    const { data: atual } = await supabase.from('projects_v2').select('updated_at, crm_data').eq('id', projectId).single()
    if (atual) { setVersao(atual.updated_at); setCRM(initCRM(atual.crm_data)) }
    setConflito(true)
  }, [projectId, versao])

  function handleSaveStage(data) {
    if (stageModal && stageModal !== 'new') {
      save({ ...crm, stages: crm.stages.map((s) => s.id === stageModal.id ? { ...s, ...data } : s) })
    } else {
      save({ ...crm, stages: [...crm.stages, { id: crypto.randomUUID(), order: crm.stages.length, ...data }] })
    }
  }

  function handleDeleteStage(stageId) {
    if (!window.confirm(t('crm.etapa.confirmarExcluir'))) return
    save({ stages: crm.stages.filter((s) => s.id !== stageId), contacts: crm.contacts.filter((c) => c.stageId !== stageId) })
  }

  function handleAddContact(stageId, data) {
    save({ ...crm, contacts: [...crm.contacts, { ...data, stageId }] })
  }

  function handleDeleteContact(contactId) {
    save({ ...crm, contacts: crm.contacts.filter((c) => c.id !== contactId) })
  }

  function handleDrop(targetStageId) {
    if (!draggingId) return
    save({ ...crm, contacts: crm.contacts.map((c) => c.id === draggingId ? { ...c, stageId: targetStageId } : c) })
    setDraggingId(null)
  }

  const metrics = CATEGORIES.map((cat) => {
    const stageIds = crm?.stages.filter((s) => s.category === cat.id).map((s) => s.id) || []
    const contacts = crm?.contacts.filter((c) => stageIds.includes(c.stageId)) || []
    return { cat, count: contacts.length, valor: contacts.reduce((s, c) => s + (c.valor || 0), 0) }
  })

  const sortedStages = crm ? [...crm.stages].sort((a, b) => a.order - b.order) : []

  if (loading) {
    return (
      <div className="min-h-screen bg-rl-surface flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-rl-purple" />
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="min-h-screen bg-rl-surface flex flex-col items-center justify-center gap-3">
        <KanbanSquare className="w-12 h-12 text-rl-muted/60" />
        <p className="text-rl-muted font-medium">{t('crmPublico.naoEncontrado')}</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-rl-surface" onDragEnd={() => setDraggingId(null)}>
      {/* Header */}
      <div className="bg-rl-card border-b border-rl-border px-6 py-4 flex items-center gap-3">
        <div className="w-8 h-8 rounded-xl bg-rl-purple/10 flex items-center justify-center">
          <KanbanSquare className="w-4 h-4 text-rl-purple" />
        </div>
        <div>
          <p className="text-xs text-rl-muted font-medium uppercase tracking-wider">CRM</p>
          <h1 className="text-base font-bold text-rl-text">{companyName}</h1>
        </div>
      </div>

      <div className="px-6 py-6 space-y-6">
        {conflito && <p role="alert" className="rounded-xl border border-rl-red/30 bg-rl-red/10 px-4 py-3 text-sm text-rl-red">{t('crmPublico.conflito')}</p>}
        {/* Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {metrics.map(({ cat, count, valor }) => (
            <div key={cat.id} className={`bg-rl-card rounded-2xl border p-4 ${cat.borderClass}`}>
              <p className={`text-2xs font-bold uppercase tracking-wider ${cat.textClass}`}>{cat.label}</p>
              <p className={`text-3xl font-black mt-1 ${cat.textClass}`}>{count}</p>
              {valor > 0 && <p className="text-2xs text-rl-muted mt-0.5">{fmtCurrency(valor)}</p>}
            </div>
          ))}
        </div>

        {/* Kanban */}
        <div className="overflow-x-auto pb-4">
          <div className="flex gap-3" style={{ minWidth: `${sortedStages.length * 272 + 160}px` }}>
            {sortedStages.map((stage) => (
              <KanbanColumn
                key={stage.id}
                stage={stage}
                contacts={crm.contacts.filter((c) => c.stageId === stage.id)}
                draggingId={draggingId}
                onDragStart={setDraggingId}
                onDrop={handleDrop}
                onAddContact={handleAddContact}
                onDeleteContact={handleDeleteContact}
                onEditStage={(s) => setStageModal(s)}
                onDeleteStage={handleDeleteStage}
              />
            ))}
            <div className="flex items-start pt-1">
              <button
                onClick={() => setStageModal('new')}
                className="flex items-center gap-2 px-4 py-3 rounded-2xl border-2 border-dashed border-rl-muted/40 text-rl-muted hover:border-rl-purple hover:text-rl-purple transition-all text-sm whitespace-nowrap"
              >
                <Plus className="w-4 h-4" /> {t('crm.etapa.nova')}
              </button>
            </div>
          </div>
        </div>
      </div>

      {stageModal && (
        <StageModal
          initial={stageModal === 'new' ? null : stageModal}
          onSave={handleSaveStage}
          onClose={() => setStageModal(null)}
        />
      )}
    </div>
  )
}
