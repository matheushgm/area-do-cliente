import { useMemo, useState } from 'react'
import { AlarmClock, ArrowRight, Building2, CalendarCheck, CheckCircle2, Gauge, PackageCheck, Trophy, Users } from 'lucide-react'
import { useI18n } from '../../i18n'
import { fmtHoras, kpisDoTime, calorDoTime, primeiroNome } from '../../lib/atividadesCarga'
import { PERIODOS, SEMANAS, cargaPorCliente, finalizadasHojePorPessoa, produtividade, totaisDoTime } from '../../lib/colaboradores'
import {
  CARTAO, COR, DIVISOR, FRACO, LINHA, Avatar, BarraOcupacao, CargaDias, InfoRegra, PillSaude, Pulso, Segmento, Semanas, Variacao, pct,
} from './pecas'

// Visão do time: ocupação, atrasos, o dia de hoje e as entregas no topo; um cartão por
// colaborador (a porta para o perfil); a tabela de produtividade e a carga por cliente.

const ocupacaoDe = (p) => Number(p.carga?.totais?.ocupacaoProximosDias) || 0

function Topo({ cor, Icone, rotulo, numero, unidade, extra, info, children, className = '' }) {
  const colorido = !!cor
  return (
    <section className={`relative flex flex-col min-w-0 rounded-[28px] p-5 sm:p-6 ${colorido ? COR[cor] : CARTAO} ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <span className={`grid place-items-center w-10 h-10 rounded-full border ${colorido ? 'bg-white/15 border-white/25' : 'bg-indigo-50 border-indigo-100 text-[#2A25F0] dark:bg-indigo-500/10 dark:border-indigo-400/20 dark:text-indigo-300'}`}>
          <Icone className="w-[18px] h-[18px]" />
        </span>
        {extra}
      </div>
      <div className="mt-5 flex items-center gap-2">
        <p className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${colorido ? 'text-white/85' : 'text-[#2A25F0] dark:text-indigo-300'}`}>{rotulo}</p>
        {info}
      </div>
      <p className="mt-1 flex items-baseline gap-2">
        <span className="text-4xl font-semibold tracking-tight tabular-nums">{numero}</span>
        {unidade && <span className={`text-sm ${colorido ? 'text-white/85' : FRACO}`}>{unidade}</span>}
      </p>
      <div className="mt-3 flex-1 flex flex-col justify-end gap-3">{children}</div>
    </section>
  )
}

// Quem mais pesa num cartão do topo: avatar, primeiro nome e a contagem.
function Quem({ pessoas, valorDe, onAbrir, sobre }) {
  if (!pessoas.length) return null
  const base = sobre === 'cor' ? 'bg-white/10 hover:bg-white/20 border-white/10' : LINHA
  return (
    <div className="flex flex-wrap gap-1.5">
      {pessoas.map((p) => (
        <button key={p.id} type="button" onClick={() => onAbrir(p.id)} className={`inline-flex items-center gap-1.5 rounded-full border pl-1 pr-2.5 py-1 text-xs transition ${base}`}>
          <Avatar pessoa={p} size={20} />
          <span className="truncate max-w-[88px]">{primeiroNome(p.nome)}</span>
          <span className="font-semibold tabular-nums">{valorDe(p)}</span>
        </button>
      ))}
    </div>
  )
}

function Mini({ n, rotulo, alerta }) {
  const quente = alerta && n > 0
  return (
    <div className={`rounded-2xl border px-3 py-2 ${quente ? 'bg-rose-50 border-rose-200 dark:bg-rose-500/10 dark:border-rose-400/25' : 'bg-neutral-50 border-neutral-200/80 dark:bg-white/[.04] dark:border-white/[.06]'}`}>
      <p className={`text-lg font-semibold leading-tight tabular-nums ${quente ? 'text-rose-700 dark:text-rose-300' : ''}`}>{n ?? '-'}</p>
      <p className={`text-[10px] uppercase tracking-[0.08em] leading-tight ${quente ? 'text-rose-700/80 dark:text-rose-300/80' : FRACO}`}>{rotulo}</p>
    </div>
  )
}

