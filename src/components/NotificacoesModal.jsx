// Preferências de notificação da pessoa (menu do avatar → Notificações). As notificações chegam como
// mensagem direta do app VertaTask no Google Chat (api/_notificacoes_chat.js, migration 156); aqui a
// pessoa escolhe quais tipos recebe. Grava em profiles.notificacoes; chave ausente = ligado.
import { useEffect, useState } from 'react'
import { Bell, AtSign, MessageSquare, UserPlus, Megaphone, AlertTriangle } from 'lucide-react'
import Modal from './UI/Modal'
import { supabase } from '../lib/supabase'
import { useI18n } from '../i18n'

const TIPOS = [
  { id: 'tarefa_mencao', Icon: AtSign },
  { id: 'tarefa_comentario', Icon: MessageSquare },
  { id: 'tarefa_atribuida', Icon: UserPlus },
  { id: 'otimizacao_campanha', Icon: Megaphone },
]

export default function NotificacoesModal({ userId, onClose }) {
  const { t } = useI18n()
  const [prefs, setPrefs] = useState(null) // null = carregando
  const [temChat, setTemChat] = useState(true)
  const [erro, setErro] = useState(null)

  useEffect(() => {
    supabase.from('profiles').select('notificacoes, google_chat_id').eq('id', userId).single().then(({ data, error }) => {
      if (error) setErro(error.message)
      setPrefs(data?.notificacoes || {})
      setTemChat(!!data?.google_chat_id)
    })
  }, [userId])

  async function mudar(id, ligado) {
    const antes = prefs
    const novo = { ...prefs, [id]: ligado }
    setPrefs(novo)
    const { error } = await supabase.from('profiles').update({ notificacoes: novo }).eq('id', userId)
    if (error) { setErro(error.message); setPrefs(antes) } else setErro(null)
  }

  return (
    <Modal onClose={onClose} maxWidth="md">
      <div className="flex items-center gap-2.5 mb-2">
        <Bell className="w-4 h-4 text-rl-purple" />
        <h2 className="text-base font-semibold text-rl-text">{t('notificacoes.titulo')}</h2>
      </div>
      <p className="text-xs text-rl-muted mb-4">{t('notificacoes.explicacao')}</p>

      {!temChat && prefs && (
        <div className="flex gap-2 items-start rounded-lg border border-rl-gold/30 bg-rl-gold/10 px-3 py-2 mb-4 text-xs text-rl-text">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rl-gold" />
          <span>{t('notificacoes.semChat')}</span>
        </div>
      )}

      <div className="space-y-1">
        {TIPOS.map(({ id, Icon }) => (
          <label key={id} className="flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-rl-bg cursor-pointer">
            <Icon className="w-4 h-4 shrink-0 mt-0.5 text-rl-muted" />
            <span className="flex-1">
              <span className="block text-sm text-rl-text">{t(`notificacoes.tipos.${id}`)}</span>
              <span className="block text-xs text-rl-muted">{t(`notificacoes.descricoes.${id}`)}</span>
            </span>
            <input
              type="checkbox"
              className="mt-1 w-4 h-4 accent-rl-purple"
              disabled={!prefs}
              checked={!!prefs && prefs[id] !== false}
              onChange={(e) => mudar(id, e.target.checked)}
            />
          </label>
        ))}
      </div>

      {erro && <p className="text-xs text-rl-red mt-3">{t('notificacoes.erro', { erro })}</p>}

      <div className="flex justify-end mt-5">
        <button onClick={onClose} className="btn-primary btn-sm">{t('comum.fechar')}</button>
      </div>
    </Modal>
  )
}
