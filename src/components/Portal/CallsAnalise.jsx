// Análise de calls de vendas no portal (módulo `calls`). Plano: docs/PLANO-analise-calls-portal.md.
// `view` vê o histórico e as análises; `edit` também manda transcrição nova e apaga.
// `analisar` devolve o id na hora e a análise termina no servidor: a tela só consulta até ficar pronta,
// então sair da tela não perde nada. A seção interna do cliente (CallsSecao) usa esta mesma tela em
// leitura, passando `chamar` com o JWT do time. Para o time (`gestao` no `list`) aparece também o
// limite diário do cliente e o "zerar o consumo de hoje" (LimiteDiario).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Plus, ArrowLeft, Loader2, AlertCircle, RefreshCw, Trash2, Upload, FileText, Mic,
  ThumbsUp, TrendingUp, AlertTriangle, HelpCircle, ArrowRight, RotateCcw, Gauge,
} from 'lucide-react'
import { portalCalls } from '../../lib/portal'
import { ACEITOS, extrairTexto } from '../../lib/extrairTexto'
import { Section, Empty, Details, PreText, fmtDate, fmtDateTime } from './PortalUI'
import { useI18n } from '../../i18n'

const MIN = 50
const MAX = 200000
const CONSULTA_MS = 3000

const COR_ROTULO = {
  excellent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/30',
  strong: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/30',
  average: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/30',
  critical: 'text-red-600 dark:text-red-400 bg-red-500/10 border-red-500/30',
}
// Mesmas faixas do servidor (rotuloNota em api/_calls_prompt.js), na escala 0–10.
const corBarra = (n) => (n >= 8.5 ? 'bg-emerald-500' : n >= 7 ? 'bg-sky-500' : n >= 5 ? 'bg-amber-500' : 'bg-red-500')
const GRUPOS = [
  { tipo: 'strength', Icone: ThumbsUp, cor: 'text-emerald-500' },
  { tipo: 'improvement', Icone: TrendingUp, cor: 'text-sky-500' },
  { tipo: 'critical_moment', Icone: AlertTriangle, cor: 'text-red-500' },
  { tipo: 'missed_question', Icone: HelpCircle, cor: 'text-amber-500' },
  { tipo: 'next_step', Icone: ArrowRight, cor: 'text-rl-purple' },
]
const diaSP = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(d))
const erroDaAnalise = (codigo) => ({ sobrecarga: 'erroSobrecarga', recusa: 'erroRecusa', interrompida: 'erroInterrompida' })[codigo] || 'erroGenerico'

