// Telas do Modo Apresentação que o portal do cliente também mostra: "O que mudou nas campanhas"
// e "Tarefas e entregas". Sem AppContext nem supabase: quem monta passa os dados (o backoffice
// lê com o login do time, o portal com a sessão da chave de acesso).
import { useMemo, useState, useEffect } from 'react'
import {
  Wrench, Wallet, PauseCircle, ImagePlus, Users, Layers,
  Loader2, CheckCircle2, AlertTriangle, CalendarDays, UserRound, Hand,
} from 'lucide-react'
import { CATEGORIAS, mudancasDoGerenciador, mudancasRegistradas, totalMudancas } from '../../lib/otimizacoesLeigo'
import { bucketVencimento, paraData, inicioDoDia } from '../../lib/tarefas'
import { hojeISO } from '../../lib/atividadesCarga'
import { addDays, fmtBR } from '../../lib/dashboardData'
import { useI18n, localeAtual } from '../../i18n'

const ICONES = { Wallet, PauseCircle, ImagePlus, Users, Layers, Wrench }
// Rótulos = chaves do i18n, traduzidas no render.
const PERIODOS = [
  { id: '7', label: 'apresentacao.periodos.d7', dias: 7 },
  { id: '14', label: 'apresentacao.periodos.d14', dias: 14 },
  { id: '30', label: 'apresentacao.periodos.d30', dias: 30 },
  { id: 'custom', label: 'apresentacao.periodos.outro' },
]
const INPUT = 'px-2.5 py-1.5 rounded-lg bg-rl-surface border border-rl-border text-xs text-rl-text focus:outline-none focus:border-rl-purple/50'

const fmtDia = (v) => {
  const d = paraData(v)
  return d ? d.toLocaleDateString(localeAtual(), { day: '2-digit', month: '2-digit' }) : ''
}
const diasDeAtraso = (v) => {
  const d = paraData(v)
  return d ? Math.round((inicioDoDia().getTime() - inicioDoDia(d).getTime()) / 86400000) : 0
}

