import { fmtDate, todayISO, fmtCurrency, fmtNum } from '../lib/utils'
import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { lerRetrato, periodoDoRetrato } from '../lib/retratoAta'
import { criarTarefasDaAta, passosSemTarefa } from '../lib/atasTarefas'
import { PreencherComIA, MudancasIA, TranscricaoAta, ReunioesSemCliente, DocumentosAta, AnotacoesNaIntegra } from './Atas/AtaIA'
import { ResponsavelCampo, DataCampo } from './Tarefas/Campos'
import AtasTabela from './Atas/AtasTabela'
import { useConfirmar } from './Tarefas/Confirmacao'
import PessoaAvatar from './UI/PessoaAvatar'
import { paraInputDate } from '../lib/tarefas'
import { useApp } from '../context/AppContext'
import Modal from './UI/Modal'
import Toast from './UI/Toast'
import { useToast } from '../hooks/useToast'
import { useI18n, t as tGlobal } from '../i18n'
import {
  FileText, Plus, Calendar, Video, Users, Trash2,
  X, Loader2, ExternalLink, Save, ArrowLeft,
  Megaphone, ShoppingCart, Target, Lightbulb, AlertTriangle,
  TrendingUp, CheckSquare, Link2, Check, CheckCircle2,
  UserCircle2, ChevronDown, Flag, BarChart3, Sparkles,
} from 'lucide-react'

// Iniciais de um nome pra fallback de avatar (ex.: "João Silva" → "JS")
function nameInitials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
}

// ─── Multi-seleção de participantes (usuários da plataforma) ─────────────────
function ParticipantsSelect({ members, selectedIds, onChange }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const selected = members.filter((m) => selectedIds.includes(m.id))

  function toggle(id) {
    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((x) => x !== id)
        : [...selectedIds, id]
    )
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="input-field w-full flex items-center justify-between gap-2 text-left"
      >
        <span className="flex-1 min-w-0 truncate">
          {selected.length
            ? selected.map((m) => m.name).join(', ')
            : <span className="text-rl-muted">{t('atas.selecioneParticipantes')}</span>}
        </span>
        <ChevronDown className={`w-4 h-4 text-rl-muted shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute z-20 mt-1 w-full max-h-60 overflow-auto rounded-xl border border-rl-border bg-rl-surface shadow-2xl p-1">
            {members.length === 0 ? (
              <p className="px-3 py-3 text-xs text-rl-muted text-center">{t('atas.nenhumUsuario')}</p>
            ) : (
              members.map((m) => {
                const checked = selectedIds.includes(m.id)
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggle(m.id)}
                    className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-rl-bg text-left transition"
                  >
                    <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                      checked ? 'bg-rl-fill border-rl-purple text-white' : 'border-rl-border'
                    }`}>
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                    <span className="w-6 h-6 rounded-full bg-gradient-rl flex items-center justify-center text-2xs font-bold text-white shrink-0">
                      {m.avatar || nameInitials(m.name)}
                    </span>
                    <span className="flex-1 min-w-0 text-sm text-rl-text truncate">{m.name}</span>
                    {m.role && (
                      <span className="text-2xs text-rl-muted capitalize shrink-0">{m.role}</span>
                    )}
                  </button>
                )
              })
            )}
          </div>
        </>
      )}
    </div>
  )
}

// ─── Template estruturado da ata ────────────────────────────────────────────
// A ata tem 3 seções escritas (Resumo, Decisões, Atenção), os próximos passos e o
// retrato automático dos números. As seções `antiga` vêm do template anterior (até
// 14/12/2026): só aparecem nas atas que as preencheram, para nada sumir delas.
const SECOES_BASE = [
  { id: 'resumo',         Icon: FileText,      color: 'text-rl-cyan',   rows: 4 },
  { id: 'decisoes',       Icon: Flag,          color: 'text-rl-purple', rows: 4 },
  { id: 'pontos_atencao', Icon: AlertTriangle, color: 'text-rl-gold',   rows: 3 },
  { id: 'resultados',           Icon: TrendingUp,  color: 'text-rl-green',  rows: 4, antiga: true },
  { id: 'metricas',             Icon: Target,      color: 'text-rl-purple', rows: 4, antiga: true },
  { id: 'discussoes',           Icon: Lightbulb,   color: 'text-rl-cyan',   rows: 4, antiga: true },
  { id: 'compromissos_cliente', Icon: Users,       color: 'text-rl-gold',   rows: 3, antiga: true },
  { id: 'compromissos_agencia', Icon: CheckSquare, color: 'text-rl-purple', rows: 3, antiga: true },
]

