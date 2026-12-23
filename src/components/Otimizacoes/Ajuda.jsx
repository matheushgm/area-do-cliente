// "Como usar": painel à direita com a explicação da tela. O tour sai daqui ou na primeira visita.
import { Compass, X } from 'lucide-react'
import { useI18n } from '../../i18n'
import Modal from '../UI/Modal'

const ABAS = ['aprovar', 'fazer', 'agente', 'historico']
const DUVIDAS = [['massa', 3], ['depois', 3], ['topo', 3], ['origem', 3], ['antigos', 3], ['lugares', 1]]
const ate = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`)

export default function Ajuda({ onClose, onTour, teclado }) {
  const { t } = useI18n()
  const a = (k) => t(`otimizacoesAjuda.${k}`)
  const H3 = 'text-sm font-bold text-rl-text'
  return (
    <Modal tipo="lado" maxWidth="lg" onClose={onClose} aria-labelledby="otm-ajuda" className="flex flex-col !overflow-hidden">
      <div className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-rl-border">
        <h2 id="otm-ajuda" className="text-xl font-bold text-rl-text">{a('titulo')}</h2>
        <button type="button" autoFocus onClick={onClose} aria-label={t('comum.fechar')} className="p-2 -mr-2 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface"><X className="w-5 h-5" /></button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-5 space-y-7 text-sm text-rl-subtle">
        <div className="space-y-4">
          <p>{a('intro')}</p>
          <button type="button" onClick={onTour} className="btn-primary"><Compass className="w-4 h-4" /> {a('fazerTour')}</button>
        </div>

        <section>
          <h3 className={H3}>{a('abas.titulo')}</h3>
          <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-3">
            {ABAS.map((id) => (
              <div key={id} className="contents">
                <dt className="font-semibold text-rl-text">{t(`otimizacoes.abas.${id}`)}</dt>
                <dd>{a(`abas.${id}`)}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section>
          <h3 className={H3}>{a('rotina.titulo')}</h3>
          <ol className="mt-3 list-decimal pl-5 space-y-2 marker:font-semibold marker:text-rl-text">
            {ate(4).map((p) => <li key={p}>{a(`rotina.${p}`)}</li>)}
          </ol>
        </section>

        <div className="border-t border-rl-border">
          {DUVIDAS.map(([id, n]) => (
            <details key={id} className="border-b border-rl-border">
              <summary className="cursor-pointer py-3 font-semibold text-rl-text hover:text-rl-purple">{a(`${id}.titulo`)}</summary>
              <div className="pb-4 space-y-2">{ate(n).map((p) => <p key={p}>{a(`${id}.${p}`)}</p>)}</div>
            </details>
          ))}
        </div>

        {teclado && (
          <section>
            <h3 className={H3}>{a('teclado.titulo')}</h3>
            <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2 items-baseline">
              {[['J / K', 'jk'], ['X', 'x'], ['A', 'a'], ['R', 'r']].map(([tecla, k]) => (
                <div key={k} className="contents">
                  <dt><kbd className="text-xs font-semibold text-rl-text border border-rl-border rounded px-1.5 py-0.5">{tecla}</kbd></dt>
                  <dd>{a(`teclado.${k}`)}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
    </Modal>
  )
}
