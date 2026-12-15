// Peças da ata gerada pela IA, usadas pelo MeetingMinutesModule: preencher pela transcrição,
// mudanças para conferir no cadastro, transcrição guardada e reuniões do Meet sem cliente.
import { useEffect, useRef, useState } from 'react'
import { Sparkles, Loader2, Upload, AlertTriangle, ChevronDown, FileText, Video, Check, X, ExternalLink, Undo2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { apiFetch } from '../../lib/api'
import { ACEITOS, extrairTexto } from '../../lib/extrairTexto'
import { fmtDate } from '../../lib/utils'
import { useI18n } from '../../i18n'
import Modal from '../UI/Modal'

const MIN = 200

function Titulo({ Icon, onFechar, children }) {
  const { t } = useI18n()
  return (
    <div className="flex items-center gap-2">
      <Icon className="w-4 h-4 text-rl-purple" />
      <h3 className="text-base font-bold text-rl-text">{children}</h3>
      <button type="button" onClick={onFechar} disabled={!onFechar} className="ml-auto p-1 rounded text-rl-muted hover:text-rl-text disabled:opacity-40" aria-label={t('comum.fechar')}><X className="w-4 h-4" /></button>
    </div>
  )
}

// ─── Preencher com IA ─────────────────────────────────────────────────────────
// Sempre montado: fechar a janela não perde a transcrição colada.
export function PreencherComIA({ aberto, onFechar, projectId, data, onGerado }) {
  const { t } = useI18n()
  const [texto, setTexto] = useState('')
  const [arquivo, setArquivo] = useState(null)
  const [gerando, setGerando] = useState(false)
  const [erro, setErro] = useState(null)
  const inputArquivo = useRef(null)

  async function escolherArquivo(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setArquivo({ nome: file.name, lendo: true })
    try {
      setTexto(await extrairTexto(file))
      setArquivo({ nome: file.name })
    } catch (err) {
      setArquivo({ nome: file.name, erro: t(`callsAnalise.arquivoErros.${err.codigo || 'ler'}`) })
    }
  }

  async function gerar() {
    setGerando(true); setErro(null)
    try {
      const r = await apiFetch('/api/ata-ia', { body: { action: 'gerar', projectId, transcricao: texto, data } })
      onGerado(r.ata, { modelo: r.modelo, transcricao: texto })
      onFechar()
    } catch (e) {
      const codigo = e.data?.codigo
      setErro(codigo ? t(`atas.ia.erros.${codigo === 'sobrecarga' || codigo === 'recusa' || codigo === 'max_tokens' ? codigo : 'outro'}`) : e.message)
    } finally {
      setGerando(false)
    }
  }

  if (!aberto) return null
  const curta = texto.trim().length < MIN
  return (
    // gerando, a janela não fecha: um erro sumiria sem a pessoa ver
    <Modal onClose={gerando ? () => {} : onFechar} maxWidth="2xl" aria-label={t('atas.ia.titulo')} className="space-y-3 max-h-[90vh] overflow-y-auto">
      <Titulo Icon={Sparkles} onFechar={gerando ? undefined : onFechar}>{t('atas.ia.titulo')}</Titulo>
      <p className="text-xs text-rl-muted">{t('atas.ia.subtitulo')} {t('atas.ia.dica')}</p>
      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={12}
        aria-label={t('atas.ia.transcricao')}
        placeholder={t('atas.ia.placeholder')}
        className="input-field w-full resize-y text-xs font-mono"
        disabled={gerando}
      />
      <div className="flex items-center gap-2 flex-wrap">
        <input ref={inputArquivo} type="file" accept={ACEITOS} onChange={escolherArquivo} className="hidden" />
        <button type="button" onClick={() => inputArquivo.current?.click()} disabled={gerando} className="btn-secondary btn-sm">
          <Upload className="w-3.5 h-3.5" /> {t('callsAnalise.carregarArquivo')}
        </button>
        {arquivo && (
          <span className={`text-2xs ${arquivo.erro ? 'text-rl-red' : 'text-rl-muted'}`}>
            {arquivo.lendo ? <Loader2 className="w-3 h-3 inline animate-spin" /> : null} {arquivo.erro || arquivo.nome}
          </span>
        )}
        <button type="button" onClick={gerar} disabled={gerando || curta} className="btn-primary btn-sm ml-auto">
          {gerando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {gerando ? t('atas.ia.gerando') : t('atas.ia.gerar')}
        </button>
      </div>
      {erro && <p className="text-xs text-rl-red inline-flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" /> {erro}</p>}
    </Modal>
  )
}

// ─── Mudanças para conferir no cadastro ───────────────────────────────────────
export function MudancasIA({ mudancas }) {
  const { t } = useI18n()
  if (!mudancas?.length) return null
  return (
    <div className="rounded-xl bg-rl-gold/5 border border-rl-gold/30 p-4">
      <p className="text-xs font-bold text-rl-text inline-flex items-center gap-1.5 mb-1.5">
        <AlertTriangle className="w-3.5 h-3.5 text-rl-gold" /> {t('atas.ia.mudancas')}
      </p>
      <p className="text-2xs text-rl-muted mb-2">{t('atas.ia.mudancasAjuda')}</p>
      <ul className="space-y-1">
        {mudancas.map((m, i) => <li key={i} className="text-sm text-rl-text">• {m}</li>)}
      </ul>
    </div>
  )
}

// ─── Documentos da reunião no Google (anotações, transcrição, outras gravações) ──
export function DocumentosAta({ documentos }) {
  const { t } = useI18n()
  if (!documentos?.length) return null
  // O Google costuma pôr anotações e transcrição no mesmo documento: um link só, com os dois nomes.
  const porUrl = {}
  for (const d of documentos) (porUrl[d.url] ||= []).push(d)
  return (
    <div className="flex items-center gap-4 flex-wrap">
      {Object.entries(porUrl).map(([url, docs]) => (
        <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm text-rl-cyan hover:underline">
          {docs[0].tipo === 'gravacao' ? <Video className="w-4 h-4" /> : <FileText className="w-4 h-4" />} {docs.map((d) => t(`atas.ia.documentos.${d.tipo}`)).join(' + ')}
          <ExternalLink className="w-3 h-3" />
        </a>
      ))}
    </div>
  )
}

// ─── Usar as anotações do Gemini na íntegra ───────────────────────────────────
// Troca o resumo, as decisões e a atenção pelo texto inteiro das anotações; dá para voltar antes de salvar.
export function AnotacoesNaIntegra({ minuteId, template, onTemplate }) {
  const { t } = useI18n()
  const [anotacoes, setAnotacoes] = useState(null)
  const [anterior, setAnterior] = useState(null)

  useEffect(() => {
    if (!minuteId) return
    let vivo = true
    supabase.from('meeting_transcricoes').select('anotacoes').eq('minute_id', minuteId).maybeSingle()
      .then(({ data }) => { if (vivo) setAnotacoes(data?.anotacoes || null) })
    return () => { vivo = false }
  }, [minuteId])

  function alternar() {
    if (anterior) { onTemplate({ ...template, ...anterior }); setAnterior(null); return }
    const { resumo = '', decisoes = '', pontos_atencao = '' } = template
    setAnterior({ resumo, decisoes, pontos_atencao })
    onTemplate({ ...template, resumo: anotacoes, decisoes: '', pontos_atencao: '' })
  }

  if (!anotacoes) return null
  return (
    <div className="glass-card p-4 flex items-center gap-3 flex-wrap">
      <FileText className="w-4 h-4 text-rl-purple shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-rl-text">{t('atas.ia.integra.titulo')}</p>
        <p className="text-2xs text-rl-muted">{t(anterior ? 'atas.ia.integra.emUso' : 'atas.ia.integra.ajuda')}</p>
      </div>
      <button type="button" onClick={alternar} className="btn-secondary inline-flex items-center gap-1.5 text-xs px-3 py-1.5">
        {anterior ? <Undo2 className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
        {t(anterior ? 'atas.ia.integra.voltar' : 'atas.ia.integra.usar')}
      </button>
    </div>
  )
}

// ─── Transcrição guardada ─────────────────────────────────────────────────────
export function TranscricaoAta({ minuteId, onFechar }) {
  const { t } = useI18n()
  const [estado, setEstado] = useState(null) // null (lendo) | { texto } | { erro }
  useEffect(() => {
    let vivo = true
    supabase.from('meeting_transcricoes').select('texto').eq('minute_id', minuteId).maybeSingle()
      .then(({ data, error }) => { if (vivo) setEstado({ texto: data?.texto, erro: error?.message }) })
    return () => { vivo = false }
  }, [minuteId])
  return (
    <Modal onClose={onFechar} maxWidth="3xl" aria-label={t('atas.ia.transcricao')} className="flex flex-col gap-3 max-h-[90vh]">
      <Titulo Icon={FileText} onFechar={onFechar}>{t('atas.ia.transcricao')}</Titulo>
      {!estado && <p className="text-xs text-rl-muted"><Loader2 className="w-3.5 h-3.5 inline animate-spin" /> {t('comum.carregando')}</p>}
      {estado?.erro && <p className="text-xs text-rl-red">{estado.erro}</p>}
      {estado && !estado.erro && !estado.texto && <p className="text-sm text-rl-muted">{t('atas.ia.semTranscricao')}</p>}
      {estado?.texto && <div tabIndex={0} className="min-h-0 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-rl-text">{estado.texto}</div>}
    </Modal>
  )
}

// ─── Reuniões do Meet sem cliente ─────────────────────────────────────────────
// A busca automática não soube de qual cliente eram; quem está na página de um cliente diz que é dele.
export function ReunioesSemCliente({ projectId, onCriada }) {
  const { t } = useI18n()
  const [reunioes, setReunioes] = useState([])
  const [aberto, setAberto] = useState(false)
  const [ocupada, setOcupada] = useState(null)
  const [erro, setErro] = useState(null)

  useEffect(() => {
    let vivo = true
    apiFetch('/api/ata-ia', { body: { action: 'pendentes' } })
      .then((r) => { if (vivo) setReunioes(r.reunioes || []) })
      .catch(() => {}) // sem a rota (vite puro) ou sem acesso: o aviso só não aparece
    return () => { vivo = false }
  }, [])

  async function agir(r, action) {
    setOcupada(r.id); setErro(null)
    try {
      const res = await apiFetch('/api/ata-ia', { body: { action, reuniaoId: r.id, projectId } })
      setReunioes((lista) => lista.filter((x) => x.id !== r.id))
      if (res.ata) onCriada(res.ata)
    } catch (e) {
      setErro(e.message)
    } finally {
      setOcupada(null)
    }
  }

  if (!reunioes.length) return null
  return (
    <div className="glass-card p-4 space-y-3">
      <button type="button" onClick={() => setAberto((v) => !v)} className="w-full flex items-center gap-2 text-left">
        <Video className="w-4 h-4 text-rl-cyan" />
        <span className="text-sm font-bold text-rl-text">{t('atas.meet.semCliente', { count: reunioes.length })}</span>
        <ChevronDown className={`w-4 h-4 text-rl-muted ml-auto transition-transform ${aberto ? 'rotate-180' : ''}`} />
      </button>
      {aberto && (
        <>
          <p className="text-2xs text-rl-muted">{t('atas.meet.semClienteAjuda')}</p>
          <ul className="space-y-2">
            {reunioes.map((r) => (
              <li key={r.id} className="flex items-center gap-3 p-2 rounded-lg border border-rl-border bg-rl-surface/40 flex-wrap">
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-rl-text truncate">{r.titulo || t('atas.meet.semTitulo')}</p>
                  <p className="text-2xs text-rl-muted">
                    {[fmtDate(r.inicio), r.organizador, r.dominios.join(', ')].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <button type="button" disabled={!!ocupada} onClick={() => agir(r, 'ignorar')} className="text-xs text-rl-muted hover:text-rl-text px-2 py-1 disabled:opacity-40">
                  {t('atas.meet.ignorar')}
                </button>
                <button type="button" disabled={!!ocupada} onClick={() => agir(r, 'vincular')} className="btn-primary inline-flex items-center gap-1.5 text-xs px-3 py-1.5 disabled:opacity-50">
                  {ocupada === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  {ocupada === r.id ? t('atas.ia.gerando') : t('atas.meet.ehDeste')}
                </button>
              </li>
            ))}
          </ul>
          {erro && <p className="text-xs text-rl-red">{erro}</p>}
        </>
      )}
    </div>
  )
}
