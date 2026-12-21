// Tom de voz e regras da marca do cliente (projects_v2.regras_marca).
// O texto entra no topo do contexto de toda geração de IA (buildContext.js) e
// vence a metodologia: palavra proibida, público fora e jeito de chamar o
// atendimento ficam aqui, para a reclamação de um cliente não se repetir na
// próxima leva.
import { useState } from 'react'
import { ShieldCheck, Pencil } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useI18n } from '../../i18n'
import { ObservacoesEditor, ObservacoesLeitura } from '../UI/ObservacoesCampo'

export default function RegrasMarcaCard({ project }) {
  const { updateProject } = useApp()
  const { t } = useI18n()
  const salvo = project.regrasMarca || ''
  const [editando, setEditando] = useState(false)
  const [rascunho, setRascunho] = useState(salvo)

  const abrir = () => { setRascunho(salvo); setEditando(true) }
  const salvar = () => {
    updateProject(project.id, { regrasMarca: rascunho.trim() })
    setEditando(false)
  }

  return (
    <div className="glass-card p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-rl-purple mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-rl-text">{t('criativos.regrasMarca.titulo')}</p>
            <p className="text-2xs text-rl-muted">{t('criativos.regrasMarca.subtitulo')}</p>
          </div>
        </div>
        {!editando && (
          <button onClick={abrir} className="btn-soft btn-sm shrink-0">
            <Pencil className="w-3.5 h-3.5" /> {salvo ? t('criativos.regrasMarca.editar') : t('criativos.regrasMarca.preencher')}
          </button>
        )}
      </div>

      {editando ? (
        <div className="space-y-2">
          <ObservacoesEditor
            value={rascunho}
            onChange={(e) => setRascunho(e.target.value)}
            rows={8}
            titulo={t('criativos.regrasMarca.titulo')}
            placeholder={t('criativos.regrasMarca.placeholder')}
          />
          <div className="flex justify-end gap-2">
            <button onClick={() => setEditando(false)} className="btn-soft btn-sm">{t('criativos.regrasMarca.cancelar')}</button>
            <button onClick={salvar} className="btn-primary btn-sm">{t('criativos.regrasMarca.salvar')}</button>
          </div>
        </div>
      ) : salvo ? (
        <ObservacoesLeitura texto={salvo} titulo={t('criativos.regrasMarca.titulo')} />
      ) : (
        <p className="text-xs text-rl-muted">{t('criativos.regrasMarca.vazio')}</p>
      )}
    </div>
  )
}