// Próximos passos antigos eram separados por área (marketing/vendas); os novos dizem
// de quem é o passo (agência ou cliente). As duas listas ficam para ler os dois formatos.
const AREAS_BASE = [
  { value: 'marketing', Icon: Megaphone, color: 'text-rl-purple', bg: 'bg-rl-purple/10', border: 'border-rl-purple/30' },
  { value: 'vendas',    Icon: ShoppingCart, color: 'text-rl-green',  bg: 'bg-rl-green/10',  border: 'border-rl-green/30'  },
]
const LADOS_BASE = [
  { value: 'agencia', Icon: CheckSquare, color: 'text-rl-purple', bg: 'bg-rl-purple/10', border: 'border-rl-purple/30' },
  { value: 'cliente', Icon: Users,       color: 'text-rl-gold',   bg: 'bg-rl-gold/10',   border: 'border-rl-gold/30'   },
]

// Textos no idioma de quem lê (o portal também importa estas listas): title,
// description e placeholder da seção e o label da área são getters do dicionário
// `atas`. Ids e `value` são o que a ata grava e não mudam.
export const TEMPLATE_SECTIONS = SECOES_BASE.map((sec) => Object.defineProperties(sec, {
  title:       { get: () => tGlobal(`atas.secoes.${sec.id}.titulo`), enumerable: true },
  description: { get: () => tGlobal(`atas.secoes.${sec.id}.descricao`), enumerable: true },
  placeholder: { get: () => tGlobal(`atas.secoes.${sec.id}.placeholder`), enumerable: true },
}))

export const ACTION_AREAS = AREAS_BASE.map((area) => Object.defineProperty(area, 'label', {
  get: () => tGlobal(`atas.areas.${area.value}`), enumerable: true,
}))
const ACTION_LADOS = LADOS_BASE.map((lado) => Object.defineProperty(lado, 'label', {
  get: () => tGlobal(`atas.lados.${lado.value}`), enumerable: true,
}))

// Etiqueta do passo: de quem é (formato novo) ou a área (formato antigo).
export function etiquetaDaAcao(acao) {
  return ACTION_LADOS.find((x) => x.value === acao?.lado) || ACTION_AREAS.find((x) => x.value === acao?.area) || null
}

// ─── Retrato dos números ─────────────────────────────────────────────────────
export function RetratoAta({ retrato }) {
  const { t } = useI18n()
  if (!retrato) return null
  const acima = retrato.cpl != null && retrato.cplMeta != null && retrato.cpl > retrato.cplMeta
  const itens = [
    [t('atas.retrato.investimento'), fmtCurrency(retrato.investimento)],
    [t('atas.retrato.conversoes'), fmtNum(retrato.conversoes)],
    [t('atas.retrato.custo'), retrato.cpl != null ? fmtCurrency(retrato.cpl, 2) : '—',
      retrato.cplMeta != null ? t('atas.retrato.meta', { valor: fmtCurrency(retrato.cplMeta, 2) }) : null],
  ]
  return (
    <div className="glass-card p-5 space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <BarChart3 className="w-4 h-4 text-rl-green" />
        <h4 className="text-xs font-bold uppercase tracking-wider text-rl-text">{t('atas.retrato.titulo')}</h4>
        <span className="text-2xs text-rl-muted">
          {t('atas.retrato.periodo', { de: fmtDate(retrato.de), ate: fmtDate(retrato.ate) })}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {itens.map(([rotulo, valor, sub], i) => (
          <div key={rotulo} className="rounded-xl border border-rl-border bg-rl-surface/40 p-3">
            <p className="text-2xs font-bold uppercase tracking-wider text-rl-muted">{rotulo}</p>
            <p className={`text-lg font-black leading-tight mt-1 ${i === 2 && acima ? 'text-rl-red' : 'text-rl-text'}`}>{valor}</p>
            {sub && <p className="text-2xs text-rl-muted mt-0.5">{sub}</p>}
          </div>
        ))}
      </div>
      <p className="text-2xs text-rl-muted">{t('atas.retrato.ajuda')}</p>
    </div>
  )
}

