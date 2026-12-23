import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n'

/**
 * Indicador visual de auto-save — lê saveStatus diretamente do AppContext.
 * Não precisa de props; reflete o estado global de escrita no Supabase.
 */
export function AutoSaveIndicator() {
  const { saveStatus } = useApp()
  const { t } = useI18n()
  if (saveStatus === 'idle') return null
  return (
    <span
      className={`text-xs font-medium flex items-center gap-1.5 transition-all ${
        saveStatus === 'saved' ? 'text-rl-green' : 'text-rl-muted'
      }`}
    >
      {saveStatus === 'saving' ? (
        <>
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-rl-muted animate-pulse" />
          {t('comum.salvando')}
        </>
      ) : (
        <>
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-rl-green" />
          {t('comum.salvo')}
        </>
      )}
    </span>
  )
}
