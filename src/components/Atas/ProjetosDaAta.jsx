// Reunião que tratou de mais de um projeto (o mesmo stakeholder): a ata aparece em Reuniões de todos eles.
import { useState } from 'react'
import { FolderPlus, Loader2, X } from 'lucide-react'
import { useI18n } from '../../i18n'
import Modal from '../UI/Modal'
import EscolherClientes from './EscolherClientes'

/** principal = { id, companyName }; outros = [{ id, companyName }]. onSalvar(ids) devolve a mensagem de erro, ou nada. */
export default function ProjetosDaAta({ principal, outros, onSalvar, onFechar }) {
  const { t } = useI18n()
  const [marcados, setMarcados] = useState(outros)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState(null)
  const alternar = (p) => setMarcados((l) => (l.some((x) => x.id === p.id) ? l.filter((x) => x.id !== p.id) : [...l, p]))

  async function salvar() {
    setEnviando(true); setErro(null)
    const falha = await onSalvar(marcados.map((p) => p.id))
    if (falha) { setErro(falha); setEnviando(false) }
  }

  return (
    <Modal onClose={enviando ? () => {} : onFechar} maxWidth="lg" aria-label={t('atas.projetos.titulo')} className="space-y-4">
      <div className="flex items-center gap-2">
        <FolderPlus className="w-4 h-4 text-rl-purple" />
        <h3 className="text-base font-bold text-rl-text">{t('atas.projetos.titulo')}</h3>
        <button type="button" onClick={onFechar} disabled={enviando} className="ml-auto p-1 rounded text-rl-muted hover:text-rl-text disabled:opacity-40" aria-label={t('comum.fechar')}><X className="w-4 h-4" /></button>
      </div>
      <p className="text-sm text-rl-subtle">{t('atas.projetos.principal', { cliente: principal.companyName })}</p>
      {marcados.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {marcados.map((p) => (
            <li key={p.id}>
              <button type="button" disabled={enviando} onClick={() => alternar(p)} aria-label={t('atas.projetos.tirar', { cliente: p.companyName })} className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-rl-purple/10 text-xs font-semibold text-rl-purple hover:bg-rl-purple/20">
                {p.companyName} <X className="w-3 h-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <EscolherClientes fora={[principal.id]} selecionados={marcados.map((p) => p.id)} varios onEscolher={alternar} disabled={enviando} rotulo={t('atas.projetos.titulo')} />
      <ul className="text-xs text-rl-muted space-y-1 list-disc pl-4">
        <li>{t('atas.projetos.mesma')}</li>
        <li>{t('atas.projetos.portal', { cliente: principal.companyName })}</li>
      </ul>
      {erro && <p role="alert" className="text-sm text-rl-red">{erro}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onFechar} disabled={enviando} className="btn-secondary btn-sm">{t('comum.cancelar')}</button>
        <button type="button" onClick={salvar} disabled={enviando} className="btn-primary btn-sm">
          {enviando && <Loader2 className="w-4 h-4 animate-spin" />} {t('comum.salvar')}
        </button>
      </div>
    </Modal>
  )
}