// `semOutro`: sem "Outro período" (o portal só recebe os últimos dias, então só os atalhos valem)
function SeletorPeriodo({ periodo, setPeriodo, de, ate, setDe, setAte, semOutro = false }) {
  const { t } = useI18n()
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {PERIODOS.filter((p) => !semOutro || p.dias).map((p) => (
        <button key={p.id} onClick={() => setPeriodo(p.id)}
          className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${periodo === p.id ? 'bg-rl-text text-white border-rl-text' : 'bg-rl-card border-rl-border text-rl-subtle hover:text-rl-text'}`}>
          {t(p.label)}
        </button>
      ))}
      {periodo === 'custom' && (
        <span className="flex items-center gap-1.5 ml-1">
          <input type="date" value={de} max={ate} onChange={(e) => setDe(e.target.value)} className={INPUT} />
          <span className="text-xs text-rl-muted">{t('apresentacao.ate')}</span>
          <input type="date" value={ate} min={de} max={hojeISO()} onChange={(e) => setAte(e.target.value)} className={INPUT} />
        </span>
      )}
    </div>
  )
}

// Período de uma tela (cada uma tem o seu estado)
export function usePeriodo(inicial = '7') {
  const [periodo, setPeriodo] = useState(inicial)
  const [de, setDe] = useState(addDays(hojeISO(), -6))
  const [ate, setAte] = useState(hojeISO())
  const faixa = useMemo(() => {
    const p = PERIODOS.find((x) => x.id === periodo)
    if (p?.dias) return { de: addDays(hojeISO(), -(p.dias - 1)), ate: hojeISO() }
    return { de: de || addDays(hojeISO(), -6), ate: ate || hojeISO() }
  }, [periodo, de, ate])
  return { periodo, setPeriodo, de, setDe, ate, setAte, faixa }
}

// ── Otimizações: o que mudou nas campanhas ──────────────────────────────────
// raw = { meta, google } (linhas do dashboard); contas = [{ canal, conta }];
// registradas = projeto_otimizacoes; buscarLog(qs) lê /api/meta-activities (identidade estável).
export function TelaOtimizacoes({ raw, carregando = false, contas = [], registradas, buscarLog, semOutro = false }) {
  // Os rótulos das categorias (otimizacoesLeigo) leem o idioma na hora: `lang` faz redesenhar.
  const { lang, t } = useI18n()
  const per = usePeriodo('7')
  const { faixa } = per
  const temDados = (raw?.meta?.length || 0) + (raw?.google?.length || 0) > 0

  // Log de atividades do Meta: fonte fiel do que mudou (pausas, criações, orçamento).
  // Contas lidas com sucesso dispensam a inferência por gasto; as demais (e o Google)
  // seguem pela inferência de mudancasDoGerenciador.
  const contasMeta = useMemo(() => contas.filter((c) => c.canal === 'meta').map((c) => c.conta), [contas])
  const chaveContas = contasMeta.join('|')
  const [log, setLog] = useState({ itens: [], accounts: [], loading: false })
  useEffect(() => {
    if (!chaveContas) { setLog({ itens: [], accounts: [], loading: false }); return undefined }
    let cancel = false
    setLog((l) => ({ ...l, loading: true }))
    const qs = new URLSearchParams({ accounts: chaveContas, since: faixa.de, until: addDays(faixa.ate, 1) })
    buscarLog(qs)
      .then((b) => { if (!cancel) setLog({ itens: b.itens || [], accounts: b.accounts || [], loading: false }) })
      .catch(() => { if (!cancel) setLog({ itens: [], accounts: [], loading: false }) })
    return () => { cancel = true }
  }, [chaveContas, faixa.de, faixa.ate, buscarLog])

  const itens = useMemo(() => {
    const inferidos = mudancasDoGerenciador(raw || { meta: [], google: [] }, faixa.de, faixa.ate)
      .filter((i) => !(i.canal === 'meta' && log.accounts.length > 0))
    return [
      ...inferidos,
      ...log.itens.filter((i) => i.data >= faixa.de && i.data <= faixa.ate),
      ...mudancasRegistradas(registradas, faixa.de, faixa.ate),
    ]
  }, [raw, registradas, faixa, log, lang]) // eslint-disable-line react-hooks/exhaustive-deps

  const porCat = useMemo(() => {
    const m = new Map(CATEGORIAS.map((c) => [c.id, []]))
    for (const i of itens) m.get(i.cat)?.push(i)
    return m
  }, [itens])
  const comItens = CATEGORIAS.filter((c) => porCat.get(c.id).length > 0)

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-2xl font-bold text-rl-text">{t('apresentacao.otmTitulo')}</h2>
          <p className="text-sm text-rl-subtle mt-1">{t('apresentacao.otmSub', { de: fmtBR(faixa.de), ate: fmtBR(faixa.ate) })}</p>
        </div>
        <SeletorPeriodo {...per} semOutro={semOutro} />
      </div>

      {(carregando && !temDados) || (log.loading && log.itens.length === 0) ? (
        <div className="flex items-center gap-2 text-sm text-rl-muted py-10 justify-center"><Loader2 className="w-4 h-4 animate-spin" /> {t('apresentacao.lendoGerenciador')}</div>
      ) : (
        <>
          {/* Resumo por categoria */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {CATEGORIAS.filter((c) => c.id !== 'outras').map((c) => {
              const Icon = ICONES[c.icone]
              const n = totalMudancas(porCat.get(c.id))
              return (
                <div key={c.id} className={`glass-card p-4 text-center ${n === 0 ? 'opacity-60' : ''}`}>
                  <span className="w-9 h-9 rounded-full fx-soft flex items-center justify-center mx-auto mb-2"><Icon className="w-4 h-4" /></span>
                  <p className="text-2xl font-bold text-rl-text tabular-nums leading-none">{n}</p>
                  <p className="text-2xs text-rl-muted mt-1.5">{c.label}</p>
                </div>
              )
            })}
          </div>

          {comItens.length === 0 ? (
            <div className="glass-card p-8 text-center">
              <CheckCircle2 className="w-8 h-8 text-rl-green mx-auto mb-2" />
              <p className="text-base font-semibold text-rl-text">{t('apresentacao.otmVazioTitulo')}</p>
              <p className="text-sm text-rl-subtle mt-1">{t('apresentacao.otmVazioTexto')}</p>
            </div>
          ) : comItens.map((c) => {
            const Icon = ICONES[c.icone]
            const lista = porCat.get(c.id)
            return (
              <div key={c.id} className="glass-card p-5">
                <div className="flex items-start gap-3 mb-3">
                  <span className="w-10 h-10 rounded-full fx-soft flex items-center justify-center shrink-0"><Icon className="w-5 h-5" /></span>
                  <div className="min-w-0">
                    <p className="text-base font-bold text-rl-text">{c.label} <span className="text-rl-muted font-medium">({totalMudancas(lista)})</span></p>
                    <p className="text-sm text-rl-subtle">{c.porque}</p>
                  </div>
                </div>
                <ul className="space-y-2.5">
                  {lista.map((i, k) => (
                    <li key={k} className="flex items-start gap-2.5 text-sm text-rl-text">
                      <span className="w-1.5 h-1.5 rounded-full bg-rl-purple mt-2 shrink-0" />
                      <span className="min-w-0">
                        {i.texto}
                        <span className="text-2xs text-rl-muted"> · {i.canal === 'meta' ? 'Meta Ads' : i.canal === 'google' ? 'Google Ads' : i.canal === 'ambos' ? 'Meta + Google' : t('apresentacao.conta')}{i.data ? ` · ${fmtBR(i.data)}` : ''}</span>
                        {i.motivo && <span className="block text-xs text-rl-subtle mt-0.5">{t('apresentacao.porQue', { motivo: i.motivo })}</span>}
                        {i.resultado && <span className="block text-xs text-rl-subtle">{t('apresentacao.resultado', { resultado: i.resultado })}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}

// ── Tarefas e entregas ──────────────────────────────────────────────────────
const GRUPOS_ABERTAS = [
  { id: 'atrasado', label: 'apresentacao.grupos.atrasado', buckets: ['atrasado'], tom: 'neg' },
  { id: 'hoje', label: 'apresentacao.grupos.hoje', buckets: ['hoje'], tom: 'pos' },
  { id: 'semana', label: 'apresentacao.grupos.semana', buckets: ['amanha', 'semana'], tom: 'neutro' },
  { id: 'proxima', label: 'apresentacao.grupos.proxima', buckets: ['proxima'], tom: 'neutro' },
  { id: 'depois', label: 'apresentacao.grupos.depois', buckets: ['futuro', 'semdata'], tom: 'neutro' },
]

function LinhaTarefa({ t, resp, concluida = false }) {
  const { t: tr } = useI18n()
  const atraso = !concluida && bucketVencimento(t) === 'atrasado' ? diasDeAtraso(t.data_vencimento) : 0
  return (
    <li className="flex items-start gap-2.5 py-2 border-b border-rl-border/40 last:border-0">
      {concluida
        ? <CheckCircle2 className="w-4 h-4 text-rl-green mt-0.5 shrink-0" />
        : <span className="w-4 h-4 rounded-full border-2 border-rl-border mt-0.5 shrink-0" />}
      <div className="flex-1 min-w-0">
        <p className="text-sm text-rl-text">{t.titulo}</p>
        <p className="text-2xs text-rl-muted flex items-center gap-x-3 gap-y-0.5 flex-wrap mt-0.5">
          {resp && <span className="flex items-center gap-1"><UserRound className="w-3 h-3" /> {resp}</span>}
          {concluida && t.data_conclusao && <span>{tr('apresentacao.entregueEm', { data: fmtDia(t.data_conclusao) })}</span>}
          {!concluida && t.data_vencimento && (
            <span className={`flex items-center gap-1 ${atraso ? 'text-[var(--fx-neg-fg)] font-semibold' : ''}`}>
              <CalendarDays className="w-3 h-3" /> {fmtDia(t.data_vencimento)}{atraso ? ` · ${tr('apresentacao.diasAtraso', { count: atraso })}` : ''}
            </span>
          )}
        </p>
      </div>
    </li>
  )
}

// abertas / concluidas = tarefas de topo do cliente; `per` = usePeriodo de quem monta (o backoffice
// lê as concluídas a partir dele); ehDoCliente(t) e respDe(t) dizem de quem é a tarefa;
// `acoes` = botões do cabeçalho (só o time cria tarefa daqui).
export function TelaTarefas({ abertas = [], concluidas = [], loading = false, erro = null, per, ehDoCliente, respDe, acoes = null, semOutro = false }) {
  const { t: tr } = useI18n()
  const { faixa } = per

  const finalizadas = useMemo(() => concluidas.filter((x) => {
    const d = (x.data_conclusao || '').slice(0, 10)
    return d && d >= faixa.de && d <= faixa.ate
  }), [concluidas, faixa])

  const doCliente = useMemo(() => abertas.filter(ehDoCliente), [abertas, ehDoCliente])
  const doTime = useMemo(() => abertas.filter((x) => !ehDoCliente(x)), [abertas, ehDoCliente])
  const grupos = useMemo(() => GRUPOS_ABERTAS.map((g) => ({
    ...g, itens: doTime.filter((x) => g.buckets.includes(bucketVencimento(x))),
  })).filter((g) => g.itens.length > 0), [doTime])
  const clienteAtrasadas = doCliente.filter((x) => bucketVencimento(x) === 'atrasado').length

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-2xl font-bold text-rl-text">{tr('apresentacao.tarefasTitulo')}</h2>
          <p className="text-sm text-rl-subtle mt-1">{tr('apresentacao.tarefasSub')}</p>
        </div>
        {acoes && <div className="flex items-center gap-2 flex-wrap">{acoes}</div>}
      </div>

      {erro && <p className="text-sm text-rl-red">{erro}</p>}
      {loading && abertas.length === 0 && finalizadas.length === 0 ? (
        <div className="flex items-center gap-2 text-sm text-rl-muted py-10 justify-center"><Loader2 className="w-4 h-4 animate-spin" /> {tr('apresentacao.carregandoTarefas')}</div>
      ) : (
        <>
          {/* Demandas que dependem do cliente */}
          <div className="glass-card p-5 border-2 border-rl-gold/40">
            <div className="flex items-start gap-3 mb-2">
              <span className="w-10 h-10 rounded-full bg-rl-gold/15 text-rl-gold flex items-center justify-center shrink-0"><Hand className="w-5 h-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-base font-bold text-rl-text">{tr('apresentacao.dependemVoce')} <span className="text-rl-muted font-medium">({doCliente.length})</span></p>
                <p className="text-sm text-rl-subtle">{tr('apresentacao.dependemVoceTexto')}</p>
              </div>
              {clienteAtrasadas > 0 && (
                <span className="flex items-center gap-1 text-2xs font-bold px-2.5 py-1 rounded-full bg-[var(--fx-neg-bg)] text-[var(--fx-neg-fg)] shrink-0">
                  <AlertTriangle className="w-3 h-3" /> {tr('apresentacao.nAtraso', { count: clienteAtrasadas })}
                </span>
              )}
            </div>
            {doCliente.length === 0 ? (
              <p className="text-sm text-rl-subtle py-2">{tr('apresentacao.nadaPendente')}</p>
            ) : (
              <ul>{doCliente.map((x) => <LinhaTarefa key={x.id} t={x} resp={tr('apresentacao.voce')} />)}</ul>
            )}
          </div>

          {/* Finalizadas */}
          <div className="glass-card p-5">
            <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
              <p className="text-base font-bold text-rl-text flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-rl-green" /> {tr('apresentacao.finalizado')} <span className="text-rl-muted font-medium">({finalizadas.length})</span>
              </p>
              <SeletorPeriodo {...per} semOutro={semOutro} />
            </div>
            <p className="text-2xs text-rl-muted mb-2">{tr('apresentacao.entregasDe', { de: fmtBR(faixa.de), ate: fmtBR(faixa.ate) })}</p>
            {finalizadas.length === 0
              ? <p className="text-sm text-rl-subtle py-2">{tr('apresentacao.semEntregas')}</p>
              : <ul>{finalizadas.map((x) => <LinhaTarefa key={x.id} t={x} resp={respDe(x)} concluida />)}</ul>}
          </div>

          {/* Próximas, por prazo */}
          {grupos.map((g) => (
            <div key={g.id} className="glass-card p-5">
              <p className={`text-base font-bold mb-2 flex items-center gap-2 ${g.tom === 'neg' ? 'text-[var(--fx-neg-fg)]' : 'text-rl-text'}`}>
                {g.tom === 'neg' && <AlertTriangle className="w-4 h-4" />}{tr(g.label)} <span className="text-rl-muted font-medium">({g.itens.length})</span>
              </p>
              <ul>{g.itens.map((x) => <LinhaTarefa key={x.id} t={x} resp={respDe(x)} />)}</ul>
            </div>
          ))}
          {grupos.length === 0 && <div className="glass-card p-5 text-sm text-rl-subtle">{tr('apresentacao.semTarefasTime')}</div>}
        </>
      )}
    </div>
  )
}
