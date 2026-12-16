import { fmtDate, todayISO, fmtCurrency, fmtNum } from '../lib/utils'
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { lerRetrato, periodoDoRetrato } from '../lib/retratoAta'
import { criarTarefasDaAta } from '../lib/atasTarefas'
import { apiFetch } from '../lib/api'
import { cliente as rotaCliente } from '../routes/paths'
import { PreencherComIA, MudancasIA, TranscricaoAta, ReunioesSemCliente, DocumentosAta } from './Atas/AtaIA'
import TarefasDaAta from './Atas/TarefasDaAta'
import AtasTabela from './Atas/AtasTabela'
import TransferirAta from './Atas/TransferirAta'
import ProjetosDaAta from './Atas/ProjetosDaAta'
import { useConfirmar } from './Tarefas/Confirmacao'
import { useApp } from '../context/AppContext'
import Modal from './UI/Modal'
import Toast from './UI/Toast'
import { useToast } from '../hooks/useToast'
import { useI18n, t as tGlobal } from '../i18n'
import {
  FileText, Plus, Calendar, Video, Users,
  X, Loader2, ExternalLink, Save, ArrowLeft,
  Megaphone, ShoppingCart, Target, Lightbulb, AlertTriangle,
  TrendingUp, CheckSquare, Link2, Check,
  ChevronDown, Flag, BarChart3, Sparkles, Building2, ArrowRightLeft, FolderPlus,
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
  { id: 'resumo',         Icon: FileText,      color: 'text-rl-cyan' },
  { id: 'decisoes',       Icon: Flag,          color: 'text-rl-purple' },
  { id: 'pontos_atencao', Icon: AlertTriangle, color: 'text-rl-gold' },
  { id: 'resultados',           Icon: TrendingUp,  color: 'text-rl-green', antiga: true },
  { id: 'metricas',             Icon: Target,      color: 'text-rl-purple', antiga: true },
  { id: 'discussoes',           Icon: Lightbulb,   color: 'text-rl-cyan', antiga: true },
  { id: 'compromissos_cliente', Icon: Users,       color: 'text-rl-gold', antiga: true },
  { id: 'compromissos_agencia', Icon: CheckSquare, color: 'text-rl-purple', antiga: true },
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

// Texto da ata: lê como página e vira campo ao passar o mouse ou clicar. A altura acompanha o texto (field-sizing);
// `rows` é a estimativa para o navegador que ainda não tem isso.
const TEXTO_LIVRE = 'block w-[calc(100%+1rem)] -mx-2 px-2 py-1.5 rounded-lg border border-transparent bg-transparent text-rl-text placeholder:text-rl-muted hover:border-rl-border focus:border-rl-purple focus:outline-none transition-colors'
const ROTULO = 'flex items-center gap-1.5 text-2xs font-semibold text-rl-muted mb-1.5 uppercase tracking-wider'
const linhasDe = (texto) => Math.min(40, String(texto || '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 110)), 0))

function SecaoTexto({ sec, valor, onChange }) {
  return (
    <div>
      <label htmlFor={`ata-${sec.id}`} title={sec.description} className="flex items-center gap-1.5 text-sm font-semibold text-rl-text mb-1">
        <sec.Icon className={`w-4 h-4 ${sec.color}`} /> {sec.title}
      </label>
      <textarea
        id={`ata-${sec.id}`}
        value={valor || ''}
        onChange={(e) => onChange(e.target.value)}
        rows={Math.max(3, linhasDe(valor))}
        placeholder={sec.placeholder}
        className={`${TEXTO_LIVRE} text-sm leading-relaxed resize-none min-h-[5rem] [field-sizing:content]`}
      />
    </div>
  )
}

// ─── Ata aberta ──────────────────────────────────────────────────────────────
// Leitura e edição são a mesma tela. Aprovar tarefa também grava o que está na tela.
// projetos = [{ id, companyName }] da ata, o principal primeiro (o aberto na tela pode ser qualquer um deles).
function MinuteEditor({ initial, project, projetos, temAcesso, onTransferida, onProjetos, currentUser, members, onSaved, onClose, onShare, copiado, showToast }) {
  const { t } = useI18n()
  const projectId = project.id
  const [principal, ...outros] = projetos
  const [title,        setTitle]        = useState(initial?.title || '')
  const [meetingDate,  setMeetingDate]  = useState(initial?.meeting_date || todayISO())
  const [recordingUrl, setRecordingUrl] = useState(initial?.recording_url || '')
  const [participantIds, setParticipantIds] = useState(
    Array.isArray(initial?.participant_ids) ? initial.participant_ids : []
  )
  const [template,     setTemplate]     = useState(initial?.template || {})
  const [actions,      setActions]      = useState(Array.isArray(initial?.next_actions) ? initial.next_actions : [])
  const [saving,       setSaving]       = useState(false)
  const [janela,       setJanela]       = useState(null) // 'ia' | 'transcricao' | 'transferir' | 'projetos'
  const [aprovando,    setAprovando]    = useState(null) // ids dos passos que estão virando tarefa
  const [confirmar, dialogo] = useConfirmar()
  const ocupado = saving || !!aprovando
  const retratoTela = JSON.stringify([title, meetingDate, recordingUrl, participantIds, template, actions])
  const [gravado, setGravado] = useState(retratoTela) // o que está no banco, para avisar ao sair sem salvar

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

  // Grava o que está na tela e devolve a linha do banco (null se falhou).
  async function gravar() {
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
        const retrato = await lerRetrato(supabase, principal.id, meetingDate)
        tpl = { ...template, retrato }
      } catch (e) {
        console.warn('[atas] retrato dos números:', e.message)
      }
    }
    // Passo que outra pessoa aprovou com esta tela aberta já tem tarefa: não perder o vínculo nem criar outra.
    let passos = actions
    if (initial?.id) {
      const { data, error } = await supabase.from('meeting_minutes').select('next_actions, project_id').eq('id', initial.id).single()
      if (error) { showToast(error.message, 'error'); return null }
      if (data.project_id !== principal.id) { showToast(t('atas.transferir.jaMudou'), 'error'); return null }
      const criadas = new Map((data.next_actions || []).filter((a) => a.tarefa_id).map((a) => [a.id, a.tarefa_id]))
      passos = actions.map((a) => (a.tarefa_id || !criadas.has(a.id) ? a : { ...a, tarefa_id: criadas.get(a.id) }))
    }
    const payload = {
      title:           title.trim(),
      meeting_date:    meetingDate,
      recording_url:   recordingUrl.trim() || null,
      attendees:       [...selecionados, ...externos],
      participant_ids: participantIds,
      template:        tpl,
      next_actions:    passos,
      origem:          transcricao && initial?.origem !== 'meet' ? 'transcricao' : (initial?.origem || 'manual'),
      ia,
      updated_at:      new Date().toISOString(),
    }
    const tabela = supabase.from('meeting_minutes')
    const { data, error } = await (initial?.id ? tabela.update(payload).eq('id', initial.id) : tabela.insert({ ...payload, project_id: projectId, created_by: currentUser?.id })).select().single()
    if (error) { showToast(error.message, 'error'); return null }
    if (transcricao) {
      const { error: e } = await supabase.from('meeting_transcricoes').upsert(
        { minute_id: data.id, project_id: principal.id, texto: transcricao, fonte: 'manual' },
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
    const salva = await gravar()
    setSaving(false)
    if (!salva) return
    mostrar(salva)
    showToast(t('atas.salva'))
  }

  // Aprovar = gravar o que está na tela e criar no VertaTask as tarefas dos passos escolhidos.
  async function aprovar(ids, vertaTask) {
    setAprovando(ids)
    let salva = null
    try {
      salva = await gravar()
      if (!salva) return
      const r = await criarTarefasDaAta({ supabase, minute: salva, projectId: principal.id, user: currentUser, ids, ...vertaTask })
      salva = r.minute
      if (r.falhas) showToast(t('atas.tarefas.algumasFalharam', { count: r.falhas }), 'error')
      else if (r.incompletas) showToast(t('atas.tarefas.incompletas', { count: r.incompletas }), 'error')
      else showToast(t('atas.tarefas.criadas', { count: r.criadas }))
    } catch (e) {
      showToast(e.message, 'error')
    } finally {
      setAprovando(null)
      if (salva) mostrar(salva)
    }
  }

  // Muda de quais projetos é a ata, com o que está na tela já gravado. Devolve a mensagem de erro, se falhar.
  async function comTudoGravado(acao) {
    setSaving(true)
    try {
      if (retratoTela !== gravado) {
        const salva = await gravar()
        if (!salva) return t('atas.transferir.naoSalvou')
        mostrar(salva)
      }
      await acao()
      return null
    } catch (e) {
      return e.message
    } finally {
      setSaving(false)
    }
  }

  // Troca a ata de cliente e abre ela lá.
  const transferir = (destino) => comTudoGravado(async () => {
    const retrato = await lerRetrato(supabase, destino.id, meetingDate).catch((e) => { console.warn('[atas] retrato dos números:', e.message); return null })
    await apiFetch('/api/ata-ia', { body: { action: 'transferir', minuteId: initial.id, projectId: destino.id, retrato } })
    onTransferida(initial.id, destino)
  })

  const ligarProjetos = (ids) => comTudoGravado(async () => {
    const { ata } = await apiFetch('/api/ata-ia', { body: { action: 'projetos', minuteId: initial.id, outros: ids } })
    setJanela(null)
    onProjetos(ata)
  })

  async function sair() {
    if (retratoTela !== gravado && !(await confirmar({ titulo: t('atas.sairTitulo'), texto: t('atas.sairTexto'), acao: t('atas.sairAcao'), perigo: true }))) return
    onClose()
  }

  return (
    <div className="space-y-5">
      {/* Header com voltar/salvar */}
      <div className="flex items-center justify-between gap-2 sticky top-0 bg-rl-bg/95 backdrop-blur z-10 -mx-2 px-2 py-2 border-b border-rl-border">
        <button onClick={sair} aria-label={t('comum.voltar')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-rl-muted hover:text-rl-text hover:bg-rl-surface transition">
          <ArrowLeft className="w-4 h-4" /> <span className="hidden sm:inline">{t('comum.voltar')}</span>
        </button>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setJanela('ia')} disabled={ocupado} className="btn-soft btn-sm" aria-label={t('atas.ia.titulo')} title={t('atas.ia.subtitulo')}>
            <Sparkles className="w-4 h-4" /> <span className="hidden md:inline">{t('atas.ia.titulo')}</span>
          </button>
          {initial?.id && initial.origem && initial.origem !== 'manual' && (
            <button type="button" onClick={() => setJanela('transcricao')} className="btn-secondary btn-sm" aria-label={t('atas.ia.transcricao')} title={t('atas.ia.transcricao')}>
              <FileText className="w-4 h-4" /> <span className="hidden md:inline">{t('atas.ia.transcricaoBotao')}</span>
            </button>
          )}
          {initial?.id && (
            <button
              type="button"
              aria-label={t('atas.compartilhar')}
              onClick={() => onShare(initial)}
              disabled={ocupado}
              className="btn-secondary btn-sm"
              title={t('atas.compartilharTitulo')}
            >
              {copiado ? <Check className="w-4 h-4 text-rl-green" /> : <Link2 className="w-4 h-4" />}
              <span className="hidden md:inline">{copiado ? t('atas.linkCopiadoBotao') : t('atas.compartilhar')}</span>
            </button>
          )}
          <button type="button" onClick={salvar} disabled={ocupado || !title.trim() || !meetingDate} className="btn-primary btn-sm">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? t('comum.salvando') : t('atas.salvarAta')}
          </button>
        </div>
      </div>

      {/* Travado enquanto grava: a tela recebe a linha do banco no fim e apagaria o que fosse digitado. */}
      <fieldset disabled={ocupado} className="space-y-5 min-w-0">
        {/* Identificação: título, quando, quem e os links */}
        <div className="glass-card p-5 space-y-4">
          {initial?.id && (
            <div className="flex items-center gap-2 flex-wrap text-xs text-rl-muted">
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              <span className="min-w-0 truncate font-semibold text-rl-subtle">{projetos.map((p) => p.companyName).join(' + ')}</span>
              <button type="button" onClick={() => setJanela('projetos')} title={t('atas.projetos.dica')} className="inline-flex items-center gap-1 text-rl-purple hover:underline">
                <FolderPlus className="w-3 h-3" /> {t(outros.length ? 'atas.projetos.editar' : 'atas.projetos.botao')}
              </button>
              <button type="button" onClick={() => setJanela('transferir')} title={t('atas.transferir.dica')} className="inline-flex items-center gap-1 text-rl-purple hover:underline">
                <ArrowRightLeft className="w-3 h-3" /> {t('atas.transferir.titulo')}
              </button>
            </div>
          )}
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('atas.tituloPlaceholder')}
            aria-label={t('atas.tituloReuniao')}
            className={`${TEXTO_LIVRE} text-xl font-bold`}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[170px_minmax(0,1fr)_minmax(0,1fr)] gap-4">
            <div>
              <label htmlFor="ata-data" className={ROTULO}><Calendar className="w-3.5 h-3.5" /> {t('atas.dataReuniao')}</label>
              <input id="ata-data" type="date" value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} className="input-field w-full" />
            </div>
            <div>
              <p className={ROTULO}><Users className="w-3.5 h-3.5" /> {t('atas.participantes')}</p>
              <ParticipantsSelect members={members} selectedIds={participantIds} onChange={setParticipantIds} />
              {externos.length > 0 && <p className="text-2xs text-rl-muted mt-1">{t('atas.participantesExternos', { nomes: externos.join(', ') })}</p>}
            </div>
            <div>
              <label htmlFor="ata-gravacao" className={ROTULO}>
                <Video className="w-3.5 h-3.5" /> {t('atas.linkGravacao')}
                {recordingUrl.trim() && (
                  <a href={recordingUrl.trim()} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1 text-rl-cyan hover:underline">
                    {t('atas.acessarGravacao')} <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </label>
              <input id="ata-gravacao" type="url" value={recordingUrl} onChange={(e) => setRecordingUrl(e.target.value)} placeholder="https://..." className="input-field w-full" />
            </div>
          </div>
          <DocumentosAta documentos={ia?.documentos} />
        </div>

        <div className="glass-card p-5 space-y-5">
          {secoes.map((sec) => <SecaoTexto key={sec.id} sec={sec} valor={template[sec.id]} onChange={(v) => setField(sec.id, v)} />)}
        </div>
        <MudancasIA mudancas={ia?.mudancas} />
        <RetratoAta retrato={template.retrato} />

        <TarefasDaAta
          passos={actions} onPassos={setActions} projetos={projetos} user={currentUser} membros={members}
          ocupado={ocupado} aprovando={aprovando} onAprovar={aprovar}
        />
      </fieldset>

      {/* fora do cabeçalho: o desfoque dele prenderia a janela lá dentro */}
      <PreencherComIA aberto={janela === 'ia'} onFechar={() => setJanela(null)} projectId={projectId} data={meetingDate} onGerado={aplicarIA} />
      {janela === 'transcricao' && <TranscricaoAta minuteId={initial.id} onFechar={() => setJanela(null)} />}
      {janela === 'projetos' && <ProjetosDaAta principal={principal} outros={outros} onSalvar={ligarProjetos} onFechar={() => setJanela(null)} />}
      {janela === 'transferir' && (
        <TransferirAta
          projeto={principal} temAcesso={temAcesso} tarefasCriadas={actions.filter((a) => a.tarefa_id).length}
          onTransferir={transferir} onFechar={() => setJanela(null)}
        />
      )}
      {dialogo}
    </div>
  )
}

// ─── Módulo principal ──────────────────────────────────────────────────────
export default function MeetingMinutesModule({ project }) {
  const { user, teamMembers, projects } = useApp()
  const navigate = useNavigate()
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
      .or(`project_id.eq.${project.id},outros_projetos.cs.{${project.id}}`)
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

  const temAcesso = (id) => (projects || []).some((p) => p.id === id)

  // Projetos da ata, o principal primeiro; ata nova é deste cliente.
  const projetosDe = (ata) => [ata?.project_id || project.id, ...(ata?.outros_projetos || [])]
    .map((id) => ({ id, companyName: (id === project.id ? project : (projects || []).find((p) => p.id === id))?.companyName || t('atas.projetos.outroSquad') }))
  const outrosDe = (ata) => projetosDe(ata).filter((p) => p.id !== project.id).map((p) => p.companyName).join(', ')
  const ehDaqui = (ata) => projetosDe(ata).some((p) => p.id === project.id)

  function abrirNoCliente(id, clienteId) {
    if (temAcesso(clienteId)) navigate(`${rotaCliente(clienteId, 'atas')}?ata=${id}`)
  }

  // Este cliente pode ter sido tirado da ata: ela sai da lista daqui.
  function handleProjetos(ata) {
    if (ehDaqui(ata)) handleSaved(ata)
    else {
      setMinutes((prev) => prev.filter((m) => m.id !== ata.id))
      setView({ mode: 'list' })
    }
    showToast(t('atas.projetos.salvos'))
  }

  // Fecha antes de navegar: a ata reabre do zero, já com os dados do cliente novo.
  function handleTransferida(id, destino) {
    setMinutes((prev) => prev.filter((m) => m.id !== id))
    setView({ mode: 'list' })
    showToast(t('atas.transferir.feita', { cliente: destino.companyName }))
    abrirNoCliente(id, destino.id)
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
          project={project}
          projetos={projetosDe(view.minute)}
          onProjetos={handleProjetos}
          temAcesso={temAcesso}
          onTransferida={handleTransferida}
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

      <ReunioesSemCliente projectId={project.id} onCriada={(ata) => (ehDaqui(ata) ? handleSaved(ata) : abrirNoCliente(ata.id, ata.project_id))} />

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
        <AtasTabela atas={minutes} outrosDe={outrosDe} onAbrir={(m) => setView({ mode: 'ata', minute: m })} onExcluir={setConfirmDel} />
      )}

      {confirmDel && (
        <Modal onClose={() => setConfirmDel(null)} maxWidth="sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-rl-text">{t('atas.confirmarTitulo')}</h3>
            <button onClick={() => setConfirmDel(null)} className="p-1 rounded text-rl-muted hover:text-rl-text"><X className="w-4 h-4" /></button>
          </div>
          <p className="text-sm text-rl-muted mb-4">
            {t('atas.confirmarAntes')}<span className="text-rl-text font-semibold">&quot;{confirmDel.title}&quot;</span>{t('atas.confirmarDepois')}
            {outrosDe(confirmDel) && <> {t('atas.projetos.excluir', { clientes: outrosDe(confirmDel) })}</>}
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
