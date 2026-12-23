// Uma otimização aberta: o que fazer, o número contra a meta, onde está e, embaixo, a decisão.
// Serve para sugestão pendente, pedido crítico, item do agente e linha do histórico.
import { useState } from 'react'
import { CheckCircle2, ExternalLink, Loader2 } from 'lucide-react'
import { linkDaTarefa, linkSeguro, metricaPrincipal, tipoDoErro } from '../../lib/otimizacoesTela'
import { useI18n } from '../../i18n'
import Comentarios from './Comentarios'
import OpcoesTopo from './OpcoesTopo'
import { opcoesDe } from '../../lib/topoSubstituto'
import { CANAL_LABEL, fmtDataHora, diasAtras, tituloAcao } from './comum'

const COR = (bom) => (bom == null ? 'text-rl-text' : bom ? 'text-rl-green' : 'text-rl-red')

export function textoRef(m, locale) {
  if (m.refTexto) return m.refTexto
  return m.ref.toLocaleString(locale) + (m.texto.includes('%') ? '%' : '')
}

function Metrica({ m }) {
  const { t, locale } = useI18n()
  const max = Math.max(m.valor, m.ref || 0) * 1.25
  const pos = (n) => `${Math.min(100, (n / max) * 100)}%`
  const dif = m.ref ? Math.round(Math.abs(m.valor / m.ref - 1) * 100) : null
  return (
    <div data-tour="metrica" className={`grid sm:grid-cols-[auto_minmax(0,1fr)] gap-x-8 gap-y-2 items-end py-5 border-y border-rl-border ${COR(m.bom)}`}>
      <div>
        <p className="text-xs font-semibold text-rl-muted">{m.label}</p>
        <p className="text-2xl font-bold tabular-nums mt-1">{m.texto}</p>
      </div>
      {m.ref > 0 && (
        <div className="min-w-0">
          <p className="flex justify-between gap-3 text-xs font-semibold flex-wrap">
            <span>{dif === 0 ? t('otimizacoes.metrica.igual') : t(m.valor > m.ref ? 'otimizacoes.metrica.acima' : 'otimizacoes.metrica.abaixo', { pct: dif })}</span>
            <span className="text-rl-subtle">{t(`otimizacoes.metrica.${m.refTipo}`, { valor: textoRef(m, locale) })}</span>
          </p>
          <div className="relative h-2 rounded-full bg-rl-surface mt-2.5 mb-1.5" aria-hidden="true">
            <div className="absolute inset-y-0 left-0 rounded-full bg-current" style={{ width: pos(m.valor) }} />
            <div className="absolute -inset-y-1 w-0.5 bg-rl-text" style={{ left: pos(m.ref) }} />
          </div>
        </div>
      )}
    </div>
  )
}

