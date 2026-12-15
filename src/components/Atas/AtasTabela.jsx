// Lista das atas do cliente em tabela, da mais recente para a mais antiga. Clicar na linha abre a ata.
import { FileText, Sparkles, Trash2, Video } from 'lucide-react'
import Pill from '../UI/Pill'
import { fmtDate } from '../../lib/utils'
import { useI18n } from '../../i18n'

const nomes = (attendees) => (Array.isArray(attendees) ? attendees : []).map((a) => (typeof a === 'string' ? a : a?.name)).filter(Boolean).join(', ')

export default function AtasTabela({ atas, onAbrir, onExcluir }) {
  const { t } = useI18n()
  const linhas = [...atas].sort((a, b) => (b.meeting_date || '').localeCompare(a.meeting_date || '') || (b.created_at || '').localeCompare(a.created_at || ''))
  return (
    <div className="glass-card overflow-x-auto">
      <table className="w-full text-13 min-w-[760px]">
        <thead>
          <tr className="text-2xs uppercase tracking-wide text-rl-muted border-b border-rl-border">
            <th className="text-left font-semibold px-4 py-3">{t('atas.tabela.data')}</th>
            <th className="text-left font-semibold px-2 py-3">{t('atas.tabela.reuniao')}</th>
            <th className="text-left font-semibold px-2 py-3">{t('atas.participantes')}</th>
            <th className="text-left font-semibold px-2 py-3">{t('atas.tabela.links')}</th>
            <th className="text-left font-semibold px-2 py-3 whitespace-nowrap">{t('atas.tabela.tarefas')}</th>
            <th className="px-4 py-3"><span className="sr-only">{t('comum.excluir')}</span></th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((m) => {
            const passos = Array.isArray(m.next_actions) ? m.next_actions : []
            const aprovadas = passos.filter((a) => a.tarefa_id).length
            const participantes = nomes(m.attendees)
            const documento = m.ia?.documentos?.find((d) => d.tipo !== 'gravacao')
            return (
              <tr key={m.id} onClick={() => onAbrir(m)} className="border-b border-rl-border/50 last:border-0 cursor-pointer hover:bg-rl-surface/60 transition-colors">
                <td className="px-4 py-3 whitespace-nowrap tabular-nums text-rl-subtle">{fmtDate(m.meeting_date)}</td>
                <td className="px-2 py-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button type="button" className="font-semibold text-rl-text text-left hover:text-rl-purple">{m.title || t('atas.semTitulo')}</button>
                    {m.status === 'rascunho' && <Pill cor="purple"><Sparkles className="w-3 h-3" /> {t('atas.ia.selo')}</Pill>}
                  </div>
                </td>
                <td className="px-2 py-3 text-rl-subtle max-w-[220px] truncate" title={participantes}>{participantes || '—'}</td>
                <td className="px-2 py-3" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center gap-1">
                    {m.recording_url && (
                      <a href={m.recording_url} target="_blank" rel="noopener noreferrer" title={t('atas.acessarGravacao')} aria-label={t('atas.acessarGravacao')} className="p-1 rounded text-rl-cyan hover:bg-rl-surface">
                        <Video className="w-4 h-4" />
                      </a>
                    )}
                    {documento && (
                      <a href={documento.url} target="_blank" rel="noopener noreferrer" title={t(`atas.ia.documentos.${documento.tipo}`)} aria-label={t(`atas.ia.documentos.${documento.tipo}`)} className="p-1 rounded text-rl-cyan hover:bg-rl-surface">
                        <FileText className="w-4 h-4" />
                      </a>
                    )}
                    {!m.recording_url && !documento && <span className="text-rl-muted">—</span>}
                  </div>
                </td>
                <td className="px-2 py-3 tabular-nums text-rl-subtle">{passos.length ? t('atas.tabela.aprovadas', { n: aprovadas, total: passos.length }) : '—'}</td>
                <td className="px-4 py-3 text-right">
                  <button type="button" onClick={(e) => { e.stopPropagation(); onExcluir(m) }} aria-label={t('atas.excluirAta')} title={t('atas.excluirAta')} className="p-1.5 rounded-lg text-rl-muted hover:text-rl-red hover:bg-rl-red/10 transition">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