// O que a pessoa finalizou hoje: até 3 tarefas com o cliente; o resto fica no perfil.
const MAX_FINALIZADAS = 3
function FinalizadasHoje({ tarefas, pronto, t }) {
  const lista = tarefas || []
  return (
    <div className="w-full">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`text-[10px] font-medium uppercase tracking-[0.1em] ${FRACO}`}>{t('colaboradores.finalizadasHoje')}</span>
        {pronto
          ? <span className={`text-sm font-semibold tabular-nums ${lista.length ? 'text-emerald-600 dark:text-emerald-300' : ''}`}>{lista.length}</span>
          : <Pulso className="h-4 w-6" />}
      </div>
      {!pronto ? (
        <Pulso className="mt-2 block h-[52px] w-full rounded-xl" />
      ) : lista.length === 0 ? (
        <p className={`mt-1.5 text-xs ${FRACO}`}>{t('colaboradores.finalizadasHojeZero')}</p>
      ) : (
        <ul className="mt-1.5 space-y-1">
          {lista.slice(0, MAX_FINALIZADAS).map((x) => (
            <li key={x.id} className="flex items-start gap-1.5 text-xs leading-snug" title={`${x.titulo} · ${x.cliente.nome}`}>
              <CheckCircle2 className="w-3.5 h-3.5 mt-px shrink-0 text-emerald-500" />
              <span className="min-w-0 flex-1 truncate">
                {x.titulo || t('colaboradores.tarefa.semTitulo')}
                <span className={FRACO}> · {x.cliente.nome}</span>
              </span>
            </li>
          ))}
          {lista.length > MAX_FINALIZADAS && (
            <li className={`pl-5 text-xs ${FRACO}`}>{t('colaboradores.finalizadasHojeMais', { count: lista.length - MAX_FINALIZADAS })}</li>
          )}
        </ul>
      )}
    </div>
  )
}

