// Lista de clientes com busca, de qualquer squad (vem da API: a RLS esconderia os outros). Usada para transferir a
// ata e para ligar a ata a mais projetos. fora = ids que não aparecem; selecionados = ids marcados.
import { useEffect, useState } from 'react'
import { Check, Loader2, Search } from 'lucide-react'
import { apiFetch } from '../../lib/api'
import { semAcento } from '../../lib/buscaRelacao'
import { useI18n } from '../../i18n'

export default function EscolherClientes({ fora, selecionados, varios = false, onEscolher, disabled, rotulo }) {
  const { t } = useI18n()
  const [busca, setBusca] = useState('')
  const [clientes, setClientes] = useState(null)
  const [erro, setErro] = useState(null)

  useEffect(() => {
    let vivo = true
    apiFetch('/api/ata-ia', { body: { action: 'clientes' } })
      .then((r) => { if (vivo) setClientes(r.clientes) })
      .catch((e) => { if (vivo) { setClientes([]); setErro(e.message) } })
    return () => { vivo = false }
  }, [])
  const achados = (clientes || []).filter((p) => !fora.includes(p.id) && semAcento(p.companyName).includes(semAcento(busca.trim())))

  return (
    <>
      <div className="relative">
        <Search className="w-4 h-4 text-rl-muted absolute left-3 top-1/2 -translate-y-1/2" />
        <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} disabled={disabled} placeholder={t('atas.transferir.buscar')} aria-label={t('atas.transferir.buscar')} className="input-field w-full !pl-9" />
      </div>
      <div className="max-h-56 overflow-y-auto rounded-lg border border-rl-border" role="listbox" aria-multiselectable={varios} aria-label={rotulo}>
        {achados.map((p) => {
          const marcado = selecionados.includes(p.id)
          return (
            <button
              key={p.id} type="button" role="option" aria-selected={marcado} disabled={disabled} onClick={() => onEscolher(p)}
              className={`w-full flex items-center gap-2 px-3 py-2 text-left text-sm text-rl-text hover:bg-rl-surface ${marcado ? 'bg-rl-purple/10 font-semibold' : ''}`}
            >
              <span className="flex-1 min-w-0 truncate">{p.companyName}</span>
              {marcado && <Check className="w-4 h-4 text-rl-purple shrink-0" />}
            </button>
          )
        })}
        {!clientes && <p className="px-3 py-4 text-center"><Loader2 className="w-4 h-4 animate-spin inline text-rl-muted" /></p>}
        {clientes && !erro && !achados.length && <p className="px-3 py-4 text-sm text-rl-muted text-center">{t('atas.transferir.nenhum')}</p>}
        {erro && <p role="alert" className="px-3 py-4 text-sm text-rl-red text-center">{erro}</p>}
      </div>
    </>
  )
}
