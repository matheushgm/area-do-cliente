// Reuniões do Google Agenda do dia (useAgenda, migration 186). Três formas:
// - FaixaReunioes: faixa do VertaTask em Minhas tarefas (visual .ln), abaixo dos indicadores;
// - CartaoReunioes: bloco da daily no perfil de Colaboradores (visual do bento);
// - ResumoReunioes: uma linha no cartão de cada pessoa na visão do time (sem link: o cartão é um botão).
// Clicar numa reunião abre a chamada (se ainda não acabou e tem link) ou o evento na agenda.
// Evento particular aparece como "Ocupado", sem título nem link.
import { AlertTriangle, CalendarDays, Lock, RefreshCw, Users, Video } from 'lucide-react'
import { useI18n } from '../../i18n'
import { duracaoMin, estadoDaReuniao, fmtDuracao, horario, horasDeReuniao, proximaReuniao } from '../../lib/agenda'
import { FOCO } from '../Tarefas/Campos'
import { CARTAO, FRACO, LINHA } from '../Inicial/bento'

const linkDe = (r, estado) => (r.privado ? null : (estado !== 'passou' && r.link_meet) || r.link_evento || null)

function Selos({ r, t, claro }) {
  const fraco = claro ? 'text-ln-t4' : FRACO
  return (
    <>
      {r.externo && <span className={`shrink-0 rounded px-1 text-2xs font-medium ${claro ? 'bg-ln-accent/10 text-ln-accent' : 'bg-rl-purple/10 text-rl-purple'}`} title={t('agenda.externaDica')}>{t('agenda.externa')}</span>}
      {r.resposta === 'tentative' && <span className={`shrink-0 text-2xs ${fraco}`}>{t('agenda.talvez')}</span>}
      {r.resposta === 'needsAction' && <span className={`shrink-0 text-2xs ${fraco}`}>{t('agenda.semResposta')}</span>}
    </>
  )
}

function rodapeLeitura(sync, t, locale) {
  if (!sync) return { texto: t('agenda.naoLida'), erro: false }
  if (sync.ok === false) return { texto: t('agenda.erro'), erro: true, dica: sync.erro }
  return { texto: sync.lido_em ? t('agenda.lidaAs', { hora: horario(sync.lido_em, locale) }) : t('agenda.naoLida'), erro: false }
}

/** Faixa do VertaTask (Minhas tarefas). `sync` = leitura da pessoa (agenda_sync). */
export function FaixaReunioes({ reunioes, sync, agora, carregando, onAtualizar }) {
  const { t, locale } = useI18n()
  if (carregando && !reunioes.length) return null
  const horas = horasDeReuniao(reunioes)
  const leitura = rodapeLeitura(sync, t, locale)
  return (
    <div className="shrink-0 flex items-center gap-3 px-4 py-2 border-b border-ln-ink/5 bg-ln-bg min-w-0">
      <div className="shrink-0 flex items-center gap-1.5 text-xs text-ln-t3" title={leitura.dica ? `${leitura.texto}\n${leitura.dica}` : leitura.texto}>
        <CalendarDays className="w-3.5 h-3.5" />
        <span className="font-medium text-ln-t2">{t('agenda.titulo')}</span>
        {reunioes.length > 0 && <span className="tabular">· {t('agenda.emReunioes', { h: fmtDuracao(horas * 60) })}</span>}
        {leitura.erro && <AlertTriangle className="w-3 h-3 text-ln-yellow" />}
      </div>
      {reunioes.length === 0 ? (
        <span className="text-xs text-ln-t4 truncate">{sync?.ok === false || !sync ? leitura.texto : t('agenda.nenhuma')}</span>
      ) : (
        <ul className="flex items-center gap-1.5 overflow-x-auto min-w-0 py-0.5 -my-0.5">
          {reunioes.map((r) => {
            const estado = estadoDaReuniao(r, agora)
            const link = linkDe(r, estado)
            const titulo = r.privado ? t('agenda.ocupado') : (r.titulo || t('agenda.semTitulo'))
            const conteudo = (
              <>
                {estado === 'agora' && <span className="w-1.5 h-1.5 rounded-full bg-ln-green shrink-0" aria-label={t('agenda.agora')} />}
                <span className="tabular text-ln-t3 shrink-0">{horario(r.inicio, locale)}</span>
                {r.privado && <Lock className="w-3 h-3 text-ln-t4 shrink-0" />}
                <span className="truncate max-w-[220px] text-ln-t1">{titulo}</span>
                <Selos r={r} t={t} claro />
                {link && r.link_meet && estado !== 'passou' && <Video className="w-3 h-3 text-ln-t4 shrink-0" />}
              </>
            )
            const dica = [
              `${horario(r.inicio, locale)} - ${horario(r.fim, locale)} · ${fmtDuracao(duracaoMin(r))}`,
              titulo,
              r.privado ? t('agenda.particular') : r.convidados ? t('agenda.convidados', { count: r.convidados }) : t('agenda.sozinho'),
              link ? (link === r.link_meet ? t('agenda.entrar') : t('agenda.abrirEvento')) : null,
            ].filter(Boolean).join('\n')
            const classe = `h-7 inline-flex items-center gap-1.5 rounded-md border px-2 text-xs whitespace-nowrap ${estado === 'agora' ? 'border-ln-green/40 bg-ln-green/5' : 'border-ln-ink/10 bg-ln-panel'} ${estado === 'passou' ? 'opacity-50' : ''}`
            return (
              <li key={r.id} className="shrink-0">
                {link ? (
                  <a href={link} target="_blank" rel="noopener noreferrer" title={dica} className={`${classe} hover:border-ln-ink/25 ${FOCO}`}>{conteudo}</a>
                ) : <span title={dica} className={classe}>{conteudo}</span>}
              </li>
            )
          })}
        </ul>
      )}
      {onAtualizar && (
        <button type="button" onClick={() => onAtualizar({ forcar: true })} className={`ml-auto shrink-0 ln-iconbtn !w-6 !h-6 ${FOCO}`} aria-label={t('agenda.atualizar')} title={t('agenda.atualizar')}>
          <RefreshCw className="w-3 h-3" />
        </button>
      )}
    </div>
  )
}

