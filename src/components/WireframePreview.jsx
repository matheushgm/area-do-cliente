// Modelo padrão de landing page em tela cheia. Usado no Banco de LPs e no link público dele.
import { X } from 'lucide-react'
import Modal from './UI/Modal'
import { useI18n } from '../i18n'

export default function WireframePreview({ wireframe, onClose }) {
  const { t } = useI18n()
  const Component = wireframe.Component
  return (
    <Modal tipo="visor" onClose={onClose} aria-label={wireframe.label} className="overflow-y-auto">
      <div className="min-h-full py-8 px-4 flex justify-center">
        <div className="w-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-lg font-bold text-white">{wireframe.label}</h3>
              <p className="text-xs text-white/60 mt-0.5">{t('bancoLps.modeloPadraoSub')}</p>
            </div>
            <button type="button" onClick={onClose} className="p-2 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors" aria-label={t('comum.fechar')}>
              <X className="w-5 h-5" />
            </button>
          </div>
          <Component content={wireframe.emptyContent || {}} />
        </div>
      </div>
    </Modal>
  )
}
