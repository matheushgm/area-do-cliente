// Módulo `extensao` do portal: baixar a extensão do Chrome das calls de vendas (zip para o modo
// desenvolvedor, D16) e gerar o token que o vendedor cola nela (api/ext.js, Fase 4 do plano).
import { useEffect, useState } from 'react'
import { Check, Copy, Download, KeyRound, Loader2 } from 'lucide-react'
import { portalExtensao } from '../../lib/portal'
import { VERSAO_EXTENSAO, ZIP_EXTENSAO } from '../../lib/extensao'
import { Section } from './PortalUI'
import { useI18n } from '../../i18n'

export default function PortalExtensao({ projectId, token }) {
  const { t, locale } = useI18n()
  const [status, setStatus] = useState(null) // { temToken, em }
  const [novo, setNovo] = useState(null) // token recém-gerado (só aparece uma vez)
  const [confirmar, setConfirmar] = useState(null) // 'gerar' | 'revogar'
  const [ocupado, setOcupado] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const [erro, setErro] = useState(null)

  useEffect(() => {
    portalExtensao(projectId, token, 'token_status').then(setStatus).catch((e) => setErro(e.message))
  }, [projectId, token])

  const agir = async (acao) => {
    setOcupado(true); setErro(null); setConfirmar(null)
    try {
      if (acao === 'gerar') {
        const r = await portalExtensao(projectId, token, 'token_gerar')
        setNovo(r.token); setCopiado(false)
        setStatus({ temToken: true, em: new Date().toISOString() })
      } else {
        await portalExtensao(projectId, token, 'token_revogar')
        setNovo(null); setStatus({ temToken: false, em: null })
      }
    } catch (e) { setErro(e.message) } finally { setOcupado(false) }
  }

  const copiar = async () => {
    try { await navigator.clipboard.writeText(novo); setCopiado(true) } catch { /* sem permissão: o texto está selecionável */ }
  }

  return (
    <div className="space-y-4">
      <Section title={t('portalExtensao.instalar')} subtitle={t('portalExtensao.oQueFaz')}>
        <div className="flex items-center gap-3 flex-wrap mb-4">
          <a href={ZIP_EXTENSAO} download className="btn-primary text-sm inline-flex items-center gap-1.5">
            <Download className="w-4 h-4" /> {t('portalExtensao.baixar')}
          </a>
          <span className="text-xs text-rl-muted">{t('portalExtensao.versao', { versao: VERSAO_EXTENSAO })}</span>
        </div>
        <ol className="list-decimal pl-5 space-y-1.5 text-sm text-rl-text">
          {[1, 2, 3, 4, 5].map((n) => <li key={n}>{t(`portalExtensao.passos.p${n}`)}</li>)}
        </ol>
        <p className="text-xs text-rl-muted mt-3">{t('portalExtensao.atualizar')}</p>
      </Section>

      <Section title={t('portalExtensao.token')} subtitle={t('portalExtensao.tokenDica')}>
        {!status && !erro && <Loader2 className="w-4 h-4 animate-spin text-rl-muted" />}
        {status && (
          <div className="space-y-3">
            <p className="text-sm text-rl-text inline-flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-rl-muted" />
              {status.temToken
                ? t('portalExtensao.tokenAtivo', { data: new Date(status.em).toLocaleDateString(locale) })
                : t('portalExtensao.semToken')}
            </p>

            {novo && (
              <div className="rounded-xl border border-rl-cyan/40 bg-rl-cyan/5 p-3 space-y-2">
                <p className="text-xs font-semibold text-rl-text">{t('portalExtensao.copieAgora')}</p>
                <div className="flex gap-2 items-stretch">
                  <code className="flex-1 min-w-0 break-all text-xs bg-rl-surface rounded-lg px-2 py-1.5 select-all">{novo}</code>
                  <button type="button" onClick={copiar} className="btn-secondary text-xs inline-flex items-center gap-1 shrink-0">
                    {copiado ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copiado ? t('portalExtensao.copiado') : t('portalExtensao.copiar')}
                  </button>
                </div>
              </div>
            )}

            {confirmar ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 space-y-2">
                <p className="text-sm text-rl-text">{confirmar === 'gerar' ? t('portalExtensao.confirmarGerar') : t('portalExtensao.confirmarRevogar')}</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => agir(confirmar)} className="btn-primary text-xs">{confirmar === 'gerar' ? t('portalExtensao.gerarOutro') : t('portalExtensao.revogar')}</button>
                  <button type="button" onClick={() => setConfirmar(null)} className="btn-secondary text-xs">{t('comum.cancelar')}</button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2 flex-wrap">
                <button type="button" disabled={ocupado} onClick={() => (status.temToken ? setConfirmar('gerar') : agir('gerar'))} className="btn-primary text-sm inline-flex items-center gap-1.5">
                  {ocupado && <Loader2 className="w-4 h-4 animate-spin" />} {status.temToken ? t('portalExtensao.gerarOutro') : t('portalExtensao.gerar')}
                </button>
                {status.temToken && (
                  <button type="button" disabled={ocupado} onClick={() => setConfirmar('revogar')} className="btn-secondary text-sm">{t('portalExtensao.revogar')}</button>
                )}
              </div>
            )}
          </div>
        )}
        {erro && <p className="text-sm text-red-500 mt-2">{erro}</p>}
      </Section>
    </div>
  )
}
