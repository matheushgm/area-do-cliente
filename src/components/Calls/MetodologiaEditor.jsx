// Editor da metodologia de vendas do projeto (Fase 3 do plano docs/PLANO-analise-calls-portal.md).
// O mesmo componente roda no portal (módulo `metodologia`; `view` lê, `edit` grava) e na seção
// interna do cliente (CallsSecao, o time sempre edita). Quem chama passa `chamar(action, extra)`;
// sem ele, usa a sessão do portal. Validação e gravação: api/calls-metodologia.js.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, ArrowLeft, Loader2, AlertCircle, Trash2, Sparkles, ChevronUp, ChevronDown, ChevronRight, X, Check, ListChecks, Copy, Lock, AlertTriangle, FileText, HelpCircle, Target, Clock } from 'lucide-react'
import { portalMetodologia } from '../../lib/portal'
import { Section, Empty, fmtDate } from '../Portal/PortalUI'
import { useI18n } from '../../i18n'

const TIPOS = ['sdr', 'closer', 'universal']
const FAIXAS = ['band1_3', 'band4_6', 'band7_8', 'band9_10']
const novoId = () => crypto.randomUUID()

const nova = () => ({
  nome: '', tipo: 'universal', descricao: '', duracao_ideal_min: '', etapas: [],
  criterios: [{ id: novoId(), etapa_id: null, nome: '', descricao: '', sinais: '', erros: '', peso: 1, critico: false, rubrica: null }],
})

// Cópia editável de uma metodologia padrão: ids novos (os critérios seguem as etapas copiadas).
function duplicar(doc, nome) {
  const ids = new Map(doc.etapas.map((e) => [e.id, novoId()]))
  return {
    ...doc, nome,
    etapas: doc.etapas.map((e) => ({ ...e, id: ids.get(e.id) })),
    criterios: doc.criterios.map((c) => ({ ...c, id: novoId(), etapa_id: ids.get(c.etapa_id) || null })),
  }
}

// Troca o item i por f(item), move ou tira, sem mexer no resto.
const mudar = (lista, i, f) => lista.map((x, j) => (j === i ? f(x) : x))
const mover = (lista, i, d) => {
  const j = i + d
  if (j < 0 || j >= lista.length) return lista
  const out = [...lista]; [out[i], out[j]] = [out[j], out[i]]
  return out
}
const tirar = (lista, i) => lista.filter((_, j) => j !== i)
const alternarEm = (set, id) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); return n }
const criterioNovo = (etapaId) => ({ id: novoId(), etapa_id: etapaId, nome: '', descricao: '', sinais: '', erros: '', peso: 1, critico: false, rubrica: null })
const rubricaVazia = (r) => !r || FAIXAS.every((f) => !String(r[f] || '').trim())
// Cor de cada faixa da rubrica (vermelho → verde), na leitura e na edição.
const COR_FAIXA = {
  band1_3: { caixa: 'border-red-500/25 bg-red-500/[0.06]', ponto: 'bg-red-500', nota: 'text-red-600 dark:text-red-400' },
  band4_6: { caixa: 'border-amber-500/30 bg-amber-500/[0.07]', ponto: 'bg-amber-500', nota: 'text-amber-600 dark:text-amber-400' },
  band7_8: { caixa: 'border-blue-500/25 bg-blue-500/[0.06]', ponto: 'bg-blue-500', nota: 'text-blue-600 dark:text-blue-400' },
  band9_10: { caixa: 'border-emerald-500/25 bg-emerald-500/[0.06]', ponto: 'bg-emerald-500', nota: 'text-emerald-600 dark:text-emerald-400' },
}
const BTN_ICONE = 'p-1.5 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface disabled:opacity-30 disabled:hover:bg-transparent'

// Bloco da etapa (Script, Perguntas-chave, Critérios), como no sales-coach-ai.
function Bloco({ icone: Icone, cor, titulo, onAdicionar, children }) {
  const { t } = useI18n()
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-[13px] font-semibold text-rl-text inline-flex items-center gap-1.5"><Icone className={`w-4 h-4 ${cor}`} />{titulo}</h4>
        {onAdicionar && (
          <button type="button" onClick={onAdicionar} className="text-xs font-semibold text-rl-purple hover:underline inline-flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" /> {t('callsMetodologia.adicionar')}
          </button>
        )}
      </div>
      {children}
    </div>
  )
}