// Linhas que o texto ocupa, contando as que quebram: a caixa abre mostrando tudo, sem rolagem dentro dela.
const linhasDe = (texto, minimo) => Math.max(minimo, Math.min(40, String(texto || '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 110)), 0)))

// ─── Ata aberta ──────────────────────────────────────────────────────────────
// Leitura e edição são a mesma tela. "Salvar ata" é a revisão humana (o rascunho da IA vira ata revisada,
// que o cliente pode ver); aprovar tarefa grava o que está na tela sem mudar isso.
function MinuteEditor({ initial, projectId, currentUser, members, onSaved, onClose, onShare, copiado, showToast }) {
  const { t } = useI18n()
  const [title,        setTitle]        = useState(initial?.title || '')
  const [meetingDate,  setMeetingDate]  = useState(initial?.meeting_date || todayISO())
  const [recordingUrl, setRecordingUrl] = useState(initial?.recording_url || '')
  const [participantIds, setParticipantIds] = useState(
    Array.isArray(initial?.participant_ids) ? initial.participant_ids : []
  )
  const [template,     setTemplate]     = useState(initial?.template || {})
  const [actions,      setActions]      = useState(Array.isArray(initial?.next_actions) ? initial.next_actions : [])
  const [saving,       setSaving]       = useState(false)
  const [aprovando,    setAprovando]    = useState(null) // ids dos passos que estão virando tarefa
  const [tarefas,      setTarefas]      = useState({})   // tarefa_id → { status_tipo }
  const [confirmar, dialogo] = useConfirmar()
  const rascunho = initial?.status === 'rascunho'
  const ocupado = saving || !!aprovando
  const idsTarefas = actions.map((a) => a.tarefa_id).filter(Boolean).join(',')
  const [selecionados, setSelecionados] = useState([]) // ids dos passos marcados; só da tela, não é gravado
  const semTarefa = passosSemTarefa({ next_actions: actions })
  const marcados = semTarefa.filter((a) => selecionados.includes(a.id))
  // Sem seleção, todos menos os `done`: marca "Feito" das atas antigas, que a tela não edita mais.
  const aprovaveis = marcados.length ? marcados : semTarefa.filter((a) => !a.done)

  const retratoTela = JSON.stringify([title, meetingDate, recordingUrl, participantIds, template, actions])
  const [gravado, setGravado] = useState(retratoTela) // o que está no banco, para avisar ao sair sem salvar

  useEffect(() => {
    if (!idsTarefas) return
    let vivo = true
    supabase.from('tarefas_itens').select('id,status_tipo').in('id', idsTarefas.split(','))
      .then(({ data }) => { if (vivo) setTarefas(Object.fromEntries((data || []).map((x) => [x.id, x]))) })
    return () => { vivo = false }
  }, [idsTarefas])
  // Ata pela IA: o que ela devolveu (mudanças para conferir) e a transcrição nova, gravada ao salvar.
  const [ia,           setIa]           = useState(initial?.ia || null)
  const [transcricao,  setTranscricao]  = useState(null)

  // Preenche só o que está vazio (título e seções) e soma os passos aos que já existem.
  function aplicarIA(ata, { modelo, transcricao: texto }) {
    setTitle((v) => v.trim() ? v : ata.titulo)
    setTemplate((prev) => ({
      ...prev,
      ...Object.fromEntries(Object.entries(ata.template).filter(([k, v]) => v && !(prev[k] || '').trim())),
    }))
    setActions((prev) => [...prev, ...ata.passos])
    setIa((prev) => ({ ...(prev?.documentos ? { documentos: prev.documentos } : {}), modelo, gerada_em: new Date().toISOString(), mudancas: ata.mudancas }))
    setTranscricao(texto)
    showToast(t('atas.ia.preenchida'))
  }

  function setField(id, value) {
    setTemplate((prev) => ({ ...prev, [id]: value }))
  }

  const externos = (Array.isArray(initial?.attendees) ? initial.attendees : []).filter((n) => !members.some((m) => m.name === n))

  // Seções antigas só aparecem se a ata já as tinha preenchidas.
  const secoes = TEMPLATE_SECTIONS.filter((s) => !s.antiga || (initial?.template?.[s.id] || '').trim())

  function addAction() {
    setActions((prev) => [...prev, {
      id: crypto.randomUUID(),
      lado: 'agencia',
      title: '',
      due_date: '',
      owner: '',
      done: false,
    }])
  }

  function updateAction(id, patch) {
    setActions((prev) => prev.map((a) => a.id === id ? { ...a, ...patch } : a))
  }

  function removeAction(id) {
    setActions((prev) => prev.filter((a) => a.id !== id))
  }

  // Grava o que está na tela e devolve a linha do banco (null se falhou).
  async function gravar(status) {
    if (!title.trim() || !meetingDate) {
      showToast(t('atas.preenchaTituloData'), 'error')
      return null
    }
    // `attendees` são os nomes que as outras telas mostram: os selecionados mais quem não é do time
    // (o cliente, que veio do Meet).
    const selecionados = members.filter((m) => participantIds.includes(m.id)).map((m) => m.name).filter(Boolean)
    // Retrato dos números: calculado na 1ª gravação e de novo só se o período mudar
    // (data da reunião trocada, ou reunião futura que ainda não aconteceu). Falhar
    // aqui não impede salvar: a ata fica com o retrato que já tinha.
    let tpl = template
    if (!template.retrato || template.retrato.ate !== periodoDoRetrato(meetingDate).ate) {
      try {
        const retrato = await lerRetrato(supabase, projectId, meetingDate)
        tpl = { ...template, retrato }
      } catch (e) {
        console.warn('[atas] retrato dos números:', e.message)
      }
    }
    // Passo que outra pessoa aprovou com esta tela aberta já tem tarefa: não perder o vínculo nem criar outra.
    let passos = actions
    if (initial?.id) {
      const { data, error } = await supabase.from('meeting_minutes').select('next_actions').eq('id', initial.id).single()
      if (error) { showToast(error.message, 'error'); return null }
      const criadas = new Map((data.next_actions || []).filter((a) => a.tarefa_id).map((a) => [a.id, a.tarefa_id]))
      passos = actions.map((a) => (a.tarefa_id || !criadas.has(a.id) ? a : { ...a, tarefa_id: criadas.get(a.id) }))
    }
    const payload = {
      project_id:      projectId,
      title:           title.trim(),
      meeting_date:    meetingDate,
      recording_url:   recordingUrl.trim() || null,
      attendees:       [...selecionados, ...externos],
      participant_ids: participantIds,
      template:        tpl,
      next_actions:    passos,
      status,
      origem:          transcricao && initial?.origem !== 'meet' ? 'transcricao' : (initial?.origem || 'manual'),
      ia,
      updated_at:      new Date().toISOString(),
    }
    const tabela = supabase.from('meeting_minutes')
    const { data, error } = await (initial?.id ? tabela.update(payload).eq('id', initial.id) : tabela.insert({ ...payload, created_by: currentUser?.id })).select().single()
    if (error) { showToast(error.message, 'error'); return null }
    if (transcricao) {
      const { error: e } = await supabase.from('meeting_transcricoes').upsert(
        { minute_id: data.id, project_id: projectId, texto: transcricao, fonte: 'manual' },
        { onConflict: 'minute_id' },
      )
      if (e) console.warn('[atas] transcrição:', e.message)
    }
    return data
  }

  // A tela passa a mostrar a linha gravada (retrato calculado, tarefas criadas).
  function mostrar(salva) {
    const passos = salva.next_actions || []
    setTitle(salva.title); setTemplate(salva.template || {}); setActions(passos); setRecordingUrl(salva.recording_url || '')
    setGravado(JSON.stringify([salva.title, meetingDate, salva.recording_url || '', participantIds, salva.template || {}, passos]))
    onSaved(salva)
  }

  async function salvar() {
    setSaving(true)
    const salva = await gravar('revisada')
    setSaving(false)
    if (!salva) return
    mostrar(salva)
    showToast(t('atas.salva'))
  }

  // Aprovar = gravar o que está na tela e criar no VertaTask as tarefas dos passos escolhidos.
  async function aprovar(ids) {
    setAprovando(ids)
    let salva = null
    try {
      salva = await gravar(initial?.status || 'revisada')
      if (!salva) return
      const r = await criarTarefasDaAta({ supabase, minute: salva, projectId, user: currentUser, membros: members, ids })
      salva = r.minute
      showToast(r.falhas ? t('atas.tarefas.algumasFalharam', { count: r.falhas }) : t('atas.tarefas.criadas', { count: r.criadas }), r.falhas ? 'error' : 'success')
    } catch (e) {
      showToast(e.message, 'error')
    } finally {
      setAprovando(null)
      if (salva) mostrar(salva)
    }
  }

  async function sair() {
    if (retratoTela !== gravado && !(await confirmar({ titulo: t('atas.sairTitulo'), texto: t('atas.sairTexto'), acao: t('atas.sairAcao'), perigo: true }))) return
    onClose()
  }

  return (
    <div className="space-y-5">
      {/* Header com voltar/salvar */}
      <div className="flex items-center justify-between gap-2 sticky top-0 bg-rl-bg/95 backdrop-blur z-10 -mx-2 px-2 py-2 border-b border-rl-border">
        <button onClick={sair} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-rl-muted hover:text-rl-text hover:bg-rl-surface transition">
          <ArrowLeft className="w-4 h-4" /> {t('comum.voltar')}
        </button>
        <div className="flex items-center gap-2">
          {initial?.id && (
            <button
              type="button"
              onClick={() => onShare(initial)}
              disabled={rascunho || ocupado}
              className="btn-secondary btn-sm"
              title={rascunho ? t('atas.ia.revisarAntes') : t('atas.compartilharTitulo')}
            >
              {copiado ? <Check className="w-4 h-4 text-rl-green" /> : <Link2 className="w-4 h-4" />}
              {copiado ? t('atas.linkCopiadoBotao') : t('atas.compartilhar')}
            </button>
          )}
          <button type="button" onClick={salvar} disabled={ocupado || !title.trim() || !meetingDate} className="btn-primary btn-sm">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? t('comum.salvando') : t('atas.salvarAta')}
          </button>
        </div>
      </div>

      {rascunho && (
        <div className="rounded-xl bg-rl-purple/5 border border-rl-purple/30 p-4 flex items-start gap-3">
          <Sparkles className="w-4 h-4 text-rl-purple mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-rl-text">{t('atas.ia.rascunhoTitulo')}</p>
            <p className="text-xs text-rl-muted mt-0.5">{t(initial.ia?.fonte === 'anotacoes' ? 'atas.ia.rascunhoTextoAnotacoes' : 'atas.ia.rascunhoTexto')}</p>
          </div>
        </div>
      )}

      {/* Travado enquanto grava: a tela recebe a linha do banco no fim e apagaria o que fosse digitado. */}
      <fieldset disabled={ocupado} className="space-y-5 min-w-0">
      {/* Cabeçalho da ata */}
      <div className="glass-card p-5 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-rl-muted mb-1.5 uppercase tracking-wider">{t('atas.tituloReuniao')}</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('atas.tituloPlaceholder')}
            className="input-field w-full"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-rl-muted mb-1.5 uppercase tracking-wider">
              <Calendar className="w-3.5 h-3.5 inline mr-1" /> {t('atas.dataReuniao')}
            </label>
            <input
              type="date"
              value={meetingDate}
              onChange={(e) => setMeetingDate(e.target.value)}
              className="input-field w-full"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-rl-muted mb-1.5 uppercase tracking-wider">
              <Video className="w-3.5 h-3.5 inline mr-1" /> {t('atas.linkGravacao')}
            </label>
            <input
              type="url"
              value={recordingUrl}
              onChange={(e) => setRecordingUrl(e.target.value)}
              placeholder="https://..."
              className="input-field w-full"
            />
            {recordingUrl.trim() && (
              <a href={recordingUrl.trim()} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-2xs text-rl-cyan hover:underline mt-1">
                {t('atas.acessarGravacao')} <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-rl-muted mb-1.5 uppercase tracking-wider">
            <Users className="w-3.5 h-3.5 inline mr-1" /> {t('atas.participantes')}
          </label>
          <ParticipantsSelect
            members={members}
            selectedIds={participantIds}
            onChange={setParticipantIds}
          />
          <p className="text-2xs text-rl-muted mt-1">
            {externos.length ? t('atas.participantesExternos', { nomes: externos.join(', ') }) : t('atas.participantesAjuda')}
          </p>
        </div>
      </div>

      <DocumentosAta documentos={ia?.documentos} />
      <AnotacoesNaIntegra minuteId={initial?.id} template={template} onTemplate={setTemplate} />
      <PreencherComIA projectId={projectId} data={meetingDate} onGerado={aplicarIA} />
      <MudancasIA mudancas={ia?.mudancas} />

      {/* Template — passo a passo */}
      <div className="glass-card p-5 space-y-5">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-rl-purple" />
          <h3 className="text-sm font-bold text-rl-text">{t('atas.templateTitulo')}</h3>
        </div>
        {secoes.map((sec, i) => (
          <div key={sec.id} className="border-l-2 border-rl-border pl-4">
            <div className="flex items-start gap-2 mb-1.5">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-rl-surface text-3xs font-bold text-rl-muted shrink-0 mt-0.5">{i + 1}</span>
              <div className="flex-1 min-w-0">
                <label className="text-sm font-semibold text-rl-text inline-flex items-center gap-1.5">
                  <sec.Icon className={`w-4 h-4 ${sec.color}`} />
                  {sec.title}
                </label>
                <p className="text-2xs text-rl-muted mt-0.5">{sec.description}</p>
              </div>
            </div>
            <textarea
              value={template[sec.id] || ''}
              onChange={(e) => setField(sec.id, e.target.value)}
              rows={linhasDe(template[sec.id], sec.rows)}
              placeholder={sec.placeholder}
              className="input-field w-full resize-y"
            />
          </div>
        ))}
      </div>

      <RetratoAta retrato={template.retrato} />

      {/* Próximos passos: uma lista só; cada passo diz de quem é (agência ou cliente). Aprovar cria a
          tarefa no VertaTask; daí em diante ela é editada lá, e o passo fica só para leitura. */}
      <div className="glass-card p-5 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <CheckSquare className="w-4 h-4 text-rl-green" />
          <h3 className="text-sm font-bold text-rl-text">{t('atas.proximosPassos')}</h3>
          <span className="text-2xs text-rl-muted">{t('atas.proximosPassosAjuda')}</span>
          <button
            type="button"
            onClick={addAction}
            disabled={ocupado}
            className="ml-auto btn-soft btn-sm"
          >
            <Plus className="w-3.5 h-3.5" /> {t('atas.adicionarPasso')}
          </button>
          {aprovaveis.length > 0 && (
            <button type="button" onClick={() => aprovar(aprovaveis.map((a) => a.id))} disabled={ocupado} title={t('atas.tarefas.ajuda')} className="btn-primary btn-sm">
              {aprovando?.length > 1 ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              {t(marcados.length ? 'atas.tarefas.aprovarSelecionadas' : 'atas.tarefas.aprovarTodas', { count: aprovaveis.length })}
            </button>
          )}
        </div>
        {actions.length === 0 ? (
          <p className="text-2xs text-rl-muted px-2 py-2">{t('atas.nenhumPasso')}</p>
        ) : (
          <ul className="space-y-2">
            {actions.map((action) => action.tarefa_id ? (
              <PassoAprovado key={action.id} passo={action} concluida={tarefas[action.tarefa_id]?.status_tipo === 'closed'} />
            ) : (
              <li key={action.id} className="flex items-start gap-2 p-2 bg-rl-surface/40 border border-rl-border rounded-lg">
                <input
                  type="checkbox"
                  checked={selecionados.includes(action.id)}
                  onChange={(e) => setSelecionados((prev) => (e.target.checked ? [...prev, action.id] : prev.filter((id) => id !== action.id)))}
                  disabled={!action.title.trim()}
                  className="mt-2 w-4 h-4 accent-rl-purple shrink-0"
                  title={t('atas.tarefas.selecionar')}
                  aria-label={t('atas.tarefas.selecionar')}
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <input
                    value={action.title}
                    onChange={(e) => updateAction(action.id, { title: e.target.value })}
                    placeholder={t('atas.passoPlaceholder')}
                    className={`input-field w-full text-sm ${action.done ? 'line-through opacity-60' : ''}`}
                  />
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="inline-flex rounded-lg border border-rl-border overflow-hidden shrink-0" role="group" aria-label={t('atas.deQuem')}>
                      {ACTION_LADOS.map((lado) => (
                        <button
                          key={lado.value}
                          type="button"
                          onClick={() => action.lado !== lado.value && updateAction(action.id, { lado: lado.value, responsaveis: [], owner: '' })}
                          aria-pressed={action.lado === lado.value}
                          className={`px-2.5 py-1 text-2xs font-semibold transition ${
                            action.lado === lado.value ? `${lado.bg} ${lado.color}` : 'text-rl-muted hover:text-rl-text'
                          }`}
                        >
                          {lado.label}
                        </button>
                      ))}
                    </div>
                    {action.lado === 'cliente' ? (
                      <input
                        value={action.owner || ''}
                        onChange={(e) => updateAction(action.id, { owner: e.target.value })}
                        placeholder={t('atas.quemDoCliente')}
                        className="input-field text-xs flex-1"
                      />
                    ) : (
                      <QuemDaAgencia action={action} members={members} onChange={(patch) => updateAction(action.id, patch)} />
                    )}
                    <DataCampo
                      valor={action.due_date ? `${action.due_date}T12:00:00` : null}
                      onChange={(v) => updateAction(action.id, { due_date: v ? paraInputDate(v) : '' })}
                      item={{ responsaveis: action.lado === 'cliente' ? [] : (action.responsaveis || []) }}
                      carga
                      className="sm:w-40 shrink-0"
                      render={(
                        <span className={`input-field text-xs w-full sm:w-40 inline-flex items-center gap-1.5 ${action.due_date ? 'text-rl-text' : 'text-rl-muted'}`}>
                          <Calendar className="w-3.5 h-3.5 shrink-0" />
                          {action.due_date ? fmtDate(action.due_date) : t('atas.ateQuando')}
                        </span>
                      )}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => aprovar([action.id])}
                  disabled={ocupado || !action.title.trim()}
                  title={t('atas.tarefas.ajuda')}
                  className="btn-secondary btn-sm shrink-0"
                >
                  {aprovando?.includes(action.id) ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  {t('atas.tarefas.aprovar')}
                </button>
                <button
                  type="button"
                  onClick={() => removeAction(action.id)}
                  disabled={ocupado}
                  className="p-1 rounded text-rl-muted hover:text-rl-red hover:bg-rl-red/10 transition shrink-0"
                  aria-label={t('atas.removerAcao')}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      </fieldset>

      {initial?.id && initial.origem && initial.origem !== 'manual' && <TranscricaoAta minuteId={initial.id} />}
      {dialogo}
    </div>
  )
}

// Passo que já virou tarefa: leitura e o link para o VertaTask.
function PassoAprovado({ passo, concluida }) {
  const { t } = useI18n()
  const etiqueta = etiquetaDaAcao(passo)
  return (
    <li className="flex items-center gap-2 p-2 bg-rl-surface/40 border border-rl-border rounded-lg">
      <CheckCircle2 className="w-4 h-4 text-rl-green shrink-0" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <p className={`text-sm text-rl-text ${concluida ? 'line-through opacity-60' : ''}`}>{passo.title}</p>
        <p className="text-2xs text-rl-muted">{[etiqueta?.label, passo.owner, passo.due_date && fmtDate(passo.due_date)].filter(Boolean).join(' · ')}</p>
      </div>
      <a href={`/tarefas?tarefa=${passo.tarefa_id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-2xs font-semibold text-rl-purple hover:underline shrink-0">
        {concluida ? t('atas.tarefas.concluida') : t('atas.tarefas.abrir')} <ExternalLink className="w-3 h-3" />
      </a>
    </li>
  )
}

// "Quem" de um passo da agência: o seletor de responsáveis do VertaTask. Grava os ids em
// `responsaveis` (o formato da tarefa, para virar tarefa depois) e os nomes em `owner`, que é
// o que o link público, o portal e o hub leem. Passo antigo com `owner` em texto livre
// mostra o texto até alguém escolher pelo seletor.
function QuemDaAgencia({ action, members, onChange }) {
  const { t } = useI18n()
  const ids = action.responsaveis || []
  const porId = new Map(members.map((m) => [m.id, m]))
  const escolhidos = ids.map((id) => porId.get(id)).filter(Boolean)
  return (
    <ResponsavelCampo
      item={{ responsaveis: ids }}
      membros={members}
      membrosMap={porId}
      onChange={(next) => onChange({ responsaveis: next, owner: next.map((id) => porId.get(id)?.name).filter(Boolean).join(', ') })}
      className="input-field text-xs flex-1 !justify-start"
      render={escolhidos.length ? (
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <span className="inline-flex shrink-0">
            {escolhidos.slice(0, 3).map((m, i) => <PessoaAvatar key={m.id} pessoa={m} size={18} className={i ? '-ml-1.5' : ''} />)}
          </span>
          <span className="truncate text-rl-text">{escolhidos.map((m) => m.name.split(' ')[0]).join(', ')}</span>
        </span>
      ) : (
        <span className={`inline-flex items-center gap-1.5 ${action.owner ? 'text-rl-text' : 'text-rl-muted'}`}>
          <UserCircle2 className="w-3.5 h-3.5 shrink-0" /> {action.owner || t('atas.quem')}
        </span>
      )}
    />
  )
}

// ─── Módulo principal ──────────────────────────────────────────────────────
export default function MeetingMinutesModule({ project }) {
  const { user, teamMembers } = useApp()
  const { toast, showToast } = useToast()
  const { t } = useI18n()
  const [minutes,    setMinutes]    = useState([])
  const [loading,    setLoading]    = useState(true)
  const [view,       setView]       = useState({ mode: 'list' }) // { mode: 'list' } | { mode: 'ata', minute: ata | null (nova) }
  const [confirmDel, setConfirmDel] = useState(null)
  const [copiedShareId, setCopiedShareId] = useState(null)

  useEffect(() => {
    if (!supabase || !project?.id) return
    let cancelled = false
    setLoading(true)
    supabase
      .from('meeting_minutes')
      .select('*')
      .eq('project_id', project.id)
      .order('meeting_date', { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) { console.error(error); showToast(tGlobal('atas.erroCarregar'), 'error'); setLoading(false); return }
        setMinutes(data || [])
        setLoading(false)
        // link da mensagem do Chat (/cliente/:id/atas?ata=<id>) abre direto a ata
        const pedida = new URLSearchParams(window.location.search).get('ata')
        const achada = pedida && (data || []).find((m) => m.id === pedida)
        if (achada) setView({ mode: 'ata', minute: achada })
      })
    return () => { cancelled = true }
  }, [project?.id, showToast])

  function handleSaved(saved) {
    setMinutes((prev) => (prev.some((m) => m.id === saved.id) ? prev.map((m) => (m.id === saved.id ? saved : m)) : [saved, ...prev]))
    setView({ mode: 'ata', minute: saved })
  }

  async function handleDelete(minute) {
    setConfirmDel(null)
    const { error } = await supabase.from('meeting_minutes').delete().eq('id', minute.id)
    if (error) { showToast(error.message, 'error'); return }
    setMinutes((prev) => prev.filter((m) => m.id !== minute.id))
    showToast(t('atas.excluida'))
  }

  // Gera (ou recupera) o share_token e copia o link pra área de transferência.
  async function handleShare(minute) {
    let token = minute.share_token
    if (!token) {
      token = crypto.randomUUID()
      const { data, error } = await supabase
        .from('meeting_minutes')
        .update({ share_token: token })
        .eq('id', minute.id)
        .select()
        .single()
      if (error) {
        showToast(t('atas.erroGerarLink', { erro: error.message }), 'error')
        return
      }
      // Atualiza o state local com a row completa (inclui share_token)
      handleSaved(data)
    }
    const url = `${window.location.origin}/ata/${token}`
    try {
      await navigator.clipboard.writeText(url)
      setCopiedShareId(minute.id)
      setTimeout(() => setCopiedShareId(null), 2500)
      showToast(t('atas.linkCopiado'))
    } catch {
      // Fallback: mostra a URL no toast
      showToast(t('atas.linkToast', { url }))
    }
  }

  // ── Ata aberta ───────────────────────────────────────────────────────────
  if (view.mode === 'ata') {
    return (
      <>
        <MinuteEditor
          key={view.minute?.id || 'nova'}
          initial={view.minute}
          projectId={project.id}
          currentUser={user}
          members={teamMembers || []}
          onSaved={handleSaved}
          onClose={() => setView({ mode: 'list' })}
          onShare={handleShare}
          copiado={!!view.minute && copiedShareId === view.minute.id}
          showToast={showToast}
        />
        <Toast toast={toast} />
      </>
    )
  }

  // ── List mode ────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-rl-text inline-flex items-center gap-2">
            <FileText className="w-4 h-4 text-rl-purple" /> {t('atas.titulo')}
          </h2>
          <p className="text-xs text-rl-muted mt-0.5">{t('atas.subtitulo')}</p>
        </div>
        <button
          onClick={() => setView({ mode: 'ata', minute: null })}
          className="btn-primary btn-sm"
        >
          <Plus className="w-4 h-4" /> {t('atas.nova')}
        </button>
      </div>

      <ReunioesSemCliente projectId={project.id} onCriada={(ata) => { handleSaved(ata) }} />

      {loading ? (
        <div className="glass-card flex items-center justify-center py-12 text-rl-muted">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> {t('comum.carregando')}
        </div>
      ) : minutes.length === 0 ? (
        <div className="glass-card text-center py-12">
          <FileText className="w-10 h-10 text-rl-muted mx-auto mb-3 opacity-50" />
          <p className="text-sm text-rl-muted mb-4">{t('atas.vazio')}</p>
          <button
            onClick={() => setView({ mode: 'ata', minute: null })}
            className="btn-primary"
          >
            <Plus className="w-4 h-4" /> {t('atas.criarPrimeira')}
          </button>
        </div>
      ) : (
        <AtasTabela atas={minutes} onAbrir={(m) => setView({ mode: 'ata', minute: m })} onExcluir={setConfirmDel} />
      )}

      {confirmDel && (
        <Modal onClose={() => setConfirmDel(null)} maxWidth="sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-rl-text">{t('atas.confirmarTitulo')}</h3>
            <button onClick={() => setConfirmDel(null)} className="p-1 rounded text-rl-muted hover:text-rl-text"><X className="w-4 h-4" /></button>
          </div>
          <p className="text-sm text-rl-muted mb-4">
            {t('atas.confirmarAntes')}<span className="text-rl-text font-semibold">&quot;{confirmDel.title}&quot;</span>{t('atas.confirmarDepois')}
          </p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setConfirmDel(null)} className="px-3 py-1.5 text-sm text-rl-muted hover:text-rl-text">{t('comum.cancelar')}</button>
            <button onClick={() => handleDelete(confirmDel)} className="btn-danger btn-sm">
              {t('comum.excluir')}
            </button>
          </div>
        </Modal>
      )}

      <Toast toast={toast} />
    </div>
  )
}
