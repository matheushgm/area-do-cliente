// Faixa de indicadores no topo da área de tarefas (Lista, Quadro, Calendário, Gantt), entre a
// barra da view e o conteúdo: tarefas finalizadas hoje, horas x workload de hoje e abertas por
// prioridade. Segue os filtros da view (escopo, busca, responsáveis, filtros avançados),
// sempre com as concluídas. Regras em src/lib/indicadoresTarefas.js.
//
// O que é lido aqui, além das tarefas da tela:
//   - a config do Atividades (horas por tipo, capacidade por pessoa), uma vez por sessão;
//   - as entradas do timer de hoje (tarefas_tempo) das pessoas do escopo;
//   - em "Todas", as concluídas hoje (a carga de "Todas" só traz abertas).
import { useEffect, useMemo, useState, useCallback } from 'react'
import { CircleCheck, Clock, Flag, AlertCircle, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { carregarConfigAtividades } from '../../lib/atividades'
import { hojeSP, somaDias } from '../../lib/colaboradores'
import { partesPorDia } from '../../lib/tempo'
import { rotuloPrioridade } from '../../lib/tarefas'
import { SEM_RESPONSAVEL } from '../../lib/viewsTarefas'
import { resumoConcluidasHoje, resumoPrioridade, workloadHoje, capacidadeHoje, barraHoras } from '../../lib/indicadoresTarefas'
import { useAoMudarTempo } from '../../hooks/useTimer'
import { FOCO } from './Campos'
import { useI18n } from '../../i18n'

// mesma chave das preferências da área (tarefas.*); sem importar do AreaTarefas, que importa este
const PREF = 'tarefas.indicadores'
const lerAberto = () => { try { const v = localStorage.getItem(PREF); return v == null ? true : JSON.parse(v) } catch { return true } }
const gravarAberto = (v) => { try { localStorage.setItem(PREF, JSON.stringify(v)) } catch { /* noop */ } }

let configPromessa = null
function useConfigAtividades() {
  const [config, setConfig] = useState({})
  useEffect(() => {
    let vivo = true
    configPromessa = configPromessa || carregarConfigAtividades().then((r) => r?.config || {}).catch(() => { configPromessa = null; return {} })
    configPromessa.then((c) => { if (vivo) setConfig(c) })
    return () => { vivo = false }
  }, [])
  return config
}

// instante (ISO) da meia-noite de um dia de São Paulo (o Brasil não tem mais horário de verão)
const meiaNoiteSP = (dia) => new Date(`${dia}T00:00:00-03:00`)

/** Segundos de timer de hoje, das pessoas (e só nas tarefas `idsTarefas`, quando vem). */
function useHorasRegistradas({ pessoas, dia, idsTarefas }) {
  const [seg, setSeg] = useState(null)
  const [tick, setTick] = useState(0)
  useAoMudarTempo(useCallback(() => setTick((x) => x + 1), []))
  const chave = pessoas.join(',')
  useEffect(() => {
    if (!supabase || !pessoas.length) { setSeg(0); return undefined }
    let vivo = true
    const a = meiaNoiteSP(dia)
    const b = meiaNoiteSP(somaDias(dia, 1))
    ;(async () => {
      const linhas = []
      for (let de = 0; ; de += 1000) {
        const { data, error } = await supabase.from('tarefas_tempo').select('tarefa_id, inicio, fim, segundos')
          .in('user_id', pessoas).lt('inicio', b.toISOString()).or(`fim.is.null,fim.gt.${a.toISOString()}`)
          .order('inicio').order('id').range(de, de + 999)
        if (error) { if (vivo) setSeg(0); return }
        linhas.push(...(data || []))
        if (!data || data.length < 1000) break
      }
      const agora = Date.now()
      let total = 0
      for (const e of linhas) {
        if (idsTarefas && !idsTarefas.has(e.tarefa_id)) continue
        for (const p of partesPorDia(e, a, b, agora)) total += p.seg
      }
      if (vivo) setSeg(total)
    })()
    return () => { vivo = false }
  }, [chave, dia, idsTarefas, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  return seg
}

/** "Todas" só carrega abertas: as concluídas hoje vêm à parte, já com os filtros. */
function useConcluidasHoje({ ativo, hoje, filtrar }) {
  const [linhas, setLinhas] = useState([])
  useEffect(() => {
    if (!ativo || !supabase) { setLinhas([]); return undefined }
    let vivo = true
    supabase.from('tarefas_itens').select('*').eq('status_tipo', 'closed').eq('arquivada', false)
      .gte('data_conclusao', meiaNoiteSP(hoje).toISOString()).lt('data_conclusao', meiaNoiteSP(somaDias(hoje, 1)).toISOString())
      .limit(1000)
      .then(({ data }) => { if (vivo) setLinhas(data || []) })
    return () => { vivo = false }
  }, [ativo, hoje])
  return useMemo(() => (linhas.length ? filtrar(linhas) : []), [linhas, filtrar])
}

const fmtH = (h, locale) => `${Number(h || 0).toLocaleString(locale, { maximumFractionDigits: h < 10 ? 1 : 0 })}h`

function Ponto({ cor, vazio }) {
  return <span className={`inline-block w-2 h-2 rounded-[2px] shrink-0 ${vazio ? 'bg-ln-ink/[0.06] border border-ln-ink/20' : ''}`} style={vazio ? undefined : { background: cor }} />
}

function Cartao({ icone: Icone, titulo, children, dica }) {
  return (
    <section className="ln-card px-3.5 py-3 min-w-0" title={dica}>
      <p className="flex items-center gap-1.5 text-[12px] text-ln-t3"><Icone className="w-3.5 h-3.5" />{titulo}</p>
      {children}
    </section>
  )
}

function Numero({ valor, rotulo, extra, cor = 'text-ln-t1' }) {
  return (
    <div className="flex items-baseline gap-1.5 mt-1.5 mb-2 min-w-0">
      <span className={`text-[22px] leading-none font-semibold tabular vt-display ${cor}`}>{valor}</span>
      <span className="text-[12px] text-ln-t3 truncate">{rotulo}</span>
      {extra}
    </div>
  )
}

export default function IndicadoresTarefas({ itens, sel, userId, membros, respFiltro, idsEscopo, filtrarLinhas }) {
  const { t, locale } = useI18n()
  const [aberto, setAberto] = useState(lerAberto)
  useEffect(() => gravarAberto(aberto), [aberto])
  const config = useConfigAtividades()

  const hoje = hojeSP()

  // pessoas cuja capacidade entra na conta: filtro de responsáveis > "Minhas" > em "Todas", quem
  // tem tarefa aberta na tela. Na pasta/lista sem filtro, sem capacidade (a pessoa
  // atende outros clientes, a capacidade dela não é deste cliente).
  const pessoas = useMemo(() => {
    const filtro = (respFiltro || []).filter((id) => id !== SEM_RESPONSAVEL)
    if (filtro.length) return filtro
    if (sel.tipo === 'minhas') return userId ? [userId] : []
    if (sel.tipo !== 'todas') return []
    const ids = new Set()
    for (const it of itens) {
      if (it.status_tipo === 'closed') continue
      for (const r of it.responsaveis || []) ids.add(r)
    }
    return [...ids].sort()
  }, [respFiltro, sel.tipo, userId, itens])
  const membrosDasPessoas = useMemo(() => {
    const mapa = new Map((membros || []).map((m) => [m.id, m]))
    return pessoas.map((id) => mapa.get(id)).filter((m) => m && String(m.name || '').trim().toLowerCase() !== 'cliente')
  }, [pessoas, membros])

  const extrasHoje = useConcluidasHoje({ ativo: aberto && sel.tipo === 'todas', hoje, filtrar: filtrarLinhas })
  const comExtras = useMemo(() => {
    if (!extrasHoje.length) return itens
    const ids = new Set(itens.map((i) => i.id))
    return [...itens, ...extrasHoje.filter((i) => !ids.has(i.id))]
  }, [itens, extrasHoje])

  const hojeR = useMemo(() => resumoConcluidasHoje(comExtras, hoje), [comExtras, hoje])
  const prio = useMemo(() => resumoPrioridade(itens), [itens])
  const carga = useMemo(() => workloadHoje(itens, hoje, config), [itens, hoje, config])
  const capacidade = useMemo(() => capacidadeHoje(membrosDasPessoas, config, hoje), [membrosDasPessoas, config, hoje])

  // timer: na pasta/lista, só as horas lançadas nas tarefas dela; senão tudo das pessoas
  const pessoasTimer = useMemo(() => (pessoas.length ? pessoas : [...new Set(itens.flatMap((i) => i.responsaveis || []))].sort()), [pessoas, itens])
  const segFeitos = useHorasRegistradas({ pessoas: aberto ? pessoasTimer : [], dia: hoje, idsTarefas: sel.tipo === 'minhas' || sel.tipo === 'todas' ? null : idsEscopo })
  const feitas = Math.round(((segFeitos || 0) / 3600) * 10) / 10
  const barra = barraHoras({ feitas, aFazer: carga.horas, capacidade })

  if (!aberto) {
    return (
      <div className="shrink-0 flex justify-end px-4 py-1 border-b border-ln-ink/5 bg-ln-bg">
        <button type="button" onClick={() => setAberto(true)} className={`inline-flex items-center gap-1 text-[11.5px] text-ln-t4 hover:text-ln-t2 rounded ${FOCO}`}>
          <ChevronDown className="w-3 h-3" />{t('tarefasIndicadores.mostrar')}
        </button>
      </div>
    )
  }

  return (
    <div className="relative shrink-0 px-4 pt-3 pb-3 border-b border-ln-ink/5 bg-ln-bg">
      <button
        type="button" onClick={() => setAberto(false)} aria-label={t('tarefasIndicadores.ocultar')} title={t('tarefasIndicadores.ocultar')}
        className={`absolute right-2 top-1.5 ln-iconbtn !w-6 !h-6 ${FOCO}`}
      >
        <ChevronUp className="w-3.5 h-3.5" />
      </button>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pr-5">
        {/* Tarefas finalizadas hoje (de qualquer vencimento) x o que falta do dia */}
        <Cartao icone={CircleCheck} titulo={t('tarefasIndicadores.hoje.titulo')} dica={t('tarefasIndicadores.hoje.dica')}>
          <Numero
            valor={hojeR.concluidas}
            rotulo={t('tarefasIndicadores.hoje.finalizadas', { count: hojeR.concluidas })}
            extra={hojeR.total > 0 ? <span className="ml-auto text-[12px] font-semibold tabular text-ln-green">{hojeR.pct}%</span> : null}
          />
          <div className="h-2 rounded-full bg-ln-ink/[0.06] overflow-hidden">
            <div className="h-full rounded-full bg-ln-green transition-[width]" style={{ width: `${hojeR.pct}%` }} />
          </div>
          <div className="flex justify-between gap-2 text-[11.5px] text-ln-t3 mt-1.5">
            <span className="inline-flex items-center gap-1 min-w-0"><Ponto cor="rgb(var(--ln-green))" /><span className="truncate">{t('tarefasIndicadores.hoje.outrasDatas', { count: hojeR.deOutrasDatas })}</span></span>
            <span className="inline-flex items-center gap-1 min-w-0"><Ponto vazio /><span className="truncate">{t('tarefasIndicadores.hoje.pendentes', { count: hojeR.pendentes })}</span></span>
          </div>
          {hojeR.atrasadas > 0 && (
            <p className="flex items-center gap-1 text-[11.5px] text-ln-red mt-2 pt-1.5 border-t border-ln-ink/[0.06]">
              <AlertCircle className="w-3 h-3" />{t('tarefasIndicadores.hoje.atrasadas', { count: hojeR.atrasadas })}
            </p>
          )}
        </Cartao>

        {/* Horas x workload */}
        <Cartao icone={Clock} titulo={t('tarefasIndicadores.horas.titulo')} dica={t('tarefasIndicadores.horas.dica')}>
          <Numero
            valor={fmtH(feitas + carga.horas, locale)}
            rotulo={capacidade > 0 ? t('tarefasIndicadores.horas.deCapacidade', { h: fmtH(capacidade, locale) }) : membrosDasPessoas.length ? t('tarefasIndicadores.horas.diaNaoUtil') : t('tarefasIndicadores.horas.semCapacidade')}
            extra={barra.ocupacaoPct != null ? <span className={`ml-auto text-[12px] font-semibold tabular ${barra.ocupacaoPct > 100 ? 'text-ln-red' : barra.ocupacaoPct >= 85 ? 'text-ln-yellow' : 'text-ln-t2'}`}>{barra.ocupacaoPct}%</span> : null}
          />
          <div className="relative h-2 rounded-full bg-ln-ink/[0.06] overflow-hidden">
            <div className="absolute inset-y-0 left-0 rounded-full bg-ln-accent/30" style={{ width: `${Math.min(100, barra.feitasPct + barra.aFazerPct)}%` }} />
            <div className="absolute inset-y-0 left-0 rounded-full bg-ln-accent" style={{ width: `${Math.min(100, barra.feitasPct)}%` }} />
          </div>
          <div className="flex justify-between gap-2 text-[11.5px] text-ln-t3 mt-1.5">
            <span className="inline-flex items-center gap-1 min-w-0"><Ponto cor="rgb(var(--ln-accent))" /><span className="truncate">{t('tarefasIndicadores.horas.feitas', { h: segFeitos == null ? '…' : fmtH(feitas, locale) })}</span></span>
            <span className="inline-flex items-center gap-1 min-w-0"><Ponto cor="rgb(var(--ln-accent) / 0.3)" /><span className="truncate">{t('tarefasIndicadores.horas.aFazer', { h: fmtH(carga.horas, locale) })}</span></span>
            {barra.livres != null && (barra.excedente > 0
              ? <span className="text-ln-red truncate">{t('tarefasIndicadores.horas.acima', { h: fmtH(barra.excedente, locale) })}</span>
              : <span className="truncate">{t('tarefasIndicadores.horas.livres', { h: fmtH(barra.livres, locale) })}</span>)}
          </div>
          {(carga.semEstimativa > 0 || carga.atrasadas > 0) && (
            <div className="mt-2 pt-1.5 border-t border-ln-ink/[0.06] space-y-0.5 text-[11.5px]">
              {carga.semEstimativa > 0 && (
                <p className="flex items-center gap-1 text-ln-yellow" title={t('tarefasIndicadores.horas.semEstimativaDica')}>
                  <AlertTriangle className="w-3 h-3 shrink-0" /><span className="truncate">{t('tarefasIndicadores.horas.semEstimativa', { count: carga.semEstimativa })}</span>
                </p>
              )}
              {carga.atrasadas > 0 && (
                <p className="flex items-center gap-1 text-ln-t3" title={t('tarefasIndicadores.horas.atrasadasDica')}>
                  <AlertCircle className="w-3 h-3 shrink-0" /><span className="truncate">{t('tarefasIndicadores.horas.atrasadas', { count: carga.atrasadas, h: fmtH(carga.horasAtrasadas, locale) })}</span>
                </p>
              )}
            </div>
          )}
        </Cartao>

        {/* Abertas por prioridade */}
        <Cartao icone={Flag} titulo={t('tarefasIndicadores.prioridade.titulo')} dica={t('tarefasIndicadores.prioridade.dica')}>
          <Numero valor={prio.urgentesOuAltas} rotulo={t('tarefasIndicadores.prioridade.urgentesOuAltas', { n: prio.total })} />
          <div className="flex h-2 rounded-full overflow-hidden gap-[2px] bg-ln-ink/[0.06]">
            {prio.total > 0 && prio.faixas.map((f) => f.n > 0 && <div key={f.key} style={{ width: `${(f.n / prio.total) * 100}%`, background: f.cor }} />)}
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11.5px] text-ln-t3 mt-1.5">
            {prio.faixas.map((f) => (
              <span key={f.key} className="inline-flex items-center gap-1"><Ponto cor={f.cor} />{rotuloPrioridade(f.key)} <b className="font-semibold text-ln-t1 tabular">{f.n}</b></span>
            ))}
            <span className="inline-flex items-center gap-1 col-span-2"><Ponto vazio />{t('tarefasIndicadores.prioridade.sem')} <b className="font-semibold text-ln-t1 tabular">{prio.sem}</b></span>
          </div>
        </Cartao>
      </div>
    </div>
  )
}
