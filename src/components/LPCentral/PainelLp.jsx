// Painel lateral de uma landing page da Central: tráfego por canal, cadastro editável
// no lugar (cada campo grava ao sair dele) e a aprovação do cliente.
import { X, ExternalLink, Trash2 } from 'lucide-react'
import Modal from '../UI/Modal'
import Field from '../UI/Field'
import { AprovacaoStatus } from './LPCentralModal'
import { FUNNELS } from '../Kickoff/KickoffFunnelRecommendations'
import { LP_STATUS_OPTIONS, LP_DEFAULT_STATUS, fmtDataLp, nomeDaLinha, taxaDe } from './lpCentralData'
import { FASES_LP, DIAS_JANELA, linkSeguro } from '../../lib/lpsTrafego'
import { fmtCurrency, fmtNum } from '../../lib/utils'
import { useI18n } from '../../i18n'

const CANAIS = [['meta', 'Meta Ads'], ['google', 'Google Ads']] // nome de produto, não se traduz

export default function PainelLp({ linha, onClose, onSalvar, onTirar }) {
  const { t, locale } = useI18n()
  const { lp, trafego: tr, etapa } = linha
  const fase = FASES_LP.find((f) => f.etapas.some((e) => e.id === etapa))

  return (
    <Modal onClose={onClose} tipo="lado" maxWidth="xl" aria-label={nomeDaLinha(linha)} className="flex flex-col">
      <header className="px-6 pt-5 pb-4 border-b border-rl-border space-y-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-rl-purple/10 text-rl-purple">
            {t(`lpCentral.fluxo.fase.${fase.id}`)} · {t(`lpCentral.fluxo.etapa.${etapa}`)}
          </span>
          <button type="button" onClick={onClose} className="btn-ghost btn-sm ml-auto" aria-label={t('comum.fechar')}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <Field label={t('lpCentral.modal.nome')} id="lp-nome">
          <Texto id="lp-nome" valor={lp?.nome ?? nomeDaLinha(linha)} onSalvar={(nome) => onSalvar({ nome })} maxLength={120} />
        </Field>
        <Field label={t('lpCentral.modal.link')} id="lp-link">
          <div className="flex gap-2">
            <Texto id="lp-link" valor={linha.url} onSalvar={(url) => onSalvar({ url })} placeholder="https://..." />
            {linkSeguro(linha.url) && (
              <a href={linkSeguro(linha.url)} target="_blank" rel="noreferrer" className="btn-secondary" aria-label={t('lpCentral.modal.abrirNovaAba')} title={t('lpCentral.modal.abrirNovaAba')}>
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        </Field>
        {!lp && <p className="text-xs text-rl-muted">{t('lpCentral.painel.detectada')}</p>}
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
        <section>
          <h3 className="text-xs font-bold uppercase tracking-wide text-rl-muted mb-2">{t('lpCentral.painel.trafego', { dias: DIAS_JANELA })}</h3>
          {!tr ? <p className="text-sm text-rl-muted">{t('lpCentral.painel.semTrafego')}</p> : (
            <>
              <div className="overflow-x-auto rounded-lg border border-rl-border">
                <table className="w-full text-xs tabular-nums">
                  <thead>
                    <tr className="text-left text-rl-muted bg-rl-surface/60">
                      {['canal', 'gasto', 'cliques', 'visitas', 'conversoes', 'taxa', 'anuncios'].map((c) => (
                        <th key={c} className="font-semibold px-2 py-2">{t(`lpCentral.painel.col.${c}`)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {CANAIS.filter(([id]) => tr.canais[id]).map(([id, nome]) => {
                      const c = tr.canais[id]
                      return (
                        <tr key={id} className="border-t border-rl-border/60 text-rl-text">
                          <td className="px-2 py-2 font-semibold whitespace-nowrap">{nome}</td>
                          <td className="px-2 py-2">{fmtCurrency(c.gasto)}</td>
                          <td className="px-2 py-2">{fmtNum(c.cliques)}</td>
                          <td className="px-2 py-2">{id === 'meta' ? fmtNum(c.visitas) : '—'}</td>
                          <td className="px-2 py-2">{fmtNum(c.conv)}</td>
                          <td className="px-2 py-2">{taxaDe(c, locale)}</td>
                          <td className="px-2 py-2">{id === 'meta' ? fmtNum(c.anuncios) : '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-rl-muted mt-2">{t('lpCentral.painel.periodo', { de: fmtDataLp(tr.primeiro), ate: fmtDataLp(tr.ultimo) })}</p>
            </>
          )}
        </section>

        <section className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-rl-muted">{t('lpCentral.painel.detalhes')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t('lpCentral.modal.funil')} id="lp-funil">
              <select id="lp-funil" value={lp?.funilId || ''} onChange={(e) => onSalvar({ funilId: e.target.value })} className="input-field w-full">
                <option value="">{t('lpCentral.modal.escolhaFunil')}</option>
                {FUNNELS.map((f) => <option key={f.id} value={f.id}>{f.icon}  {f.label}</option>)}
              </select>
            </Field>
            <Field label={t('lpCentral.modal.statusLp')} id="lp-status" hint={tr ? t('lpCentral.painel.statusDica') : undefined}>
              <select id="lp-status" value={lp?.status || (tr ? 'no_ar' : LP_DEFAULT_STATUS)} onChange={(e) => onSalvar({ status: e.target.value })} className="input-field w-full">
                {LP_STATUS_OPTIONS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </Field>
          </div>
          <Field label={t('lpCentral.modal.observacao')} id="lp-obs">
            <Texto id="lp-obs" multilinha valor={lp?.observacao || ''} onSalvar={(observacao) => onSalvar({ observacao })} placeholder={t('lpCentral.modal.observacaoPlaceholder')} />
          </Field>
        </section>

        <section className="pt-1">
          <AprovacaoStatus
            aprovacao={lp?.aprovacao}
            onEnviar={() => onSalvar({ aprovacao: { status: 'pendente', enviadoEm: new Date().toISOString() } })}
          />
        </section>
      </div>

      {lp && (
        <footer className="px-6 py-3 border-t border-rl-border">
          <button type="button" onClick={onTirar} className="btn-ghost btn-sm hover:text-rl-red">
            <Trash2 className="w-3.5 h-3.5" /> {t('lpCentral.painel.tirar')}
          </button>
        </footer>
      )}
    </Modal>
  )
}

// Campo de texto que grava ao sair dele (Enter também, no de uma linha). `key` = o valor gravado: mudou fora, o campo recomeça.
function Texto({ valor, onSalvar, multilinha = false, ...props }) {
  const Tag = multilinha ? 'textarea' : 'input'
  return (
    <Tag
      {...props}
      key={valor}
      defaultValue={valor || ''}
      rows={multilinha ? 3 : undefined}
      onBlur={(e) => { const v = e.target.value.trim(); if (v !== (valor || '').trim()) onSalvar(v) }}
      onKeyDown={(e) => { if (!multilinha && e.key === 'Enter') e.currentTarget.blur() }}
      className={`input-field w-full ${multilinha ? 'resize-none' : ''}`}
    />
  )
}