// Script ou perguntas da etapa: lista numerada na leitura, um campo por item na edição.
function Itens({ itens, editar, onMudar, vazio }) {
  const { t } = useI18n()
  if (!itens.length) return <p className="text-xs italic text-rl-muted">{vazio}</p>
  if (!editar) return <ol className="list-decimal pl-6 space-y-1 text-sm text-rl-text marker:text-rl-muted">{itens.map((x, i) => <li key={i}>{x}</li>)}</ol>
  return (
    <div className="space-y-2">
      {itens.map((x, i) => (
        <div key={i} className="flex items-start gap-2">
          <span className="mt-2.5 w-5 shrink-0 text-xs text-rl-muted tabular-nums">{i + 1}.</span>
          <textarea value={x} rows={2} maxLength={500} onChange={(ev) => onMudar(mudar(itens, i, () => ev.target.value))} className="input-field w-full text-sm" />
          <button type="button" onClick={() => onMudar(tirar(itens, i))} className={`${BTN_ICONE} mt-1.5 hover:!text-red-500`} aria-label={t('callsMetodologia.tirarItem')}><Trash2 className="w-4 h-4" /></button>
        </div>
      ))}
    </div>
  )
}

function Criterio({ c, editar, etapas, onMudar, onTirar, aberta, onAlternar, gerando, onGerar }) {
  const { t } = useI18n()
  const temRubrica = !rubricaVazia(c.rubrica)
  const botaoRubrica = (editar || temRubrica) && (
    <button type="button" onClick={onAlternar} className="text-xs font-semibold text-rl-purple hover:underline">
      {aberta ? t('callsMetodologia.esconderRubrica') : temRubrica ? t('callsMetodologia.verRubrica') : t('callsMetodologia.semRubrica')}
    </button>
  )
  const rubrica = aberta && (
    <div className="space-y-2 pt-1">
      <p className="text-[11px] text-rl-muted">{t('callsMetodologia.rubricaDica')}</p>
      <div className="grid sm:grid-cols-2 gap-3">
        {FAIXAS.map((f) => (
          <label key={f} className={`block rounded-xl border p-2.5 ${COR_FAIXA[f].caixa}`}>
            <span className="flex flex-wrap items-center gap-x-1.5 px-0.5 pb-2 text-xs">
              <span className={`w-2 h-2 rounded-full ${COR_FAIXA[f].ponto}`} />
              <span className={`font-bold ${COR_FAIXA[f].nota}`}>{t(`callsMetodologia.faixas.${f}.nota`)}</span>
              <span className="text-rl-muted">— {t(`callsMetodologia.faixas.${f}.rotulo`)}</span>
            </span>
            {editar ? (
              <textarea
                value={c.rubrica?.[f] || ''} rows={6} maxLength={1000} className="input-field w-full text-[13px]"
                onChange={(ev) => onMudar('rubrica', { ...Object.fromEntries(FAIXAS.map((x) => [x, c.rubrica?.[x] || ''])), [f]: ev.target.value })}
              />
            ) : (
              <span className="block rounded-lg border border-rl-border/60 bg-rl-card/70 px-3 py-2 text-[13px] leading-relaxed text-rl-text">{c.rubrica?.[f] || '—'}</span>
            )}
          </label>
        ))}
      </div>
      {editar && (
        <button type="button" onClick={onGerar} disabled={!!gerando || !c.nome.trim()} className="text-xs font-semibold text-rl-purple hover:underline inline-flex items-center gap-1 disabled:opacity-50">
          {gerando === c.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          {temRubrica ? t('callsMetodologia.refazerRubrica') : t('callsMetodologia.gerarRubrica')}
        </button>
      )}
    </div>
  )

  if (!editar) {
    return (
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-rl-text">{c.nome}</span>
          <span className="rounded-full border border-rl-border px-2 py-0.5 text-[11px] text-rl-muted tabular-nums">{t('callsMetodologia.pesoChip', { peso: c.peso })}</span>
          {c.critico && (
            <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> {t('callsMetodologia.campos.critico')}
            </span>
          )}
          {botaoRubrica}
        </div>
        {c.descricao && <p className="text-xs text-rl-muted">{c.descricao}</p>}
        {c.sinais && <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-start gap-1"><Check className="w-3.5 h-3.5 mt-px shrink-0" />{c.sinais}</p>}
        {c.erros && <p className="text-xs text-red-500 flex items-start gap-1"><X className="w-3.5 h-3.5 mt-px shrink-0" />{c.erros}</p>}
        {rubrica}
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-rl-border bg-rl-surface/40 p-3 space-y-3">
      <div className="flex items-center gap-2">
        <input
          value={c.nome} onChange={(ev) => onMudar('nome', ev.target.value)} maxLength={80} className="input-field w-full font-semibold"
          placeholder={t('callsMetodologia.campos.criterioNome')} aria-label={t('callsMetodologia.campos.criterioNome')}
        />
        <button
          type="button" role="switch" aria-checked={!!c.critico} onClick={() => onMudar('critico', !c.critico)} title={t('callsMetodologia.criticoDica')}
          className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${c.critico ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'border-rl-border text-rl-muted hover:text-rl-text'}`}
        >
          <AlertTriangle className="w-3.5 h-3.5" /> {t('callsMetodologia.campos.critico')}
        </button>
        <button type="button" onClick={onTirar} className={`${BTN_ICONE} hover:!text-red-500`} aria-label={t('callsMetodologia.tirarCriterio')}><Trash2 className="w-4 h-4" /></button>
      </div>
      {c.descricao && (
        <label className="block">
          <span className="label-field">{t('callsMetodologia.campos.criterioDescricao')}</span>
          <input value={c.descricao} onChange={(ev) => onMudar('descricao', ev.target.value)} maxLength={1000} className="input-field w-full text-[13px]" />
        </label>
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="label-field">{t('callsMetodologia.campos.sinais')}</span>
          <textarea value={c.sinais || ''} onChange={(ev) => onMudar('sinais', ev.target.value)} rows={3} maxLength={1000} className="input-field w-full text-[13px]" placeholder={t('callsMetodologia.campos.sinaisEx')} />
        </label>
        <label className="block">
          <span className="label-field">{t('callsMetodologia.campos.erros')}</span>
          <textarea value={c.erros || ''} onChange={(ev) => onMudar('erros', ev.target.value)} rows={3} maxLength={1000} className="input-field w-full text-[13px]" placeholder={t('callsMetodologia.campos.errosEx')} />
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block w-24">
          <span className="label-field">{t('callsMetodologia.campos.peso')}</span>
          <input type="number" min={0.5} max={10} step={0.5} value={c.peso} onChange={(ev) => onMudar('peso', ev.target.value)} className="input-field w-full" />
        </label>
        <label className="block min-w-[11rem]">
          <span className="label-field">{t('callsMetodologia.campos.etapa')}</span>
          <select value={c.etapa_id || ''} onChange={(ev) => onMudar('etapa_id', ev.target.value || null)} className="input-field w-full">
            <option value="">{t('callsMetodologia.semEtapa')}</option>
            {etapas.map((e, i) => <option key={e.id} value={e.id}>{e.nome || t('callsMetodologia.etapaN', { n: i + 1 })}</option>)}
          </select>
        </label>
        <span className="pb-2.5">{botaoRubrica}</span>
      </div>
      {rubrica}
    </div>
  )
}

// ─── Lista ───────────────────────────────────────────────────────────────────
function Lista({ metodologias, padroes, carregando, erro, podeEditar, onAbrir, onAbrirPadrao, onNova }) {
  const { t } = useI18n()
  return (
    <div className="space-y-4">
      <p className="text-sm text-rl-muted px-1 -mt-2">{t('callsMetodologia.subtitulo')}</p>
      {padroes.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-rl-muted px-1">{t('callsMetodologia.padroes')}</h3>
          {padroes.map((m) => <Cartao key={m.id} m={m} padrao onAbrir={() => onAbrirPadrao(m)} />)}
          <p className="text-xs text-rl-muted px-1">{t(podeEditar ? 'callsMetodologia.padroesDica' : 'callsMetodologia.padroesDicaLeitura')}</p>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-rl-muted px-1">{t('callsMetodologia.proprias')}</h3>
        {podeEditar && (
          <button type="button" onClick={onNova} className="btn-secondary text-sm inline-flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> {t('callsMetodologia.novaEmBranco')}
          </button>
        )}
      </div>
      {carregando && !metodologias.length ? (
        <div className="glass-card p-10 flex justify-center text-rl-muted"><Loader2 className="w-5 h-5 animate-spin" /></div>
      ) : erro && !metodologias.length ? (
        <div className="glass-card p-8 text-center text-sm text-rl-text"><AlertCircle className="w-7 h-7 mx-auto text-red-400 mb-2" />{erro}</div>
      ) : metodologias.length ? (
        <div className="space-y-2">
          {metodologias.map((m) => <Cartao key={m.id} m={m} onAbrir={() => onAbrir(m)} />)}
        </div>
      ) : (
        <Empty text={t('callsMetodologia.vazio')} hint={podeEditar ? t('callsMetodologia.vazioDica') : null} />
      )}
    </div>
  )
}

function Cartao({ m, padrao, onAbrir }) {
  const { t } = useI18n()
  return (
    <button type="button" onClick={onAbrir} className="glass-card !p-4 w-full text-left flex items-start gap-3 hover:border-rl-purple transition">
      <span className="w-10 h-10 shrink-0 rounded-xl bg-rl-purple/10 text-rl-purple inline-flex items-center justify-center"><ListChecks className="w-5 h-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-rl-text leading-snug truncate">{m.nome}</span>
        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-rl-muted">
          <span className="font-semibold uppercase tracking-wider">{t(`callsMetodologia.tipos.${m.tipo}`)}</span>
          <span>{t('callsMetodologia.nCriterios', { count: m.criterios?.length || 0 })}</span>
          <span>{t('callsMetodologia.nEtapas', { count: m.etapas?.length || 0 })}</span>
          {padrao
            ? <span className="inline-flex items-center gap-1"><Lock className="w-3 h-3" />{t('callsMetodologia.padraoSelo')}</span>
            : <span>{t('callsMetodologia.editadaPor', { nome: m.atualizado_por_nome || '—', data: fmtDate(m.updated_at) })}</span>}
        </span>
      </span>
    </button>
  )
}

// ─── Editor ──────────────────────────────────────────────────────────────────
// Layout do sales-coach-ai: cada etapa é um cartão que abre, com o script, as perguntas-chave e os
// critérios dela. Critério sem etapa fica em "Critérios gerais", no fim.
function Editor({ chamar, inicial, podeEditar: podeEditarNivel, onVoltar, onSalva, onApagada, onDuplicar }) {
  const { t } = useI18n()
  const [m, setM] = useState(inicial.doc)
  const podeEditar = podeEditarNivel && !inicial.padrao // a padrão é de todos: só duplicando
  const [meta, setMeta] = useState(inicial.meta) // { id, versao, por, em } ou null (nova)
  const [sujo, setSujo] = useState(!inicial.meta)
  const [salvando, setSalvando] = useState(false)
  const [gerando, setGerando] = useState(null) // null | 'todas' | id do critério
  const [confirmando, setConfirmando] = useState(false)
  const [erro, setErro] = useState(null)
  const [aviso, setAviso] = useState(null)
  const [abertas, setAbertas] = useState(() => new Set()) // rubricas abertas
  const [etapasAbertas, setEtapasAbertas] = useState(() => new Set(inicial.doc.etapas[0] ? [inicial.doc.etapas[0].id] : []))

  const editar = (f) => { setM((v) => f(v)); setSujo(true); setAviso(null) }
  const set = (k) => (e) => editar((v) => ({ ...v, [k]: e.target.value }))
  const setEtapa = (i, k, val) => editar((v) => ({ ...v, etapas: mudar(v.etapas, i, (x) => ({ ...x, [k]: val })) }))
  const setCriterio = (i, k, val) => editar((v) => ({ ...v, criterios: mudar(v.criterios, i, (x) => ({ ...x, [k]: val })) }))
  const addCriterio = (etapaId) => {
    const c = criterioNovo(etapaId)
    editar((v) => ({ ...v, criterios: [...v.criterios, c] }))
  }
  const addEtapa = () => {
    const e = { id: novoId(), nome: '', objetivo: '', duracao_min: '', roteiro: [], perguntas: [] }
    editar((v) => ({ ...v, etapas: [...v.etapas, e] }))
    setEtapasAbertas((s) => new Set([...s, e.id]))
  }

  const semRubrica = m.criterios.filter((c) => c.nome.trim() && !c.rubrica?.band1_3)
  const idsEtapa = new Set(m.etapas.map((e) => e.id))
  const comIndice = m.criterios.map((c, i) => ({ c, i }))
  const gerais = comIndice.filter(({ c }) => !idsEtapa.has(c.etapa_id))

  async function salvar() {
    setSalvando(true); setErro(null)
    try {
      const { metodologia } = await chamar('salvar', { metodologia: m, ...(meta ? { id: meta.id, versao: meta.versao } : {}) })
      setMeta({ id: metodologia.id, versao: metodologia.updated_at, por: metodologia.atualizado_por_nome, em: metodologia.updated_at })
      setM(docDe(metodologia)); setSujo(false); setAviso(t('callsMetodologia.salva'))
      onSalva()
    } catch (e) {
      setErro(e.message)
    } finally {
      setSalvando(false)
    }
  }

  async function gerar(alvo) {
    const ids = alvo === 'todas'
      ? (semRubrica.length ? semRubrica : m.criterios.filter((c) => c.nome.trim())).map((c) => c.id)
      : [alvo]
    if (!ids.length) return
    setGerando(alvo); setErro(null)
    try {
      const { rubricas } = await chamar('rubricas', { metodologia: m, ids })
      editar((v) => ({ ...v, criterios: v.criterios.map((c) => (rubricas[c.id] ? { ...c, rubrica: rubricas[c.id] } : c)) }))
      setAbertas((s) => new Set([...s, ...Object.keys(rubricas)]))
      setAviso(t('callsMetodologia.rubricasGeradas', { count: Object.keys(rubricas).length }))
    } catch (e) {
      setErro(e.message)
    } finally {
      setGerando(null)
    }
  }

  async function apagar() {
    setSalvando(true)
    try { await chamar('apagar', { id: meta.id }); onApagada() } catch (e) { setErro(e.message); setSalvando(false); setConfirmando(false) }
  }

  function voltar() {
    if (sujo && podeEditar && !window.confirm(t('callsMetodologia.descartar'))) return
    onVoltar()
  }

  const criterios = (lista) => (lista.length ? (
    <div className={podeEditar ? 'space-y-3' : 'space-y-3 divide-y divide-rl-border/60 [&>*+*]:pt-3'}>
      {lista.map(({ c, i }) => (
        <Criterio
          key={c.id} c={c} editar={podeEditar} etapas={m.etapas}
          onMudar={(k, val) => setCriterio(i, k, val)}
          onTirar={() => editar((v) => ({ ...v, criterios: tirar(v.criterios, i) }))}
          aberta={abertas.has(c.id)} onAlternar={() => setAbertas((s) => alternarEm(s, c.id))}
          gerando={gerando} onGerar={() => gerar(c.id)}
        />
      ))}
    </div>
  ) : <p className="text-xs italic text-rl-muted">{t('callsMetodologia.semCriteriosEtapa')}</p>)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={voltar} className="text-sm font-semibold text-rl-muted hover:text-rl-text inline-flex items-center gap-1.5"><ArrowLeft className="w-4 h-4" /> {t('callsMetodologia.voltar')}</button>
        <span className="text-xs text-rl-muted">
          {inicial.padrao ? t('callsMetodologia.padraoSelo') : meta ? t('callsMetodologia.editadaPor', { nome: meta.por || '—', data: fmtDate(meta.em) }) : t('callsMetodologia.naoSalva')}
        </span>
      </div>

      {inicial.padrao && (
        <div className="glass-card !p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-rl-text flex items-start gap-2 min-w-0"><Lock className="w-4 h-4 mt-0.5 shrink-0 text-rl-muted" />{t(podeEditarNivel ? 'callsMetodologia.padraoAviso' : 'callsMetodologia.padraoAvisoLeitura')}</p>
          {podeEditarNivel && (
            <button type="button" onClick={() => onDuplicar(duplicar(m, t('callsMetodologia.copiaDe', { nome: m.nome.replace(/\s*\(padrão\)$/, '') })))} className="btn-primary text-sm inline-flex items-center gap-1.5">
              <Copy className="w-4 h-4" /> {t('callsMetodologia.duplicar')}
            </button>
          )}
        </div>
      )}

      {podeEditar ? (
        <Section title={t('callsMetodologia.sobre')}>
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="sm:col-span-2 block">
              <span className="label-field">{t('callsMetodologia.campos.nome')} *</span>
              <input value={m.nome} onChange={set('nome')} maxLength={120} className="input-field w-full" placeholder={t('callsMetodologia.campos.nomeEx')} />
            </label>
            <label className="block">
              <span className="label-field">{t('callsMetodologia.campos.tipo')} *</span>
              <select value={m.tipo} onChange={set('tipo')} className="input-field w-full">
                {TIPOS.map((tp) => <option key={tp} value={tp}>{t(`callsMetodologia.tipos.${tp}`)}</option>)}
              </select>
            </label>
            <label className="sm:col-span-2 block">
              <span className="label-field">{t('callsMetodologia.campos.descricao')}</span>
              <textarea value={m.descricao || ''} onChange={set('descricao')} maxLength={2000} rows={2} className="input-field w-full" placeholder={t('callsMetodologia.campos.descricaoEx')} />
            </label>
            <label className="block">
              <span className="label-field">{t('callsMetodologia.campos.duracao')}</span>
              <input type="number" min={1} max={600} value={m.duracao_ideal_min ?? ''} onChange={set('duracao_ideal_min')} className="input-field w-full" />
            </label>
          </div>
        </Section>
      ) : (
        <div className="glass-card p-5">
          <h2 className="text-lg font-semibold text-rl-text leading-snug">{m.nome}</h2>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-rl-muted">
            <span className="font-semibold uppercase tracking-wider">{t(`callsMetodologia.tipos.${m.tipo}`)}</span>
            {m.duracao_ideal_min ? <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" />{t('callsMetodologia.minutos', { n: m.duracao_ideal_min })}</span> : null}
            <span>{t('callsMetodologia.nEtapas', { count: m.etapas.length })}</span>
            <span>{t('callsMetodologia.nCriterios', { count: m.criterios.length })}</span>
          </p>
          {m.descricao && <p className="mt-3 text-sm text-rl-subtle">{m.descricao}</p>}
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <div>
          <h3 className="text-sm font-semibold text-rl-text">{t('callsMetodologia.etapas')}</h3>
          <p className="text-xs text-rl-muted mt-0.5">{t('callsMetodologia.etapasDica')}</p>
        </div>
        {podeEditar && (
          <button type="button" onClick={() => gerar('todas')} disabled={!!gerando || !m.criterios.some((c) => c.nome.trim())} className="btn-secondary text-sm inline-flex items-center gap-1.5">
            {gerando === 'todas' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {semRubrica.length ? t('callsMetodologia.gerarFaltam', { count: semRubrica.length }) : t('callsMetodologia.gerarTodas')}
          </button>
        )}
      </div>
      {gerando === 'todas' && <p className="px-1 text-xs text-rl-muted">{t('callsMetodologia.gerandoDica')}</p>}

      {!m.etapas.length && <p className="px-1 text-sm text-rl-muted">{t('callsMetodologia.semEtapas')}</p>}
      {m.etapas.map((e, i) => {
        const aberta = etapasAbertas.has(e.id)
        const daEtapa = comIndice.filter(({ c }) => c.etapa_id === e.id)
        const nItens = e.roteiro.length + e.perguntas.length + daEtapa.length
        const alternar = () => setEtapasAbertas((s) => alternarEm(s, e.id))
        return (
          <div key={e.id} className="glass-card !p-0 overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3.5">
              {podeEditar && (
                <span className="flex flex-col -my-1 shrink-0">
                  <button type="button" onClick={() => editar((v) => ({ ...v, etapas: mover(v.etapas, i, -1) }))} disabled={i === 0} className="text-rl-muted hover:text-rl-text disabled:opacity-30" aria-label={t('callsMetodologia.subir')}><ChevronUp className="w-4 h-4" /></button>
                  <button type="button" onClick={() => editar((v) => ({ ...v, etapas: mover(v.etapas, i, 1) }))} disabled={i === m.etapas.length - 1} className="text-rl-muted hover:text-rl-text disabled:opacity-30" aria-label={t('callsMetodologia.descer')}><ChevronDown className="w-4 h-4" /></button>
                </span>
              )}
              <span className="w-8 h-8 shrink-0 rounded-full bg-rl-purple/10 text-rl-purple text-xs font-bold inline-flex items-center justify-center tabular-nums">{i + 1}</span>
              {podeEditar ? (
                <input
                  value={e.nome} onChange={(ev) => setEtapa(i, 'nome', ev.target.value)} maxLength={120} className="input-field flex-1 min-w-0 font-semibold"
                  placeholder={t('callsMetodologia.campos.etapaNome')} aria-label={t('callsMetodologia.campos.etapaNome')}
                />
              ) : (
                <button type="button" onClick={alternar} className="flex-1 min-w-0 text-left">
                  <span className="block text-[15px] font-semibold text-rl-text leading-snug">{e.nome}</span>
                  {e.objetivo && <span className="block text-xs text-rl-muted mt-0.5">{e.objetivo}</span>}
                </button>
              )}
              {!podeEditar && e.duracao_min ? <span className="hidden sm:inline-flex items-center gap-1 text-xs text-rl-muted shrink-0"><Clock className="w-3 h-3" />{t('callsMetodologia.minutos', { n: e.duracao_min })}</span> : null}
              <span className="shrink-0 rounded-full bg-rl-surface px-2.5 py-0.5 text-xs font-medium text-rl-muted tabular-nums">{t('callsMetodologia.nItens', { count: nItens })}</span>
              <button type="button" onClick={alternar} aria-expanded={aberta} className={BTN_ICONE} aria-label={t(aberta ? 'callsMetodologia.fecharEtapa' : 'callsMetodologia.abrirEtapa')}>
                {aberta ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>
              {podeEditar && (
                // O critério da etapa removida fica em "Critérios gerais" (o servidor faz o mesmo).
                <button type="button" onClick={() => editar((v) => ({ ...v, etapas: tirar(v.etapas, i), criterios: v.criterios.map((c) => (c.etapa_id === e.id ? { ...c, etapa_id: null } : c)) }))} className={`${BTN_ICONE} hover:!text-red-500`} aria-label={t('callsMetodologia.tirarEtapa')}>
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
            {aberta && (
              <div className="border-t border-rl-border px-4 py-4 space-y-5">
                {podeEditar && (
                  <div className="grid sm:grid-cols-4 gap-3">
                    <label className="sm:col-span-3 block">
                      <span className="label-field">{t('callsMetodologia.campos.objetivo')}</span>
                      <textarea value={e.objetivo || ''} onChange={(ev) => setEtapa(i, 'objetivo', ev.target.value)} rows={2} maxLength={1000} className="input-field w-full text-sm" />
                    </label>
                    <label className="block">
                      <span className="label-field inline-flex items-center gap-1"><Clock className="w-3 h-3" />{t('callsMetodologia.campos.duracaoEtapa')}</span>
                      <input type="number" min={1} max={600} value={e.duracao_min ?? ''} onChange={(ev) => setEtapa(i, 'duracao_min', ev.target.value)} className="input-field w-full" placeholder={t('callsMetodologia.campos.duracaoEx')} />
                    </label>
                  </div>
                )}
                {(podeEditar || e.roteiro.length > 0) && (
                  <Bloco icone={FileText} cor="text-rl-purple" titulo={t('callsMetodologia.script')} onAdicionar={podeEditar ? () => setEtapa(i, 'roteiro', [...e.roteiro, '']) : null}>
                    <Itens itens={e.roteiro} editar={podeEditar} onMudar={(l) => setEtapa(i, 'roteiro', l)} vazio={t('callsMetodologia.semScript')} />
                  </Bloco>
                )}
                {(podeEditar || e.perguntas.length > 0) && (
                  <Bloco icone={HelpCircle} cor="text-emerald-500" titulo={t('callsMetodologia.perguntasChave')} onAdicionar={podeEditar ? () => setEtapa(i, 'perguntas', [...e.perguntas, '']) : null}>
                    <Itens itens={e.perguntas} editar={podeEditar} onMudar={(l) => setEtapa(i, 'perguntas', l)} vazio={t('callsMetodologia.semPerguntas')} />
                  </Bloco>
                )}
                {(podeEditar || daEtapa.length > 0) && (
                  <Bloco icone={Target} cor="text-amber-500" titulo={t('callsMetodologia.criterios')} onAdicionar={podeEditar ? () => addCriterio(e.id) : null}>
                    {criterios(daEtapa)}
                  </Bloco>
                )}
                {!podeEditar && !nItens && <p className="text-xs italic text-rl-muted">{t('callsMetodologia.etapaVazia')}</p>}
              </div>
            )}
          </div>
        )
      })}

      {(gerais.length > 0 || podeEditar) && (
        <div className="glass-card p-4 space-y-3">
          <Bloco icone={Target} cor="text-amber-500" titulo={t('callsMetodologia.criteriosGerais')} onAdicionar={podeEditar ? () => addCriterio(null) : null}>
            <p className="text-xs text-rl-muted -mt-1">{t('callsMetodologia.criteriosGeraisDica')}</p>
            {criterios(gerais)}
          </Bloco>
        </div>
      )}

      {podeEditar && (
        <button type="button" onClick={addEtapa} className="w-full rounded-2xl border border-dashed border-rl-border py-3 text-sm font-semibold text-rl-muted hover:text-rl-purple hover:border-rl-purple inline-flex items-center justify-center gap-1.5 transition">
          <Plus className="w-4 h-4" /> {t('callsMetodologia.addEtapa')}
        </button>
      )}

      {erro && <p className="flex items-center gap-2 text-sm text-red-500"><AlertCircle className="w-4 h-4 shrink-0" />{erro}</p>}
      {aviso && !erro && <p className="text-sm text-emerald-600 dark:text-emerald-400">{aviso}</p>}
      {podeEditar && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={salvar} disabled={salvando || !sujo || !m.nome.trim()} className="btn-primary inline-flex items-center gap-2">
            {salvando && <Loader2 className="w-4 h-4 animate-spin" />} {t('callsMetodologia.salvar')}
          </button>
          {meta && (confirmando ? (
            <span className="inline-flex items-center gap-2 text-sm">
              <span className="text-rl-muted">{t('callsMetodologia.confirmarApagar')}</span>
              <button type="button" onClick={apagar} disabled={salvando} className="font-semibold text-red-500 hover:underline">{t('callsMetodologia.simApagar')}</button>
              <button type="button" onClick={() => setConfirmando(false)} className="font-semibold text-rl-muted hover:text-rl-text">{t('callsMetodologia.cancelar')}</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmando(true)} className="text-sm font-semibold text-rl-muted hover:text-red-500 inline-flex items-center gap-1.5"><Trash2 className="w-4 h-4" /> {t('callsMetodologia.apagar')}</button>
          ))}
        </div>
      )}
    </div>
  )
}

// Critério antigo, só com "O que avalia", abre com esse texto em "Sinais esperados".
const docDe = (r) => ({
  nome: r.nome, tipo: r.tipo, descricao: r.descricao || '', duracao_ideal_min: r.duracao_ideal_min ?? '',
  etapas: r.etapas || [],
  criterios: (r.criterios || []).map((c) => (c.descricao && !c.sinais && !c.erros ? { ...c, sinais: c.descricao, descricao: '' } : c)),
})

// ─── Módulo ──────────────────────────────────────────────────────────────────
export default function MetodologiaEditor({ projectId, token, level, chamar: chamarExterno }) {
  const chamar = useMemo(() => chamarExterno || ((action, extra) => portalMetodologia(projectId, token, action, extra)), [chamarExterno, projectId, token])
  const [tela, setTela] = useState(null) // null = lista | { doc, meta }
  const [metodologias, setMetodologias] = useState([])
  const [padroes, setPadroes] = useState([])
  const [nivel, setNivel] = useState(level)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(null)
  const podeEditar = (nivel || level) === 'edit'

  const recarregar = useCallback(() => {
    setCarregando(true)
    return chamar('list')
      .then((r) => { setMetodologias(r.metodologias || []); setPadroes(r.padroes || []); setNivel(r.nivel || level); setErro(null) })
      .catch((e) => setErro(e.message))
      .finally(() => setCarregando(false))
  }, [chamar, level])

  useEffect(() => { recarregar() }, [recarregar])
  useEffect(() => { window.scrollTo({ top: 0 }) }, [tela])

  if (tela) {
    return (
      <Editor
        key={tela.meta?.id || tela.chave || 'nova'}
        chamar={chamar} inicial={tela} podeEditar={podeEditar}
        onVoltar={() => setTela(null)} onSalva={recarregar}
        onApagada={() => { setTela(null); recarregar() }}
        onDuplicar={(doc) => setTela({ doc, meta: null, chave: novoId() })}
      />
    )
  }
  return (
    <Lista
      metodologias={metodologias} padroes={padroes} carregando={carregando} erro={erro} podeEditar={podeEditar}
      onNova={() => setTela({ doc: nova(), meta: null })}
      onAbrirPadrao={(r) => setTela({ doc: docDe(r), meta: null, padrao: true, chave: r.id })}
      onAbrir={(r) => setTela({ doc: docDe(r), meta: { id: r.id, versao: r.updated_at, por: r.atualizado_por_nome, em: r.updated_at } })}
    />
  )
}
