import { useMemo, useState } from 'react'
import { AlarmClock, ArrowLeft, ArrowUpRight, CalendarCheck, CalendarClock, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleDashed, Flag } from 'lucide-react'
import { useI18n } from '../../i18n'
import { fmtCurta, fmtDiaCurto, fmtHoras, textoSaude } from '../../lib/atividadesCarga'
import {
  PERIODOS, SEMANAS, agruparPorCliente, clientesDaPessoa, diaUtilAnterior, diffDias, entreguesRecentes, produtividade,
} from '../../lib/colaboradores'
import {
  CARTAO, DIVISOR, FRACO, LINHA, Avatar, BarraOcupacao, CargaDias, PillSaude, Pulso, Segmento, Semanas, Variacao, pct,
} from './pecas'

// Perfil do colaborador: a tela da daily. Em atraso, Hoje e Próximos lado a lado, cada coluna
// agrupada por cliente; filtro por cliente; o que a pessoa entregou desde o último dia útil.

const TOM = {
  vermelho: { rotulo: 'text-rose-600 dark:text-rose-300', chip: 'bg-rose-50 border-rose-100 text-rose-600 dark:bg-rose-500/10 dark:border-rose-400/20 dark:text-rose-300', borda: 'border-t-rose-500' },
  azul: { rotulo: 'text-[#2A25F0] dark:text-indigo-300', chip: 'bg-indigo-50 border-indigo-100 text-[#2A25F0] dark:bg-indigo-500/10 dark:border-indigo-400/20 dark:text-indigo-300', borda: 'border-t-[#2A25F0]' },
  ceu: { rotulo: 'text-sky-600 dark:text-sky-300', chip: 'bg-sky-50 border-sky-100 text-sky-600 dark:bg-sky-500/10 dark:border-sky-400/20 dark:text-sky-300', borda: 'border-t-sky-500' },
  verde: { rotulo: 'text-emerald-600 dark:text-emerald-300', chip: 'bg-emerald-50 border-emerald-100 text-emerald-600 dark:bg-emerald-500/10 dark:border-emerald-400/20 dark:text-emerald-300', borda: 'border-t-emerald-500' },
  neutro: { rotulo: FRACO, chip: 'bg-neutral-50 border-neutral-200 text-neutral-500 dark:bg-white/[.06] dark:border-white/10 dark:text-neutral-300', borda: 'border-t-neutral-300 dark:border-t-white/20' },
}

function quando(tarefa, hoje, t) {
  if (tarefa.fechada) return fmtDiaCurto(tarefa.concl)
  if (!tarefa.venc) return t('colaboradores.tarefa.semData')
  if (tarefa.venc === hoje) return t('colaboradores.tarefa.hoje')
  if (tarefa.venc < hoje) return t('colaboradores.tarefa.atraso', { count: diffDias(tarefa.venc, hoje), data: fmtCurta(tarefa.venc) })
  return fmtDiaCurto(tarefa.venc)
}

function LinhaTarefa({ tarefa, hoje, t, mostrarCliente = false }) {
  const atrasada = !tarefa.fechada && tarefa.venc && tarefa.venc < hoje
  const urgente = tarefa.prioridade === 'urgent' || tarefa.prioridade === 'high'
  return (
    <li>
      <a
        href={`/tarefas?tarefa=${tarefa.id}`} target="_blank" rel="noopener noreferrer" title={t('colaboradores.tarefa.abrir')}
        className={`group flex items-start gap-2.5 rounded-2xl border px-3 py-2.5 transition ${LINHA}`}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium leading-snug line-clamp-2">
            {urgente && <Flag className={`inline w-3 h-3 mr-1 -mt-0.5 ${tarefa.prioridade === 'urgent' ? 'text-rose-500' : 'text-amber-500'}`} aria-label={t(`colaboradores.tarefa.${tarefa.prioridade === 'urgent' ? 'urgente' : 'alta'}`)} />}
            {tarefa.titulo || t('colaboradores.tarefa.semTitulo')}
          </span>
          <span className={`mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] ${FRACO}`}>
            <span className={atrasada ? 'font-medium text-rose-600 dark:text-rose-300' : ''}>{quando(tarefa, hoje, t)}</span>
            {mostrarCliente && <span className="truncate max-w-[140px]">{tarefa.cliente.nome}</span>}
            {tarefa.status && !tarefa.fechada && <span className="uppercase tracking-[0.04em] text-[10px]">{tarefa.status}</span>}
            <span className="tabular-nums" title={tarefa.estimada ? t('colaboradores.tarefa.horasEstimadas') : t('colaboradores.tarefa.horasPeloTipo')}>{fmtHoras(tarefa.horas)}{tarefa.estimada ? '' : '*'}</span>
          </span>
        </span>
        <ArrowUpRight className="mt-0.5 w-3.5 h-3.5 shrink-0 opacity-0 transition group-hover:opacity-60" />
      </a>
    </li>
  )
}

