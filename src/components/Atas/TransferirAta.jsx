// Ata no cliente errado → outro cliente, de qualquer squad (a lista vem da API).
import { useEffect, useState } from 'react'
import { ArrowRightLeft, Check, Loader2, Search, X } from 'lucide-react'
import { apiFetch } from '../../lib/api'
import { semAcento } from '../../lib/buscaRelacao'
import { useI18n } from '../../i18n'
import Modal from '../UI/Modal'

/**
 * onTransferir(cliente) devolve a mensagem de erro, ou nada se deu certo. tarefasCriadas = quantas já estão no
 * VertaTask. temAcesso(id) = a pessoa continua vendo a ata naquele cliente.
 */
export default function TransferirAta({ projeto, temAcesso, tarefasCriadas, onTransferir, onFechar }) {
  const { t } = useI18n()
  const [busca, setBusca] = useState('')
  const [destino, setDestino] = useState(null)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState(null)

  const [clientes, setClientes] = useState(null)

  useEffect(() => {
    let vivo = true
    apiFetch('/api/ata-ia', { body: { action: 'clientes' } })
      .then((r) => { if (vivo) setClientes(r.clientes) })
      .catch((e) => { if (vivo) { setClientes([]); setErro(e.message) } })
    return () => { vivo = false }
  }, [])
  const achadas = (clientes || []).filter((p) => p.id !== projeto.id && semAcento(p.companyName).includes(semAcento(busca.trim())))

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
      <div className="relative">
        <Search className="w-4 h-4 text-rl-muted absolute left-3 top-1/2 -translate-y-1/2" />
        <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} disabled={enviando} placeholder={t('atas.transferir.buscar')} aria-label={t('atas.transferir.buscar')} className="input-field w-full !pl-9" />
      </div>
      <div className="max-h-56 overflow-y-auto rounded-lg border border-rl-border" role="listbox" aria-label={t('atas.transferir.titulo')}>
        {achadas.map((p) => (
          <button
            key={p.id} type="button" role="option" aria-selected={destino?.id === p.id} disabled={enviando} onClick={() => setDestino(p)}
            className={`w-full flex items-center gap-2 px-3 py-2 text-left text-sm text-rl-text hover:bg-rl-surface ${destino?.id === p.id ? 'bg-rl-purple/10 font-semibold' : ''}`}
          >
            <span className="flex-1 min-w-0 truncate">{p.companyName}</span>
            {destino?.id === p.id && <Check className="w-4 h-4 text-rl-purple shrink-0" />}
          </button>
        ))}
        {!clientes && <p className="px-3 py-4 text-center"><Loader2 className="w-4 h-4 animate-spin inline text-rl-muted" /></p>}
        {clientes && !achadas.length && <p className="px-3 py-4 text-sm text-rl-muted text-center">{t('atas.transferir.nenhum')}</p>}
      </div>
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
