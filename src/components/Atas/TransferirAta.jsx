// Ata no cliente errado → outro cliente, de qualquer squad (a lista vem da API).
import { useState } from 'react'
import { ArrowRightLeft, Loader2, X } from 'lucide-react'
import { useI18n } from '../../i18n'
import Modal from '../UI/Modal'
import EscolherClientes from './EscolherClientes'

/**
 * onTransferir(cliente) devolve a mensagem de erro, ou nada se deu certo. tarefasCriadas = quantas já estão no
 * VertaTask. temAcesso(id) = a pessoa continua vendo a ata naquele cliente.
 */
export default function TransferirAta({ projeto, temAcesso, tarefasCriadas, onTransferir, onFechar }) {
  const { t } = useI18n()
  const [destino, setDestino] = useState(null)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState(null)

  async function transferir() {
    setEnviando(true); setErro(null)
    const falha = await onTransferir(destino)
    if (falha) { setErro(falha); setEnviando(false) }
  }

  return (
    <Modal onClose={enviando ? () => {} : onFechar} maxWidth="lg" aria-label={t('atas.transferir.titulo')} className="space-y-4">
      <div className="flex items-center gap-2">
        <ArrowRightLeft className="w-4 h-4 text-rl-purple" />
        <h3 className="text-base font-bold text-rl-text">{t('atas.transferir.titulo')}</h3>
        <button type="button" onClick={onFechar} disabled={enviando} className="ml-auto p-1 rounded text-rl-muted hover:text-rl-text disabled:opacity-40" aria-label={t('comum.fechar')}><X className="w-4 h-4" /></button>
      </div>
      <p className="text-sm text-rl-subtle">{t('atas.transferir.hoje', { cliente: projeto.companyName })}</p>
      <EscolherClientes fora={[projeto.id]} selecionados={destino ? [destino.id] : []} onEscolher={setDestino} disabled={enviando} rotulo={t('atas.transferir.titulo')} />
      <ul className="text-xs text-rl-muted space-y-1 list-disc pl-4">
        <li>{t('atas.transferir.leva')}</li>
        <li>{t('atas.transferir.acesso')}</li>
        {destino && !temAcesso(destino.id) && <li className="text-rl-text font-semibold">{t('atas.transferir.semAcesso', { cliente: destino.companyName })}</li>}
        {tarefasCriadas > 0 && <li className="text-rl-text font-semibold">{t('atas.transferir.tarefas', { count: tarefasCriadas, cliente: projeto.companyName })}</li>}
      </ul>
      {erro && <p role="alert" className="text-sm text-rl-red">{erro}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onFechar} disabled={enviando} className="btn-secondary btn-sm">{t('comum.cancelar')}</button>
        <button type="button" onClick={transferir} disabled={!destino || enviando} className="btn-primary btn-sm min-w-0">
          {enviando && <Loader2 className="w-4 h-4 animate-spin" />}
          <span className="truncate">{destino ? t('atas.transferir.para', { cliente: destino.companyName }) : t('atas.transferir.acao')}</span>
        </button>
      </div>
    </Modal>
  )
}