/** Bloco da daily no perfil de Colaboradores. */
export function CartaoReunioes({ reunioes, sync, agora, carregando }) {
  const { t, locale } = useI18n()
  const horas = horasDeReuniao(reunioes)
  const leitura = rodapeLeitura(sync, t, locale)
  return (
    <section className={`${CARTAO} border-t-4 border-t-rl-purple p-4 sm:p-5 min-w-0`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="grid place-items-center w-9 h-9 rounded-full border bg-rl-purple/10 border-rl-purple/20 text-rl-purple"><CalendarDays className="w-4 h-4" /></span>
          <div>
            <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-rl-purple">{t('agenda.titulo')}</p>
            <p className={`text-xs ${FRACO}`}>
              {reunioes.length ? `${t('agenda.resumo', { count: reunioes.length })} · ${t('agenda.emReunioes', { h: fmtDuracao(horas * 60) })}` : sync?.ok ? t('agenda.nenhuma') : null}
            </p>
          </div>
        </div>
        <p className={`flex items-center gap-1 text-2xs ${leitura.erro ? 'text-rl-gold' : FRACO}`} title={leitura.dica}>
          {leitura.erro && <AlertTriangle className="w-3 h-3" />}{leitura.texto}
        </p>
      </div>
      {carregando && !reunioes.length ? (
        <div className="mt-4 h-14 rounded-2xl bg-rl-surface animate-pulse" />
      ) : reunioes.length > 0 && (
        <ul className="mt-4 grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
          {reunioes.map((r) => {
            const estado = estadoDaReuniao(r, agora)
            const link = linkDe(r, estado)
            const titulo = r.privado ? t('agenda.ocupado') : (r.titulo || t('agenda.semTitulo'))
            const conteudo = (
              <>
                <span className="w-12 shrink-0 tabular-nums text-xs font-semibold leading-snug">
                  {horario(r.inicio, locale)}
                  <span className={`block font-normal text-2xs ${FRACO}`}>{fmtDuracao(duracaoMin(r))}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-13 font-medium leading-snug">
                    {r.privado && <Lock className={`w-3 h-3 shrink-0 ${FRACO}`} />}
                    <span className="truncate">{titulo}</span>
                  </span>
                  <span className={`mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-2xs ${FRACO}`}>
                    {estado === 'agora' && <span className="inline-flex items-center gap-1 font-semibold text-rl-green"><span className="w-1.5 h-1.5 rounded-full bg-rl-green" />{t('agenda.agora')}</span>}
                    {!r.privado && <span className="inline-flex items-center gap-1"><Users className="w-3 h-3" />{r.convidados ? t('agenda.convidados', { count: r.convidados }) : t('agenda.sozinho')}</span>}
                    <Selos r={r} t={t} />
                    {link === r.link_meet && link && <span className="inline-flex items-center gap-1"><Video className="w-3 h-3" />{t('agenda.entrar')}</span>}
                  </span>
                </span>
              </>
            )
            const classe = `flex items-start gap-2.5 rounded-2xl border px-3 py-2.5 transition ${LINHA} ${estado === 'passou' ? 'opacity-50' : ''} ${estado === 'agora' ? '!border-rl-green/40' : ''}`
            return (
              <li key={r.id}>
                {link ? <a href={link} target="_blank" rel="noopener noreferrer" title={r.privado ? t('agenda.particular') : undefined} className={classe}>{conteudo}</a>
                  : <div title={r.privado ? t('agenda.particular') : undefined} className={classe}>{conteudo}</div>}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** Uma linha no cartão da pessoa (visão do time): "3 reuniões · 2h15 · próxima às 14:00". */
export function ResumoReunioes({ reunioes = [], agora }) {
  const { t, locale } = useI18n()
  if (!reunioes.length) return null
  const emAndamento = reunioes.some((r) => estadoDaReuniao(r, agora) === 'agora')
  const prox = proximaReuniao(reunioes, agora)
  const final = emAndamento ? t('agenda.emAndamento') : prox ? t('agenda.proxima', { hora: horario(prox.inicio, locale) }) : t('agenda.acabaram')
  return (
    <p className={`flex items-center gap-1.5 text-xs w-full min-w-0 ${FRACO}`}>
      <CalendarDays className="w-3.5 h-3.5 shrink-0 text-rl-purple" />
      <span className="truncate">
        <span className="font-semibold tabular-nums text-rl-text">{t('agenda.resumo', { count: reunioes.length })}</span>
        {' · '}{fmtDuracao(horasDeReuniao(reunioes) * 60)}{' · '}
        <span className={emAndamento ? 'font-medium text-rl-green' : ''}>{final}</span>
      </span>
    </p>
  )
}