function Coluna({ tom, Icone, rotulo, tarefas, vazio, hoje, t, controle }) {
  const c = TOM[tom]
  const grupos = useMemo(() => agruparPorCliente(tarefas), [tarefas])
  const horas = Math.round(tarefas.reduce((s, x) => s + (x.horas || 0), 0) * 10) / 10
  return (
    <section className={`${CARTAO} border-t-4 ${c.borda} p-4 sm:p-5 min-w-0 flex flex-col`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className={`grid place-items-center w-9 h-9 rounded-full border ${c.chip}`}><Icone className="w-4 h-4" /></span>
          <div>
            <p className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${c.rotulo}`}>{rotulo}</p>
            <p className="text-sm">
              <span className="text-xl font-semibold tabular-nums">{tarefas.length}</span>{' '}
              <span className={`text-xs ${FRACO}`}>{t('colaboradores.tarefas', { count: tarefas.length })}{tarefas.length > 0 && <> · {fmtHoras(horas)}</>}</span>
            </p>
          </div>
        </div>
        {controle}
      </div>
      {grupos.length === 0 ? (
        <p className={`mt-4 rounded-2xl border border-dashed px-4 py-6 text-center text-xs ${DIVISOR} ${FRACO}`}>{vazio}</p>
      ) : (
        <div className="mt-4 space-y-4 overflow-y-auto max-h-[640px] pr-1 -mr-1 inicial-scroll">
          {grupos.map((g) => (
            <div key={g.cliente.chave}>
              <p className="flex items-baseline justify-between gap-2 px-1 mb-1.5">
                <span className="text-xs font-semibold truncate">{g.cliente.nome}</span>
                <span className={`text-[11px] tabular-nums shrink-0 ${FRACO}`}>{g.tarefas.length} · {fmtHoras(g.horas)}</span>
              </p>
              <ul className="space-y-1.5">
                {g.tarefas.map((x) => <LinhaTarefa key={x.id} tarefa={x} hoje={hoje} t={t} />)}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function Numero({ rotulo, valor, sub, alerta, extra }) {
  return (
    <div className={`rounded-2xl border px-3.5 py-3 ${alerta ? 'bg-rose-50 border-rose-200 dark:bg-rose-500/10 dark:border-rose-400/25' : 'bg-neutral-50 border-neutral-200/80 dark:bg-white/[.04] dark:border-white/[.06]'}`}>
      <p className={`text-[10px] font-medium uppercase tracking-[0.1em] ${alerta ? 'text-rose-700/80 dark:text-rose-300/80' : FRACO}`}>{rotulo}</p>
      <p className="mt-0.5 flex items-center gap-1.5">
        <span className={`text-xl font-semibold tabular-nums ${alerta ? 'text-rose-700 dark:text-rose-300' : ''}`}>{valor}</span>
        {extra}
      </p>
      {sub && <p className={`text-[11px] leading-tight ${FRACO}`}>{sub}</p>}
    </div>
  )
}

export default function PerfilColaborador({ painel, pessoa, ordem, dias, setDias, onVoltar, onIr, filtroSquad = null }) {
  const { t } = useI18n()
  const { hoje, concluidas, recentes: recentesDoTime, pessoas, pronto, entregasProntas } = painel
  const espera = <Pulso className="h-6 w-12 align-middle" />
  const [cliente, setCliente] = useState(null)
  const [horizonte, setHorizonte] = useState('7')
  const [semDataAberta, setSemDataAberta] = useState(false)

  const i = ordem.findIndex((p) => p.id === pessoa.id)
  const anterior = ordem[(i - 1 + ordem.length) % ordem.length]
  const proxima = ordem[(i + 1) % ordem.length]

  const faixas = pessoa.faixas
  const clientes = useMemo(() => (faixas ? clientesDaPessoa(faixas) : []), [faixas])
  // cliente escolhido que não existe para esta pessoa (trocou de perfil) vale como "todos"
  const filtro = cliente && clientes.some((c) => c.cliente.chave === cliente) ? cliente : null
  const so = (arr) => (filtro ? arr.filter((x) => x.cliente.chave === filtro) : arr)
  const total = clientes.reduce((s, c) => s + c.total, 0)

  const prod = useMemo(() => produtividade(concluidas, { hoje, dias, membros: pessoas }).porPessoa.get(pessoa.id), [concluidas, hoje, dias, pessoas, pessoa.id])
  const recentes = useMemo(() => entreguesRecentes(recentesDoTime, pessoa.id, hoje), [recentesDoTime, pessoa.id, hoje])
  const desdeRecentes = diaUtilAnterior(hoje)

  const carga = pessoa.carga
  const temCarga = !!carga?.api
  const ocup = Number(carga?.totais?.ocupacaoProximosDias) || 0
  const diaHoje = carga?.diaHoje
  const proximos = faixas ? (horizonte === '7' ? faixas.proximos : [...faixas.proximos, ...faixas.depois]) : []

  return (
    <div className="space-y-5">
      {/* ── Navegação da daily ──────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onVoltar} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/15 hover:border-white/25 transition">
          <ArrowLeft className="w-3.5 h-3.5" />
          {t('colaboradores.titulo')}
        </button>
        <div className="flex flex-wrap items-center gap-3">
        {filtroSquad}
        <Segmento sobre="navy" rotulo={t('colaboradores.periodo')} opcoes={PERIODOS.map((d) => ({ v: d, l: t('colaboradores.dias', { count: d }) }))} valor={dias} onChange={setDias} />
        {ordem.length > 1 && (
          <div className="flex items-center gap-2 text-xs text-indigo-100/75">
            <span className="hidden sm:inline">{t('colaboradores.perfil.posicao', { n: i + 1, total: ordem.length })}</span>
            <button type="button" onClick={() => onIr(anterior.id)} title={`${anterior.nome} (←)`} aria-label={t('colaboradores.perfil.anterior', { nome: anterior.nome })} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 pl-2 pr-3 py-1.5 text-white hover:bg-white/15 transition">
              <ChevronLeft className="w-3.5 h-3.5" />
              <Avatar pessoa={anterior} size={20} />
            </button>
            <button type="button" onClick={() => onIr(proxima.id)} title={`${proxima.nome} (→)`} aria-label={t('colaboradores.perfil.proxima', { nome: proxima.nome })} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 pl-3 pr-2 py-1.5 text-white hover:bg-white/15 transition">
              <Avatar pessoa={proxima} size={20} />
              <span className="hidden md:inline max-w-[120px] truncate">{proxima.nome}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        </div>
      </div>

      {/* ── Quem é e como está ──────────────────────────────────────────── */}
      <section className={`${CARTAO} p-5 sm:p-6`}>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:items-center">
          <div className="flex items-start gap-4 min-w-0">
            <Avatar pessoa={pessoa} size={64} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-semibold tracking-tight truncate">{pessoa.nome}</h2>
                {!pessoa.externo && temCarga && <PillSaude nivel={pessoa.saude.nivel} />}
              </div>
              <p className={`mt-0.5 text-sm ${FRACO}`}>{pessoa.externo ? t('colaboradores.externo') : (pessoa.departamentos?.join(' · ') || t('colaboradores.semFuncao'))}</p>
              {!pessoa.externo && temCarga && <p className={`mt-2 text-xs leading-relaxed max-w-[52ch] ${FRACO}`}>{textoSaude(pessoa.saude)}</p>}
              {pessoa.externo && <p className={`mt-2 text-xs leading-relaxed max-w-[52ch] ${FRACO}`}>{t('colaboradores.externoSub')}</p>}
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <span className={`text-[10px] font-medium uppercase tracking-[0.1em] ${FRACO}`}>{t('colaboradores.ocupacao10')}</span>
              <span className="text-sm">
                <span className="font-semibold tabular-nums">{temCarga ? `${ocup}%` : '-'}</span>
                {temCarga && <span className={`ml-1.5 text-xs ${FRACO}`}>{t('colaboradores.perfil.horasDe', { horas: fmtHoras(carga.totais.horasProximosDias), capacidade: fmtHoras(carga.totais.capacidadeProximosDias) })}</span>}
              </span>
            </div>
            {temCarga ? (
              <>
                <BarraOcupacao valor={ocup} className="mt-1.5" />
                <div className="mt-3"><CargaDias resumo={carga.resumo} altura={48} rotulos /></div>
                <p className={`mt-2 text-[11px] ${FRACO}`}>
                  {diaHoje && <>{t('colaboradores.perfil.cargaHoje', { horas: fmtHoras(diaHoje.carga), capacidade: fmtHoras(diaHoje.capacidade) })} · </>}
                  {carga.proximoDiaLivre ? t('colaboradores.perfil.proximoLivre', { dia: fmtDiaCurto(carga.proximoDiaLivre) }) : t('colaboradores.perfil.semDiaLivre')}
                </p>
              </>
            ) : (
              <div className={`mt-1.5 h-[72px] rounded-xl ${painel.cargaCarregando ? 'bg-neutral-100 dark:bg-white/[.06] animate-pulse' : `grid place-items-center border border-dashed text-[11px] ${DIVISOR} ${FRACO}`}`}>
                {!painel.cargaCarregando && t('colaboradores.semLeitura')}
              </div>
            )}
          </div>
        </div>

        <div className={`mt-5 pt-5 border-t grid gap-2.5 grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 ${DIVISOR}`}>
          <Numero rotulo={t('colaboradores.emAtraso')} valor={pessoa.contagem?.atrasadas ?? '-'} alerta={pessoa.contagem?.atrasadas > 0} />
          <Numero rotulo={t('colaboradores.hoje')} valor={pessoa.contagem?.hoje ?? '-'} />
          <Numero rotulo={t('colaboradores.proximos7')} valor={pessoa.contagem?.proximos ?? '-'} sub={pessoa.contagem?.depois > 0 ? t('colaboradores.perfil.maisDepois', { count: pessoa.contagem.depois }) : null} />
          <Numero rotulo={t('colaboradores.perfil.entregas', { count: dias })} valor={entregasProntas ? (prod?.entregues ?? 0) : espera} extra={entregasProntas ? <Variacao valor={prod?.variacao} /> : null} sub={prod && entregasProntas ? t('colaboradores.perfil.horasEntregues', { horas: fmtHoras(prod.horas) }) : null} />
          <Numero rotulo={t('colaboradores.prod.noPrazo')} valor={!entregasProntas ? espera : prod?.pctNoPrazo != null ? pct(prod.pctNoPrazo) : '-'} sub={entregasProntas && prod?.comPrazo ? t('colaboradores.perfil.deComPrazo', { n: prod.noPrazo, total: prod.comPrazo }) : null} alerta={entregasProntas && prod?.pctNoPrazo != null && prod.pctNoPrazo < 0.7} />
          <div className="rounded-2xl border px-3.5 py-3 bg-neutral-50 border-neutral-200/80 dark:bg-white/[.04] dark:border-white/[.06] flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className={`text-[10px] font-medium uppercase tracking-[0.1em] ${FRACO}`}>{t('colaboradores.prod.semanas', { n: SEMANAS })}</p>
            </div>
            {prod && entregasProntas ? <Semanas valores={prod.semanas} altura={30} titulo={prod.semanas.join(' · ')} /> : <Pulso className="h-[30px] w-full" />}
          </div>
        </div>
      </section>

      {/* ── Filtro por cliente e período ────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setCliente(null)} className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${!filtro ? 'bg-white text-[#020027] border-white' : 'bg-white/10 text-indigo-100/85 border-white/15 hover:bg-white/15'}`}>
            {t('colaboradores.perfil.todosClientes')} <span className="tabular-nums opacity-70">{total}</span>
          </button>
          {clientes.map((c) => (
            <button
              key={c.cliente.chave} type="button" onClick={() => setCliente(filtro === c.cliente.chave ? null : c.cliente.chave)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${filtro === c.cliente.chave ? 'bg-white text-[#020027] border-white' : 'bg-white/10 text-indigo-100/85 border-white/15 hover:bg-white/15'}`}
            >
              {c.atrasadas > 0 && <span className="w-1.5 h-1.5 rounded-full bg-rose-400" title={t('colaboradores.clientes.atrasadas', { count: c.atrasadas })} />}
              <span className="truncate max-w-[160px]">{c.cliente.nome}</span>
              <span className="tabular-nums opacity-70">{c.total}</span>
            </button>
          ))}
      </div>

      {/* ── A daily: em atraso, hoje e próximos ─────────────────────────── */}
      {!pronto || !faixas ? (
        <div className="grid gap-4 lg:grid-cols-3">{[0, 1, 2].map((k) => <div key={k} className="h-72 rounded-[28px] bg-white/[.07] border border-white/10 animate-pulse" />)}</div>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3 items-start">
            <Coluna tom="vermelho" Icone={AlarmClock} rotulo={t('colaboradores.emAtraso')} tarefas={so(faixas.atrasadas)} vazio={t('colaboradores.perfil.vazioAtraso')} hoje={hoje} t={t} />
            <Coluna tom="azul" Icone={CalendarCheck} rotulo={t('colaboradores.perfil.paraHoje')} tarefas={so(faixas.hoje)} vazio={t('colaboradores.perfil.vazioHoje')} hoje={hoje} t={t} />
            <Coluna
              tom="ceu" Icone={CalendarClock} rotulo={t('colaboradores.perfil.proximos')} tarefas={so(proximos)} vazio={t('colaboradores.perfil.vazioProximos')} hoje={hoje} t={t}
              controle={<Segmento rotulo={t('colaboradores.perfil.horizonte')} opcoes={[{ v: '7', l: t('colaboradores.dias', { count: 7 }) }, { v: 'tudo', l: t('colaboradores.perfil.tudo') }]} valor={horizonte} onChange={setHorizonte} />}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-3 items-start">
            <section className={`${CARTAO} border-t-4 ${TOM.verde.borda} lg:col-span-2 p-4 sm:p-5 min-w-0`}>
              <div className="flex items-center gap-2.5">
                <span className={`grid place-items-center w-9 h-9 rounded-full border ${TOM.verde.chip}`}><CheckCircle2 className="w-4 h-4" /></span>
                <div>
                  <p className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${TOM.verde.rotulo}`}>{t('colaboradores.perfil.entregue')}</p>
                  <p className={`text-xs ${FRACO}`}>{entregasProntas ? t('colaboradores.perfil.entregueSub', { count: so(recentes).length, dia: fmtDiaCurto(desdeRecentes) }) : <Pulso className="h-3.5 w-44" />}</p>
                </div>
              </div>
              {!entregasProntas ? (
                <div className="mt-4 grid gap-1.5 sm:grid-cols-2" aria-busy="true">{[0, 1, 2, 3].map((k) => <Pulso key={k} className="block h-14 w-full rounded-2xl" />)}</div>
              ) : so(recentes).length === 0 ? (
                <p className={`mt-4 rounded-2xl border border-dashed px-4 py-6 text-center text-xs ${DIVISOR} ${FRACO}`}>{t('colaboradores.perfil.vazioEntregue')}</p>
              ) : (
                <ul className="mt-4 grid gap-1.5 sm:grid-cols-2 overflow-y-auto max-h-[420px] pr-1 -mr-1 inicial-scroll">
                  {so(recentes).map((x) => <LinhaTarefa key={x.id} tarefa={x} hoje={hoje} t={t} mostrarCliente />)}
                </ul>
              )}
            </section>

            <section className={`${CARTAO} border-t-4 ${TOM.neutro.borda} p-4 sm:p-5 min-w-0`}>
              <button type="button" onClick={() => setSemDataAberta((v) => !v)} aria-expanded={semDataAberta} className="w-full flex items-center justify-between gap-2 text-left">
                <span className="flex items-center gap-2.5">
                  <span className={`grid place-items-center w-9 h-9 rounded-full border ${TOM.neutro.chip}`}><CircleDashed className="w-4 h-4" /></span>
                  <span>
                    <span className={`block text-[11px] font-semibold uppercase tracking-[0.14em] ${TOM.neutro.rotulo}`}>{t('colaboradores.perfil.semData')}</span>
                    <span className={`block text-xs ${FRACO}`}>{t('colaboradores.perfil.semDataSub', { count: so(faixas.semData).length })}</span>
                  </span>
                </span>
                {so(faixas.semData).length > 0 && <ChevronDown className={`w-4 h-4 transition ${semDataAberta ? 'rotate-180' : ''} ${FRACO}`} />}
              </button>
              {semDataAberta && so(faixas.semData).length > 0 && (
                <ul className="mt-4 space-y-1.5 overflow-y-auto max-h-[420px] pr-1 -mr-1 inicial-scroll">
                  {so(faixas.semData).map((x) => <LinhaTarefa key={x.id} tarefa={x} hoje={hoje} t={t} mostrarCliente />)}
                </ul>
              )}
            </section>
          </div>
          <p className="text-[11px] text-indigo-100/50">{t('colaboradores.perfil.notaHoras')}</p>
        </>
      )}
    </div>
  )
}