function Onde({ c }) {
  const { t } = useI18n()
  const niveis = [['campanha', c.campanha], ['conjunto', c.conjunto], ['anuncio', c.anuncio]].filter(([, v]) => v)
  if (!niveis.length && !c.url) return null
  const nome = c.url?.includes('ads.google.com') ? 'Google Ads' : t('sugestoes.gerenciador')
  const nivel = c.adId ? 'anuncio' : c.adsetId ? 'conjunto' : c.campaignId ? 'campanha' : 'conta'
  return (
    <section>
      <h3 className="text-13 font-semibold text-rl-text mb-2">{t('sugestoes.ondeEsta')}</h3>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-13">
        {niveis.map(([n, v]) => (
          <div key={n} className="contents">
            <dt className="text-rl-muted">{t(`sugestoes.niveis.${n}`)}</dt>
            <dd className="text-rl-text font-medium [overflow-wrap:anywhere]">
              {v}
              {n === 'anuncio' && c.adId && <span className="ml-2 text-xs font-normal text-rl-muted tabular-nums" title={t('sugestoes.idAnuncioTitle')}>ID {c.adId}</span>}
            </dd>
          </div>
        ))}
        {c.cid && (
          <div className="contents">
            <dt className="text-rl-muted">CID</dt>
            <dd className="text-rl-text font-medium tabular-nums">{c.cid} <span className="font-normal text-xs text-rl-muted">{t('sugestoes.coleNoSeletor')}</span></dd>
          </div>
        )}
      </dl>
      <div className="flex flex-wrap gap-x-5 gap-y-1 mt-2.5">
        {linkSeguro(c.url) && (
          <a href={c.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-13 font-semibold text-rl-purple hover:underline"
            title={c.cid ? t('sugestoes.abrirGoogleTitle', { cid: c.cid }) : t('sugestoes.abrirTitle', { nome, nivel: t(`sugestoes.nivelLink.${nivel}`) })}>
            {t('sugestoes.abrirNo', { nome })} <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
        {linkSeguro(c.link) && (
          <a href={c.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-13 font-semibold text-rl-purple hover:underline">
            {t('sugestoes.abrirAnuncio')} <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
    </section>
  )
}

/** Cabeçalho + conteúdo, sem os botões; em painel largo, onde está, decisão e passos vão para a direita. `item` vem de separarItens ou do histórico. */
export function Corpo({ item, nome, comentarios, onComentar, onAbrirCliente, escolha, onEscolher }) {
  const { t, locale } = useI18n()
  const { s, d } = item
  const m = metricaPrincipal(s)
  const fatos = (s.evidencias || []).filter((e) => !m?.usados.includes(e.label))
  const critica = d?.critica_motivo
  const acao = s.acao && s.acao !== tituloAcao(s, t) ? s.acao : null
  const erro = ['erro', 'bloqueada'].includes(d?.execucao_status)
  const erroCru = d?.execucao_log?.erro
  const tipoErro = tipoDoErro(erroCru)
  const espera = d?.status === 'critica' ? diasAtras(d.decidida_em) : null
  return (
    <div className="grid gap-x-10 gap-y-6 [@container(min-width:60rem)]:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] [@container(min-width:60rem)]:grid-rows-[auto_1fr]">
      <div className="min-w-0 space-y-6">
        <header>
          <p className="text-13 text-rl-muted flex items-center gap-x-2 gap-y-0.5 flex-wrap mb-1.5">
            {onAbrirCliente && <button type="button" onClick={() => onAbrirCliente(item.projectId)} className="font-semibold text-rl-text hover:text-rl-purple hover:underline" title={t('otimizacoes.abrirCliente')}>{nome}</button>}
            <span>{onAbrirCliente && '· '}{CANAL_LABEL[s.canal] || s.canal}</span>
            {s.conta && (!onAbrirCliente || s.conta.toLowerCase() !== nome.toLowerCase()) && <span className="[overflow-wrap:anywhere]">· {s.conta}</span>}
            {s.prioridade === 'urgente' && <span className="font-semibold text-rl-red">· {t('otimizacoes.urgente')}</span>}
            {espera > 0 && <span>· {t('otimizacoes.esperando', { count: espera })}</span>}
          </p>
          <h2 className="text-xl font-bold text-rl-text">{tituloAcao(s, t)}</h2>
          {acao && <p className="text-sm text-rl-subtle mt-2 [overflow-wrap:anywhere]">{acao}</p>}
        </header>

        {item.vencida && <p className="rounded-xl bg-rl-gold/10 px-4 py-3 text-13 text-rl-text">{t('otimizacoes.vencidas.aviso')}</p>}
        {erro && (
          <div className="rounded-xl bg-rl-red/10 px-4 py-3 text-13 text-rl-text">
            <p className="font-semibold text-rl-red">{t('otimizacoes.errosExecucao.titulo')}</p>
            <p className="mt-0.5 [overflow-wrap:anywhere]">
              {d.execucao_status === 'bloqueada' ? t('otimizacoes.execucao.bloqueada') : tipoErro ? t(`otimizacoes.errosExecucao.${tipoErro}`) : erroCru || t('otimizacoes.execucao.erro')}
            </p>
            {tipoErro && (
              <details className="mt-1.5 text-xs text-rl-muted">
                <summary className="cursor-pointer">{t('otimizacoes.errosExecucao.original')}</summary>
                <p className="mt-1 [overflow-wrap:anywhere]">{erroCru}</p>
              </details>
            )}
          </div>
        )}

        {m && item.grupo !== 'gravar' && <Metrica m={m} />}

        {opcoesDe(d).length > 0 && (d.status === 'critica' || d.payload.substituto_escolhido) && <OpcoesTopo d={d} escolha={escolha} onEscolher={d.status === 'critica' ? onEscolher : null} />}

        {(critica || s.contexto) && (
          <section>
            <h3 className="text-13 font-semibold text-rl-text mb-1">{critica ? t('otimizacoes.recomendacao', { data: fmtDataHora(d.decidida_em, locale) }) : t('otimizacoes.porque')}</h3>
            <p className="text-sm text-rl-subtle [overflow-wrap:anywhere]">{critica || s.contexto}</p>
          </section>
        )}
        {fatos.length > 0 && (
          <dl className="flex flex-wrap gap-x-8 gap-y-3">
            {fatos.map((e) => (
              <div key={e.label} className="min-w-0">
                <dt className="text-xs text-rl-muted">{e.label}</dt>
                <dd className="text-sm font-semibold text-rl-text tabular-nums [overflow-wrap:anywhere]">{e.valor}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <div className="min-w-0 space-y-6 [@container(min-width:60rem)]:row-span-2 [@container(min-width:60rem)]:border-l [@container(min-width:60rem)]:border-rl-border [@container(min-width:60rem)]:pl-10">
        {s.caminho && <Onde c={s.caminho} />}

        {d && d.status !== 'critica' && (
          <section className="text-13 text-rl-subtle space-y-1">
            <h3 className="font-semibold text-rl-text">{t('otimizacoes.decisao.titulo')}</h3>
            <p>{t(`otimizacoes.status.${d.status}`)} · {fmtDataHora(d.decidida_em || d.created_at, locale)}{d.decidida_por ? ` · ${d.decidida_por}` : ''}</p>
            {d.motivo && <p className="[overflow-wrap:anywhere]">{t('otimizacoes.historico.motivo')} {d.motivo}</p>}
            {d.aprovada_por && <p>{t(d.status === 'recusada' ? 'otimizacoes.historico.reprovadaPor' : 'otimizacoes.historico.aprovadaPor', { nome: d.aprovada_por })}{d.aprovada_em ? ` · ${fmtDataHora(d.aprovada_em, locale)}` : ''}</p>}
            {d.execucao_status === 'executada' && <p className="text-rl-green flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> {t('otimizacoes.execucao.executada')} · {fmtDataHora(d.executada_em, locale)}</p>}
            {d.execucao_log?.erro_tarefa && !linkDaTarefa(d) && <p className="text-rl-red [overflow-wrap:anywhere]">{t('otimizacoes.historico.semTarefa')}: {d.execucao_log.erro_tarefa}</p>}
            {linkDaTarefa(d) && <a href={linkDaTarefa(d)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-rl-purple hover:underline">{t('otimizacoes.abrirAtividade')} <ExternalLink className="w-3.5 h-3.5" /></a>}
          </section>
        )}

        {(s.passos?.length > 0 || s.regra || (critica && s.contexto)) && (
          <details className="text-13 text-rl-subtle">
            <summary className="cursor-pointer font-semibold text-rl-text">{t('otimizacoes.passosERegra')}</summary>
            <div className="mt-2 space-y-2 [overflow-wrap:anywhere]">
              {critica && s.contexto && <p>{s.contexto}</p>}
              {s.passos?.length > 0 && <ol className="list-decimal pl-5 space-y-1">{s.passos.map((p, i) => <li key={i}>{p}</li>)}</ol>}
              {s.regra && <p className="text-rl-muted">{t('sugestoes.regra', { regra: s.regra })}</p>}
            </div>
          </details>
        )}
      </div>

      <Comentarios key={item.id} itens={comentarios} onEnviar={(texto) => onComentar(item.projectId, s.chave, texto)} />
    </div>
  )
}

/**
 * Barra de decisão. `acoes` = { sim?: { label, onClick }, nao?: { label, onClick(motivo), pedeMotivo }, dica }
 * Use `key={item.id}` no uso, para o motivo em digitação não passar para o próximo item.
 */
export function BarraDecisao({ acoes, ocupado, recusando, setRecusando }) {
  const { t } = useI18n()
  const [motivo, setMotivo] = useState('')
  const { sim, nao, dica } = acoes
  if (recusando) {
    return (
      <form className="space-y-2.5" onSubmit={(e) => { e.preventDefault(); if (motivo.trim() && !ocupado) nao.onClick(motivo.trim()) }}>
        <label className="block text-13 font-semibold text-rl-text">
          {t('otimizacoes.motivo.pergunta')}
          <textarea
            value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} autoFocus
            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setRecusando(false) } }}
            placeholder={t('otimizacoes.motivo.placeholder')} className="input-field !py-2 !px-3 mt-1.5 resize-y font-normal"
          />
        </label>
        <div className="flex gap-2">
          <button type="submit" disabled={!motivo.trim() || ocupado} className="btn-danger">{ocupado && <Loader2 className="w-4 h-4 animate-spin" />} {nao.label}</button>
          <button type="button" onClick={() => setRecusando(false)} className="btn-ghost">{t('comum.cancelar')}</button>
        </div>
      </form>
    )
  }
  const tecla = (k) => <kbd className="hidden lg:inline text-2xs font-semibold border border-current rounded px-1 opacity-60">{k}</kbd>
  return (
    <div className="flex items-center gap-2 flex-wrap">
      {sim && <button type="button" onClick={() => sim.onClick()} disabled={ocupado} className="btn-primary flex-1 sm:flex-none">{ocupado && <Loader2 className="w-4 h-4 animate-spin" />} {sim.label} {tecla('A')}</button>}
      {nao && <button type="button" onClick={() => (nao.pedeMotivo ? setRecusando(true) : nao.onClick())} disabled={ocupado} className="btn-secondary flex-1 sm:flex-none">{nao.label} {tecla('R')}</button>}
      {dica && <p className="text-xs text-rl-muted basis-full sm:basis-0 sm:flex-1 sm:text-right">{dica}</p>}
    </div>
  )
}