function CartaoPessoa({ p, prod, dias, carregando, entregasProntas, finalizadas, onAbrir, t }) {
  const ocup = ocupacaoDe(p)
  const temCarga = !!p.carga?.api
  return (
    <button
      type="button"
      onClick={() => onAbrir(p.id)}
      className={`${CARTAO} group text-left p-5 flex flex-col gap-4 transition duration-200 hover:-translate-y-0.5 hover:border-indigo-300 dark:hover:border-indigo-400/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70`}
    >
      <div className="flex items-start gap-3 w-full">
        <Avatar pessoa={p} size={44} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-[15px] leading-tight truncate">{p.nome}</p>
          <p className={`mt-0.5 text-xs truncate ${FRACO}`}>{p.externo ? t('colaboradores.externo') : (p.departamentos?.[0] || t('colaboradores.semFuncao'))}</p>
        </div>
        {!p.externo && (temCarga || !carregando) && <PillSaude nivel={p.saude.nivel} />}
      </div>

      <div className="w-full">
        <div className="flex items-baseline justify-between gap-2">
          <span className={`text-[10px] font-medium uppercase tracking-[0.1em] ${FRACO}`}>{t('colaboradores.ocupacao10')}</span>
          <span className="text-sm font-semibold tabular-nums">{temCarga ? `${ocup}%` : '-'}</span>
        </div>
        {temCarga ? (
          <>
            <BarraOcupacao valor={ocup} className="mt-1.5" />
            <div className="mt-3"><CargaDias resumo={p.carga.resumo} altura={26} /></div>
          </>
        ) : (
          <div className={`mt-1.5 h-[46px] rounded-xl ${carregando ? 'bg-neutral-100 dark:bg-white/[.06] animate-pulse' : `grid place-items-center border border-dashed text-[11px] ${DIVISOR} ${FRACO}`}`}>
            {!carregando && t('colaboradores.semLeitura')}
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 w-full">
        <Mini n={p.contagem?.atrasadas} rotulo={t('colaboradores.emAtraso')} alerta />
        <Mini n={p.contagem?.hoje} rotulo={t('colaboradores.hoje')} />
        <Mini n={p.contagem?.proximos} rotulo={t('colaboradores.proximos7')} />
      </div>

      <FinalizadasHoje tarefas={finalizadas} pronto={entregasProntas} t={t} />

      <div className={`mt-auto flex items-center justify-between gap-2 w-full border-t pt-3 text-xs ${DIVISOR}`}>
        {entregasProntas ? (
          <span className="flex items-center gap-1.5 min-w-0">
            <span className="truncate">
              <span className="font-semibold tabular-nums">{prod?.entregues ?? 0}</span>{' '}
              <span className={FRACO}>{t('colaboradores.entregasEm', { count: dias })}</span>
            </span>
            <Variacao valor={prod?.variacao} />
          </span>
        ) : <Pulso className="h-4 w-40" />}
        <span className="flex items-center gap-1.5 shrink-0">
          {entregasProntas && prod?.pctNoPrazo != null && <span className={FRACO}>{t('colaboradores.noPrazoPct', { pct: pct(prod.pctNoPrazo) })}</span>}
          <ArrowRight className="w-3.5 h-3.5 opacity-40 transition group-hover:opacity-100 group-hover:translate-x-0.5" />
        </span>
      </div>
    </button>
  )
}

export default function VisaoTime({ painel, dias, setDias, onAbrir }) {
  const { t } = useI18n()
  const { pessoas, abertas, concluidas, recentes, hoje, cargaCarregando, entregasProntas } = painel
  const [todosClientes, setTodosClientes] = useState(false)

  const time = useMemo(() => pessoas.filter((p) => !p.externo), [pessoas])
  const externos = useMemo(() => pessoas.filter((p) => p.externo), [pessoas])
  const cargas = useMemo(() => time.map((p) => p.carga).filter(Boolean), [time])
  const kpis = useMemo(() => kpisDoTime(cargas), [cargas])
  const calor = useMemo(() => calorDoTime(cargas), [cargas])
  const tot = useMemo(() => totaisDoTime(abertas, hoje, time), [abertas, hoje, time])
  const prod = useMemo(() => produtividade(concluidas, { hoje, dias, membros: pessoas }), [concluidas, hoje, dias, pessoas])
  const prodTime = useMemo(() => produtividade(concluidas, { hoje, dias, membros: time }).time, [concluidas, hoje, dias, time])
  const finalizadas = useMemo(() => finalizadasHojePorPessoa(recentes, hoje), [recentes, hoje])
  // total do time conta cada tarefa uma vez e deixa o perfil "Cliente" de fora
  const finalizadasTime = useMemo(() => {
    const ids = new Set(time.map((p) => p.id))
    return recentes.filter((x) => x.concl === hoje && x.responsaveis.some((id) => ids.has(id))).length
  }, [recentes, hoje, time])
  const clientes = useMemo(() => cargaPorCliente(abertas, hoje, { ignorar: new Set(externos.map((p) => p.id)) }), [abertas, hoje, externos])

  const ordenadas = useMemo(() => [
    ...[...time].sort((a, b) => (b.saude.score - a.saude.score) || a.nome.localeCompare(b.nome, 'pt-BR')),
    ...externos,
  ], [time, externos])
  const maisAtrasadas = useMemo(() => time.filter((p) => p.contagem?.atrasadas > 0).sort((a, b) => b.contagem.atrasadas - a.contagem.atrasadas).slice(0, 4), [time])
  const comHoje = useMemo(() => time.filter((p) => p.contagem?.hoje > 0).sort((a, b) => b.contagem.hoje - a.contagem.hoje).slice(0, 5), [time])
  const ranking = useMemo(() => [...time].sort((a, b) => (prod.porPessoa.get(b.id)?.entregues || 0) - (prod.porPessoa.get(a.id)?.entregues || 0) || a.nome.localeCompare(b.nome, 'pt-BR')), [time, prod])
  const maxEntregas = Math.max(1, ...ranking.map((p) => prod.porPessoa.get(p.id)?.entregues || 0))
  const maxCliente = Math.max(1, ...clientes.map((c) => c.tarefas))
  const pessoaDe = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas])

  const ajuda = (bloco, sobre) => (
    <InfoRegra
      sobre={sobre}
      rotuloBotao={t('colaboradores.ajuda.botao')}
      titulo={t(`colaboradores.ajuda.${bloco}.titulo`)}
      itens={['mostra', 'calculo', 'fazer'].map((k) => ({ nome: t(`colaboradores.ajuda.${k}`), regra: t(`colaboradores.ajuda.${bloco}.${k}`) }))}
    />
  )
  const periodo = <Segmento rotulo={t('colaboradores.periodo')} opcoes={PERIODOS.map((d) => ({ v: d, l: t('colaboradores.dias', { count: d }) }))} valor={dias} onChange={setDias} />

  return (
    <div className="space-y-6">
      {/* ── Topo: os quatro números do time ─────────────────────────────── */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Topo cor="azul" Icone={Gauge} rotulo={t('colaboradores.topo.ocupacao')} numero={`${kpis.ocupacao}%`} info={ajuda('ocupacao', 'cor')}>
          <p className="text-xs leading-relaxed text-white/85">
            {t('colaboradores.topo.ocupacaoSub', { horas: fmtHoras(kpis.horas), capacidade: fmtHoras(kpis.capacidade) })}
            {kpis.sobrecarregados.length > 0 && <> · {t('colaboradores.topo.sobrecarregados', { count: kpis.sobrecarregados.length })}</>}
          </p>
          {calor.length > 0
            ? <CargaDias resumo={calor} altura={34} rotulos sobre="cor" />
            : <div className="h-[46px] rounded-xl bg-white/10 animate-pulse" />}
        </Topo>

        <Topo cor="vermelho" Icone={AlarmClock} rotulo={t('colaboradores.topo.atraso')} numero={tot.atrasadas} unidade={t('colaboradores.tarefas', { count: tot.atrasadas })}>
          <p className="text-xs leading-relaxed text-white/85">
            {tot.atrasadas > 0
              ? t('colaboradores.topo.atrasoSub', { horas: fmtHoras(tot.horasAtrasadas), count: tot.diasMaisAntiga })
              : t('colaboradores.topo.atrasoZero')}
          </p>
          <Quem pessoas={maisAtrasadas} valorDe={(p) => p.contagem.atrasadas} onAbrir={onAbrir} sobre="cor" />
        </Topo>

        <Topo Icone={CalendarCheck} rotulo={t('colaboradores.topo.hoje')} numero={tot.hoje} unidade={t('colaboradores.tarefas', { count: tot.hoje })}>
          <p className={`text-xs leading-relaxed ${FRACO}`}>
            {tot.hoje > 0 ? t('colaboradores.topo.hojeSub', { horas: fmtHoras(tot.horasHoje) }) : t('colaboradores.topo.hojeZero')}
          </p>
          <Quem pessoas={comHoje} valorDe={(p) => p.contagem.hoje} onAbrir={onAbrir} />
        </Topo>

        <Topo cor="verde" Icone={PackageCheck} rotulo={t('colaboradores.topo.entregas')} numero={entregasProntas ? prodTime.entregues : <Pulso sobre="cor" className="h-9 w-20 align-middle" />} unidade={t('colaboradores.emDias', { count: dias })} extra={entregasProntas ? <Variacao valor={prodTime.variacao} sobre="cor" /> : null}>
          {entregasProntas ? (
            <>
              <p className="text-xs leading-relaxed text-white/85">
                {prodTime.pctNoPrazo != null && <>{t('colaboradores.noPrazoPct', { pct: pct(prodTime.pctNoPrazo) })} · </>}
                {t('colaboradores.topo.entregasSub', { horas: fmtHoras(prodTime.horas) })}
              </p>
              <Semanas valores={prodTime.semanas} altura={34} sobre="cor" titulo={t('colaboradores.semanasTitulo', { n: SEMANAS })} />
            </>
          ) : <Pulso sobre="cor" className="h-[58px] w-full rounded-xl" />}
        </Topo>
      </div>

      {/* ── Um cartão por colaborador ───────────────────────────────────── */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
          <div className="flex items-center gap-2 text-white">
            <Users className="w-4 h-4 text-indigo-200" />
            <h2 className="text-sm font-semibold">{t('colaboradores.pessoas.titulo')}</h2>
            <span className="text-xs text-indigo-100/60">{t('colaboradores.pessoas.sub')}</span>
          </div>
          {entregasProntas && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/30 bg-emerald-400/10 px-3 py-1 text-xs text-emerald-100">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
              {t('colaboradores.finalizadasHojeTime', { count: finalizadasTime })}
            </span>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 min-[1700px]:grid-cols-4">
          {ordenadas.map((p) => (
            <CartaoPessoa key={p.id} p={p} prod={prod.porPessoa.get(p.id)} dias={dias} carregando={cargaCarregando} entregasProntas={entregasProntas} finalizadas={finalizadas.get(p.id)} onAbrir={onAbrir} t={t} />
          ))}
        </div>
      </section>

      {/* ── Produtividade e carga por cliente ───────────────────────────── */}
      <div className="grid gap-4 xl:grid-cols-3">
        <section className={`${CARTAO} xl:col-span-2 p-5 sm:p-6 min-w-0`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid place-items-center w-10 h-10 rounded-full border bg-emerald-50 border-emerald-100 text-emerald-600 dark:bg-emerald-500/10 dark:border-emerald-400/20 dark:text-emerald-300"><Trophy className="w-[18px] h-[18px]" /></span>
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-600 dark:text-emerald-300">{t('colaboradores.prod.rotulo')}</p>
                  {ajuda('produtividade')}
                </div>
                <p className={`mt-0.5 text-xs ${FRACO}`}>{t('colaboradores.prod.descricao', { count: dias })}</p>
              </div>
            </div>
            {periodo}
          </div>

          {!entregasProntas ? (
            <div className="mt-5 space-y-2.5" aria-busy="true">
              {ranking.map((p) => <Pulso key={p.id} className="block h-9 w-full rounded-xl" />)}
            </div>
          ) : (
          <div className="mt-5 overflow-x-auto -mx-1 px-1">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className={`text-[10px] font-medium uppercase tracking-[0.1em] ${FRACO}`}>
                  <th className="text-left font-medium pb-2">{t('colaboradores.prod.pessoa')}</th>
                  <th className="text-left font-medium pb-2 w-[26%]">{t('colaboradores.prod.entregas')}</th>
                  <th className="text-right font-medium pb-2">{t('colaboradores.prod.horas')}</th>
                  <th className="text-right font-medium pb-2">{t('colaboradores.prod.noPrazo')}</th>
                  <th className="text-right font-medium pb-2">{t('colaboradores.prod.ciclo')}</th>
                  <th className="text-right font-medium pb-2 w-[96px]">{t('colaboradores.prod.semanas', { n: SEMANAS })}</th>
                </tr>
              </thead>
              <tbody>
                {ranking.map((p) => {
                  const r = prod.porPessoa.get(p.id)
                  return (
                    <tr key={p.id} onClick={() => onAbrir(p.id)} className={`cursor-pointer border-t transition hover:bg-neutral-50 dark:hover:bg-white/[.04] ${DIVISOR}`}>
                      <td className="py-2.5 pr-3">
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Avatar pessoa={p} size={28} />
                          <span className="font-medium truncate">{p.nome}</span>
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="flex items-center gap-2">
                          <span className="w-8 text-right font-semibold tabular-nums">{r.entregues}</span>
                          <span className="flex-1 h-1.5 rounded-full bg-neutral-100 dark:bg-white/10 overflow-hidden">
                            <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${(r.entregues / maxEntregas) * 100}%` }} />
                          </span>
                          <span className="w-[58px] flex justify-end"><Variacao valor={r.variacao} /></span>
                        </span>
                      </td>
                      <td className="py-2.5 text-right tabular-nums">{fmtHoras(r.horas)}</td>
                      <td className={`py-2.5 text-right tabular-nums ${r.pctNoPrazo != null && r.pctNoPrazo < 0.7 ? 'text-rose-600 dark:text-rose-300 font-medium' : ''}`}>{r.pctNoPrazo != null ? pct(r.pctNoPrazo) : '-'}</td>
                      <td className="py-2.5 text-right tabular-nums">{r.ciclo != null ? t('colaboradores.prod.cicloDias', { count: Math.round(r.ciclo) }) : '-'}</td>
                      <td className="py-2.5 pl-3"><Semanas valores={r.semanas} altura={22} titulo={r.semanas.join(' · ')} /></td>
                    </tr>
                  )
                })}
                <tr className={`border-t-2 font-semibold ${DIVISOR}`}>
                  <td className="py-2.5 pr-3">{t('colaboradores.prod.time')}</td>
                  <td className="py-2.5 pr-3">
                    <span className="flex items-center gap-2">
                      <span className="w-8 text-right tabular-nums">{prodTime.entregues}</span>
                      <span className="flex-1" />
                      <span className="w-[58px] flex justify-end"><Variacao valor={prodTime.variacao} /></span>
                    </span>
                  </td>
                  <td className="py-2.5 text-right tabular-nums">{fmtHoras(prodTime.horas)}</td>
                  <td className="py-2.5 text-right tabular-nums">{prodTime.pctNoPrazo != null ? pct(prodTime.pctNoPrazo) : '-'}</td>
                  <td className="py-2.5 text-right tabular-nums">{prodTime.ciclo != null ? t('colaboradores.prod.cicloDias', { count: Math.round(prodTime.ciclo) }) : '-'}</td>
                  <td className="py-2.5 pl-3"><Semanas valores={prodTime.semanas} altura={22} titulo={prodTime.semanas.join(' · ')} /></td>
                </tr>
              </tbody>
            </table>
          </div>
          )}
        </section>

        <section className={`${CARTAO} p-5 sm:p-6 min-w-0 flex flex-col`}>
          <div className="flex items-center gap-3">
            <span className="grid place-items-center w-10 h-10 rounded-full border bg-sky-50 border-sky-100 text-sky-600 dark:bg-sky-500/10 dark:border-sky-400/20 dark:text-sky-300"><Building2 className="w-[18px] h-[18px]" /></span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-600 dark:text-sky-300">{t('colaboradores.clientes.rotulo')}</p>
              <p className={`mt-0.5 text-xs ${FRACO}`}>{t('colaboradores.clientes.descricao', { count: clientes.length })}</p>
            </div>
          </div>
          <ul className="mt-5 space-y-3">
            {(todosClientes ? clientes : clientes.slice(0, 9)).map((c) => (
              <li key={c.cliente.chave}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium truncate">{c.cliente.nome}</span>
                  <span className="shrink-0 tabular-nums">
                    <span className="font-semibold">{c.tarefas}</span>
                    {c.atrasadas > 0 && <span className="ml-1.5 text-xs text-rose-600 dark:text-rose-300">{t('colaboradores.clientes.atrasadas', { count: c.atrasadas })}</span>}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <span className="flex-1 h-1.5 rounded-full bg-neutral-100 dark:bg-white/10 overflow-hidden flex">
                    <span className="block h-full bg-rose-500" style={{ width: `${(c.atrasadas / maxCliente) * 100}%` }} />
                    <span className="block h-full bg-sky-500" style={{ width: `${((c.tarefas - c.atrasadas) / maxCliente) * 100}%` }} />
                  </span>
                  <span className="flex -space-x-1.5 shrink-0">
                    {c.pessoas.slice(0, 4).map((id) => pessoaDe.get(id) && <Avatar key={id} pessoa={pessoaDe.get(id)} size={18} className="ring-2 ring-white dark:ring-neutral-900" />)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          {clientes.length > 9 && (
            <button type="button" onClick={() => setTodosClientes((v) => !v)} className={`mt-4 self-start rounded-full border px-3 py-1.5 text-xs font-medium transition ${LINHA}`}>
              {todosClientes ? t('colaboradores.clientes.verMenos') : t('colaboradores.clientes.verTodos', { count: clientes.length })}
            </button>
          )}
        </section>
      </div>
    </div>
  )
}