function Rotulo({ a }) {
  const { t } = useI18n()
  if (a.status === 'processing') {
    return <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rl-muted"><Loader2 className="w-3.5 h-3.5 animate-spin" />{t('callsAnalise.analisando')}</span>
  }
  if (a.status === 'failed') {
    return <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-500"><AlertCircle className="w-3.5 h-3.5" />{t('callsAnalise.falhou')}</span>
  }
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2 py-0.5 rounded-full border ${COR_ROTULO[a.score_label] || ''}`}>
      <span className="tabular-nums">{a.overall_score}</span>{t(`callsAnalise.rotulos.${a.score_label}`)}
    </span>
  )
}

function Meta({ a }) {
  const { t } = useI18n()
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-rl-muted">
      <span className="font-semibold uppercase tracking-wider">{t(`callsAnalise.tipos.${a.tipo}.curto`)}</span>
      {a.metodologia_nome && <span>{t('callsAnalise.metodologiaX', { nome: a.metodologia_nome })}</span>}
      {a.vendedor && <span>{t('callsAnalise.vendedorX', { nome: a.vendedor })}</span>}
      {a.prospect && <span>{t('callsAnalise.prospectX', { nome: a.prospect })}</span>}
      <span>{a.data_call ? t('callsAnalise.callEm', { data: fmtDate(a.data_call) }) : fmtDateTime(a.created_at)}</span>
    </span>
  )
}

// ─── Limite diário (só o time) ───────────────────────────────────────────────
function LimiteDiario({ chamar, teto, usadas, zerado, onMudou }) {
  const { t } = useI18n()
  const [valor, setValor] = useState(String(teto))
  const [ocupado, setOcupado] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [erro, setErro] = useState(null)
  const numero = Number(valor)
  const valido = valor !== '' && Number.isInteger(numero) && numero >= 0 && numero <= 100
  const mudou = valido && numero !== teto

  const rodar = (action, extra) => {
    setOcupado(true); setErro(null)
    return chamar(action, extra)
      .then(() => { setConfirmando(false); return onMudou() })
      .catch((e) => setErro(e.message))
      .finally(() => setOcupado(false))
  }

  return (
    <div className="glass-card !p-4 space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-2 text-sm font-semibold text-rl-text">
          <Gauge className="w-4 h-4 text-rl-purple" /> {t('callsAnalise.limite.titulo')}
          <input
            type="number" min={0} max={100} step={1} value={valor} disabled={ocupado}
            onChange={(e) => setValor(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && mudou) rodar('limite', { teto: numero }) }}
            className="input-field !py-1 !px-2 w-20 text-sm tabular-nums" aria-invalid={!valido}
          />
        </label>
        {mudou && (
          <button type="button" onClick={() => rodar('limite', { teto: numero })} disabled={ocupado} className="btn-primary !py-1.5 text-xs inline-flex items-center gap-1.5">
            {ocupado && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{t('callsAnalise.limite.salvar')}
          </button>
        )}
        <span className="text-xs text-rl-muted tabular-nums">
          {teto === 0 ? t('callsAnalise.pausadas') : t('callsAnalise.usadasHoje', { usadas, teto })}
        </span>
        {confirmando ? (
          <span className="text-xs inline-flex flex-wrap items-center gap-2 ml-auto">
            <span className="text-rl-muted">{t('callsAnalise.limite.confirmarZerar')}</span>
            <button type="button" onClick={() => rodar('zerar')} disabled={ocupado} className="font-semibold text-rl-purple hover:underline inline-flex items-center gap-1">
              {ocupado && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{t('callsAnalise.limite.simZerar')}
            </button>
            <button type="button" onClick={() => setConfirmando(false)} className="text-rl-muted hover:text-rl-text">{t('callsAnalise.cancelar')}</button>
          </span>
        ) : (
          <button type="button" onClick={() => setConfirmando(true)} disabled={ocupado || !usadas} className="ml-auto text-xs font-semibold text-rl-muted hover:text-rl-text disabled:opacity-40 disabled:hover:text-rl-muted inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-rl-surface">
            <RotateCcw className="w-3.5 h-3.5" /> {t('callsAnalise.limite.zerar')}
          </button>
        )}
      </div>
      <p className="text-xs text-rl-muted">
        {valido ? t('callsAnalise.limite.dica') : <span className="text-red-500">{t('callsAnalise.limite.invalido')}</span>}
        {zerado && <> · {t('callsAnalise.limite.zeradoPor', { hora: fmtDateTime(zerado.em), nome: zerado.por || '—' })}</>}
      </p>
      {erro && <p className="text-xs text-red-500">{erro}</p>}
    </div>
  )
}

// ─── Histórico ───────────────────────────────────────────────────────────────
function Historico({ estado, podeEditar, onNova, onAbrir, chamar }) {
  const { t } = useI18n()
  const { analises, teto, usadasServidor, gestao, zerado, carregando, erro, recarregar } = estado
  const [vendedor, setVendedor] = useState('')
  const vendedores = useMemo(() => [...new Set(analises.map((a) => a.vendedor).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [analises])
  const lista = vendedor ? analises.filter((a) => a.vendedor === vendedor) : analises
  const hoje = diaSP(Date.now())
  // O servidor conta também as apagadas hoje (calls_uso); a conta local é só a reserva.
  const usadasHoje = usadasServidor ?? analises.filter((a) => a.status !== 'failed' && diaSP(a.created_at) === hoje).length

  return (
    <div className="space-y-4">
      <p className="text-sm text-rl-muted px-1 -mt-2">{t('callsAnalise.subtitulo')}</p>
      {gestao && teto != null && <LimiteDiario key={teto} chamar={chamar} teto={teto} usadas={usadasHoje} zerado={zerado} onMudou={recarregar} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {vendedores.length > 0 && (
            <select value={vendedor} onChange={(e) => setVendedor(e.target.value)} className="input-field !py-1.5 text-sm w-auto" aria-label={t('callsAnalise.filtroVendedor')}>
              <option value="">{t('callsAnalise.todosVendedores')}</option>
              {vendedores.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          )}
          <button type="button" onClick={recarregar} disabled={carregando} className="text-xs font-semibold text-rl-muted hover:text-rl-text inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-rl-surface">
            <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} /> {t('callsAnalise.atualizar')}
          </button>
        </div>
        {podeEditar && (
          <div className="flex items-center gap-3">
            {teto != null && !gestao && <span className="text-xs text-rl-muted tabular-nums">{teto === 0 ? t('callsAnalise.pausadas') : t('callsAnalise.usadasHoje', { usadas: usadasHoje, teto })}</span>}
            <button type="button" onClick={onNova} className="btn-primary text-sm inline-flex items-center gap-1.5"><Plus className="w-4 h-4" /> {t('callsAnalise.novaAnalise')}</button>
          </div>
        )}
      </div>

      {carregando && !analises.length ? (
        <div className="glass-card p-10 flex justify-center text-rl-muted"><Loader2 className="w-5 h-5 animate-spin" /></div>
      ) : erro && !analises.length ? (
        <div className="glass-card p-8 text-center text-sm text-rl-text"><AlertCircle className="w-7 h-7 mx-auto text-red-400 mb-2" />{erro}</div>
      ) : lista.length ? (
        <div className="space-y-2">
          {lista.map((a) => (
            <button key={a.id} type="button" onClick={() => onAbrir(a.id)} className="glass-card !p-4 w-full text-left flex items-start gap-3 hover:border-rl-purple transition">
              <span className="w-10 h-10 shrink-0 rounded-xl bg-rl-purple/10 text-rl-purple inline-flex items-center justify-center"><Mic className="w-5 h-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-rl-text leading-snug truncate">{a.titulo}</span>
                <span className="mt-1 block"><Meta a={a} /></span>
              </span>
              <span className="shrink-0 mt-0.5"><Rotulo a={a} /></span>
            </button>
          ))}
        </div>
      ) : (
        <Empty text={t('callsAnalise.vazio')} hint={podeEditar ? t('callsAnalise.vazioDica') : null} />
      )}
    </div>
  )
}

// ─── Nova análise ────────────────────────────────────────────────────────────
function NovaAnalise({ chamar, metodologias, inicial, onCriada, onVoltar }) {
  const { t, locale } = useI18n()
  const [f, setF] = useState(() => ({ titulo: '', tipo: '', metodologiaId: '', vendedor: '', prospect: '', dataCall: '', contexto: '', transcricao: '', ...inicial }))
  const [arquivo, setArquivo] = useState(null) // { nome, lendo, erro }
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState(null)
  const inputArquivo = useRef(null)
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }))
  // Metodologias que servem para o tipo escolhido (a universal serve para os dois).
  const doTipo = metodologias.filter((m) => m.tipo === 'universal' || m.tipo === f.tipo)
  // Sem escolha (ou escolha que não serve ao tipo), vale a padrão do tipo, que vem primeiro na lista.
  const metodologiaId = doTipo.some((m) => m.id === f.metodologiaId) ? f.metodologiaId : (doTipo.find((m) => m.padrao)?.id || '')
  const n = f.transcricao.trim().length
  const valido = f.titulo.trim() && f.tipo && n >= MIN && n <= MAX

  async function escolherArquivo(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setArquivo({ nome: file.name, lendo: true })
    try {
      const texto = await extrairTexto(file)
      setF((v) => ({ ...v, transcricao: texto, titulo: v.titulo || file.name.replace(/\.[^.]+$/, '') }))
      setArquivo({ nome: file.name })
    } catch (err) {
      setArquivo({ nome: file.name, erro: t(`callsAnalise.arquivoErros.${err.codigo || 'ler'}`) })
    }
  }

  async function enviar(e) {
    e.preventDefault()
    if (!valido || enviando) return
    setEnviando(true); setErro(null)
    try {
      const { id } = await chamar('analisar', { ...f, metodologiaId: metodologiaId || undefined, transcricao: f.transcricao.trim() })
      onCriada(id)
    } catch (err) {
      setErro(err.message)
      setEnviando(false)
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <button type="button" onClick={onVoltar} className="text-sm font-semibold text-rl-muted hover:text-rl-text inline-flex items-center gap-1.5"><ArrowLeft className="w-4 h-4" /> {t('callsAnalise.voltar')}</button>

      <Section title={t('callsAnalise.sobreACall')}>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="sm:col-span-2 block">
            <span className="label-field">{t('callsAnalise.campos.titulo')} *</span>
            <input value={f.titulo} onChange={set('titulo')} maxLength={200} className="input-field w-full" placeholder={t('callsAnalise.campos.tituloEx')} />
          </label>
          <fieldset className="sm:col-span-2">
            <legend className="label-field">{t('callsAnalise.campos.tipo')} *</legend>
            <div className="grid sm:grid-cols-2 gap-2">
              {['sdr', 'closer'].map((tp) => (
                <label key={tp} className={`cursor-pointer rounded-xl border px-3 py-2.5 transition ${f.tipo === tp ? 'border-rl-purple bg-rl-purple/5' : 'border-rl-border hover:border-rl-purple/50'}`}>
                  <input type="radio" name="tipo" value={tp} checked={f.tipo === tp} onChange={set('tipo')} className="sr-only" />
                  <span className="block text-sm font-semibold text-rl-text">{t(`callsAnalise.tipos.${tp}.nome`)}</span>
                  <span className="block text-xs text-rl-muted">{t(`callsAnalise.tipos.${tp}.descricao`)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {f.tipo && doTipo.length > 0 && (
            <label className="sm:col-span-2 block">
              <span className="label-field">{t('callsAnalise.campos.metodologia')}</span>
              <select value={metodologiaId} onChange={set('metodologiaId')} className="input-field w-full">
                {doTipo.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
            </label>
          )}
          <label className="block">
            <span className="label-field">{t('callsAnalise.campos.vendedor')}</span>
            <input value={f.vendedor} onChange={set('vendedor')} maxLength={120} className="input-field w-full" />
          </label>
          <label className="block">
            <span className="label-field">{t('callsAnalise.campos.prospect')}</span>
            <input value={f.prospect} onChange={set('prospect')} maxLength={200} className="input-field w-full" />
          </label>
          <label className="block">
            <span className="label-field">{t('callsAnalise.campos.data')}</span>
            <input type="date" value={f.dataCall} onChange={set('dataCall')} className="input-field w-full" />
          </label>
          <label className="sm:col-span-2 block">
            <span className="label-field">{t('callsAnalise.campos.contexto')}</span>
            <textarea value={f.contexto} onChange={set('contexto')} maxLength={4000} rows={2} className="input-field w-full" placeholder={t('callsAnalise.campos.contextoEx')} />
          </label>
        </div>
      </Section>

      <Section
        title={`${t('callsAnalise.campos.transcricao')} *`}
        subtitle={t('callsAnalise.transcricaoDica')}
        right={(
          <>
            <input ref={inputArquivo} type="file" accept={ACEITOS} onChange={escolherArquivo} className="hidden" />
            <button type="button" onClick={() => inputArquivo.current?.click()} disabled={arquivo?.lendo} className="btn-secondary text-sm inline-flex items-center gap-1.5">
              {arquivo?.lendo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} {t('callsAnalise.carregarArquivo')}
            </button>
          </>
        )}
      >
        {arquivo && !arquivo.lendo && (
          <p className={`mb-2 text-xs inline-flex items-center gap-1.5 ${arquivo.erro ? 'text-red-500' : 'text-rl-muted'}`}>
            {arquivo.erro ? <AlertCircle className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
            {arquivo.erro || t('callsAnalise.arquivoLido', { nome: arquivo.nome })}
          </p>
        )}
        <textarea value={f.transcricao} onChange={set('transcricao')} rows={12} className="input-field w-full font-mono text-[13px]" placeholder={t('callsAnalise.transcricaoEx')} />
        <p className={`mt-1 text-xs tabular-nums ${n > MAX ? 'text-red-500' : 'text-rl-muted'}`}>
          {t('callsAnalise.caracteres', { n: n.toLocaleString(locale), max: MAX.toLocaleString(locale) })}
          {n > 0 && n < MIN && ` · ${t('callsAnalise.curtaDemais')}`}
        </p>
      </Section>

      {erro && <p className="flex items-center gap-2 text-sm text-red-500"><AlertCircle className="w-4 h-4 shrink-0" />{erro}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={!valido || enviando} className="btn-primary inline-flex items-center gap-2">
          {enviando && <Loader2 className="w-4 h-4 animate-spin" />} {t('callsAnalise.analisar')}
        </button>
        <span className="text-xs text-rl-muted">{t('callsAnalise.analisarDica')}</span>
      </div>
    </form>
  )
}

// ─── Detalhe ─────────────────────────────────────────────────────────────────
function Detalhe({ chamar, id, podeEditar, onVoltar, onApagada, onRefazer }) {
  const { t } = useI18n()
  const [a, setA] = useState(null)
  const [erro, setErro] = useState(null)
  const [confirmando, setConfirmando] = useState(false)
  const [apagando, setApagando] = useState(false)

  useEffect(() => {
    let vivo = true
    let timer
    const ler = () => chamar('get', { id })
      .then((r) => {
        if (!vivo) return
        setA(r.analise); setErro(null)
        if (r.analise.status === 'processing') timer = setTimeout(ler, CONSULTA_MS)
      })
      .catch((e) => { if (vivo) setErro(e.message) })
    ler()
    return () => { vivo = false; clearTimeout(timer) }
  }, [chamar, id])

  async function apagar() {
    setApagando(true)
    try { await chamar('apagar', { id }); onApagada() } catch (e) { setErro(e.message); setApagando(false); setConfirmando(false) }
  }

  const voltar = <button type="button" onClick={onVoltar} className="text-sm font-semibold text-rl-muted hover:text-rl-text inline-flex items-center gap-1.5"><ArrowLeft className="w-4 h-4" /> {t('callsAnalise.voltar')}</button>
  if (!a) {
    return (
      <div className="space-y-4">
        {voltar}
        <div className="glass-card p-10 flex justify-center text-rl-muted">
          {erro ? <span className="text-sm text-red-500 inline-flex items-center gap-2"><AlertCircle className="w-4 h-4" />{erro}</span> : <Loader2 className="w-5 h-5 animate-spin" />}
        </div>
      </div>
    )
  }

  const pesos = Object.fromEntries((a.criterios || []).map((c) => [c.nome, c.peso]))
  const feedback = a.feedback || []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {voltar}
        {podeEditar && a.status !== 'processing' && (
          confirmando ? (
            <span className="inline-flex items-center gap-2 text-sm">
              <span className="text-rl-muted">{t('callsAnalise.confirmarApagar')}</span>
              <button type="button" onClick={apagar} disabled={apagando} className="font-semibold text-red-500 hover:underline inline-flex items-center gap-1">{apagando && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{t('callsAnalise.simApagar')}</button>
              <button type="button" onClick={() => setConfirmando(false)} className="font-semibold text-rl-muted hover:text-rl-text">{t('callsAnalise.cancelar')}</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmando(true)} className="text-sm font-semibold text-rl-muted hover:text-red-500 inline-flex items-center gap-1.5"><Trash2 className="w-4 h-4" /> {t('callsAnalise.apagar')}</button>
          )
        )}
      </div>

      <div className="glass-card p-5 flex flex-wrap items-center gap-5">
        {a.status === 'completed' && (
          <div className={`w-20 h-20 shrink-0 rounded-2xl border flex flex-col items-center justify-center ${COR_ROTULO[a.score_label] || ''}`}>
            <span className="text-3xl font-bold tabular-nums leading-none">{a.overall_score}</span>
            <span className="text-[10px] font-bold uppercase tracking-wider mt-1">{t(`callsAnalise.rotulos.${a.score_label}`)}</span>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-bold text-rl-text leading-snug">{a.titulo}</h3>
          <div className="mt-1"><Meta a={a} /></div>
          {a.status === 'completed' && <p className="mt-1 text-[11px] text-rl-muted">{t('callsAnalise.notaGeralDica')}</p>}
        </div>
      </div>

      {a.status === 'processing' && (
        <div className="glass-card p-8 text-center">
          <Loader2 className="w-7 h-7 mx-auto text-rl-purple animate-spin mb-3" />
          <p className="text-sm font-semibold text-rl-text">{t('callsAnalise.analisandoTitulo')}</p>
          <p className="text-xs text-rl-muted mt-1">{t('callsAnalise.analisandoDica')}</p>
        </div>
      )}

      {a.status === 'failed' && (
        <div className="glass-card p-6 text-center">
          <AlertCircle className="w-7 h-7 mx-auto text-red-400 mb-2" />
          <p className="text-sm text-rl-text">{t(`callsAnalise.${erroDaAnalise(a.erro)}`)}</p>
          {podeEditar && (
            <button type="button" onClick={() => onRefazer(a)} className="btn-secondary text-sm mt-4 inline-flex items-center gap-1.5"><RotateCcw className="w-4 h-4" /> {t('callsAnalise.tentarDeNovo')}</button>
          )}
        </div>
      )}

      {a.status === 'completed' && (
        <>
          {a.resumo && <Section title={t('callsAnalise.resumo')}><PreText text={a.resumo} /></Section>}

          <Section title={t('callsAnalise.criterios')} subtitle={t('callsAnalise.criteriosDica')}>
            <div className="space-y-4">
              {(a.scores || []).map((s) => (
                <div key={s.criterio}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-semibold text-rl-text">{s.criterio}{pesos[s.criterio] > 1 && <span className="ml-1.5 text-[10px] font-semibold text-rl-muted">{t('callsAnalise.pesoX', { peso: pesos[s.criterio] })}</span>}</span>
                    <span className="text-sm font-bold tabular-nums text-rl-text">{s.nota}<span className="text-rl-muted font-medium">/10</span></span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-rl-surface overflow-hidden"><div className={`h-full rounded-full ${corBarra(s.nota)}`} style={{ width: `${s.nota * 10}%` }} /></div>
                  {s.justificativa && <p className="mt-1.5 text-xs text-rl-muted leading-relaxed">{s.justificativa}</p>}
                </div>
              ))}
            </div>
          </Section>

          <div className="grid lg:grid-cols-2 gap-4">
            {GRUPOS.map(({ tipo, Icone, cor }) => {
              const itens = feedback.filter((x) => x.tipo === tipo)
              if (!itens.length) return null
              return (
                <Section key={tipo} title={<span className="inline-flex items-center gap-2"><Icone className={`w-4 h-4 ${cor}`} />{t(`callsAnalise.feedback.${tipo}`)}</span>}>
                  <ul className="space-y-2">
                    {itens.map((x, i) => <li key={i} className="text-sm text-rl-text leading-relaxed pl-3 border-l-2 border-rl-border">{x.texto}</li>)}
                  </ul>
                </Section>
              )
            })}
          </div>
        </>
      )}

      {a.contexto && <Details title={t('callsAnalise.campos.contexto')}><PreText text={a.contexto} /></Details>}
      <Details title={t('callsAnalise.verTranscricao')}><div className="max-h-[480px] overflow-y-auto"><PreText text={a.transcricao} /></div></Details>
    </div>
  )
}

// ─── Módulo ──────────────────────────────────────────────────────────────────
export default function CallsAnalise({ projectId, token, level, chamar: chamarExterno }) {
  const podeEditar = level === 'edit'
  const chamar = useMemo(() => chamarExterno || ((action, extra) => portalCalls(projectId, token, action, extra)), [chamarExterno, projectId, token])
  const [metodologias, setMetodologias] = useState([])
  // A extensão do Chrome abre o portal com ?aba=calls&metodologia=&tipo=&titulo=&vendedor= depois do
  // checklist: começa na Nova análise já preenchida (só quem pode analisar).
  const [params, setParams] = useSearchParams()
  const [tela, setTela] = useState(() => {
    const m = params.get('metodologia')
    if (!podeEditar || !m) return { modo: 'lista' }
    return { modo: 'nova', doLink: true, inicial: { metodologiaId: m, tipo: params.get('tipo') || '', titulo: params.get('titulo') || '', vendedor: params.get('vendedor') || '' } }
  }) // lista | nova (inicial) | detalhe (id)
  useEffect(() => {
    if (!params.has('metodologia')) return
    setParams((p) => { const n = new URLSearchParams(p); for (const k of ['metodologia', 'tipo', 'titulo', 'vendedor']) n.delete(k); return n }, { replace: true })
  }, [params, setParams])
  const [analises, setAnalises] = useState([])
  const [teto, setTeto] = useState(null)
  const [usadasServidor, setUsadasServidor] = useState(null)
  const [gestao, setGestao] = useState(false)
  const [zerado, setZerado] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(null)

  const recarregar = useCallback(() => {
    setCarregando(true)
    return chamar('list')
      .then((r) => { setAnalises(r.analises || []); setTeto(Number.isInteger(r.teto) ? r.teto : null); setUsadasServidor(Number.isInteger(r.usadasHoje) ? r.usadasHoje : null); setGestao(!!r.gestao); setZerado(r.zerado || null); setMetodologias(r.metodologias || []); setErro(null) })
      .catch((e) => setErro(e.message))
      .finally(() => setCarregando(false))
  }, [chamar])

  // Na Nova análise vinda da extensão a lista nunca abriu: carrega para ter as metodologias.
  useEffect(() => { if (tela.modo === 'lista' || tela.doLink) recarregar() }, [tela.modo, tela.doLink, recarregar])
  // Enquanto alguma análise da lista estiver em andamento, relê de tempos em tempos.
  const emAndamento = tela.modo === 'lista' && analises.some((a) => a.status === 'processing')
  useEffect(() => {
    if (!emAndamento) return undefined
    const id = setInterval(recarregar, CONSULTA_MS * 2)
    return () => clearInterval(id)
  }, [emAndamento, recarregar])
  useEffect(() => { window.scrollTo({ top: 0 }) }, [tela])

  const lista = () => setTela({ modo: 'lista' })
  if (tela.modo === 'nova') {
    return <NovaAnalise chamar={chamar} metodologias={metodologias} inicial={tela.inicial} onVoltar={lista} onCriada={(id) => setTela({ modo: 'detalhe', id })} />
  }
  if (tela.modo === 'detalhe') {
    return (
      <Detalhe
        key={tela.id}
        chamar={chamar} id={tela.id} podeEditar={podeEditar}
        onVoltar={lista} onApagada={lista}
        onRefazer={(a) => setTela({ modo: 'nova', inicial: { titulo: a.titulo, tipo: a.tipo, metodologiaId: a.metodologia_id || '', vendedor: a.vendedor || '', prospect: a.prospect || '', dataCall: a.data_call || '', contexto: a.contexto || '', transcricao: a.transcricao || '' } })}
      />
    )
  }
  return (
    <Historico
      estado={{ analises, teto, usadasServidor, gestao, zerado, carregando, erro, recarregar }}
      podeEditar={podeEditar} chamar={chamar}
      onNova={() => setTela({ modo: 'nova' })}
      onAbrir={(id) => setTela({ modo: 'detalhe', id })}
    />
  )
}
