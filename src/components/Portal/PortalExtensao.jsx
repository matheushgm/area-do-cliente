// Módulo `extensao` do portal: baixar a extensão do Chrome das calls de vendas (zip para o modo
// desenvolvedor, D16) e entrar nela com o link deste portal e a mesma senha da chave (api/ext.js,
// Fase 4 do plano; o token `vtx_` foi aposentado em 11/12/2026).
import { useState } from 'react'
import { Check, Copy, Download, KeyRound } from 'lucide-react'
import { VERSAO_EXTENSAO, ZIP_EXTENSAO } from '../../lib/extensao'
import { Section } from './PortalUI'
import { useI18n } from '../../i18n'

export default function PortalExtensao({ projectId }) {
  const { t } = useI18n()
  const [copiado, setCopiado] = useState(false)
  const link = `${window.location.origin}/portal/${projectId}`

  const copiar = async () => {
    try { await navigator.clipboard.writeText(link); setCopiado(true) } catch { /* sem permissão: o texto está selecionável */ }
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

      <Section title={t('portalExtensao.entrar')} subtitle={t('portalExtensao.entrarDica')}>
        <div className="space-y-3">
          <div className="flex gap-2 items-stretch">
            <code className="flex-1 min-w-0 break-all text-xs bg-rl-surface rounded-lg px-2 py-1.5 select-all">{link}</code>
            <button type="button" onClick={copiar} className="btn-secondary text-xs inline-flex items-center gap-1 shrink-0">
              {copiado ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copiado ? t('portalExtensao.copiado') : t('portalExtensao.copiarLink')}
            </button>
          </div>
          <p className="text-sm text-rl-text inline-flex items-start gap-1.5">
            <KeyRound className="w-4 h-4 text-rl-muted shrink-0 mt-0.5" /> {t('portalExtensao.senha')}
          </p>
        </div>
      </Section>
    </div>
  )
}
