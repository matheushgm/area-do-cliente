// Comentários da sugestão (time e agente; o agente lê de hora em hora)
import { useState } from 'react'
import { Bot, Loader2, Send, User } from 'lucide-react'
import { useI18n } from '../../i18n'
import { fmtDataHora } from './comum'

export default function Comentarios({ itens = [], onEnviar }) {
  const { t, locale } = useI18n()
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  async function enviar(e) {
    e?.preventDefault()
    const v = texto.trim()
    if (!v || enviando) return
    setEnviando(true)
    // onEnviar já avisa o erro na tela; aqui só mantém o texto para a pessoa tentar de novo
    try { await onEnviar(v); setTexto('') } catch { /* avisado */ } finally { setEnviando(false) }
  }
  return (
    <section data-tour="comentarios" className="min-w-0 space-y-4 border-t border-rl-border pt-6">
      <h3 className="text-13 font-semibold text-rl-text">{t('otimizacoes.comentarios.titulo')}</h3>
      {itens.map((c) => (
        <div key={c.id} className="min-w-0">
          <p className="text-xs text-rl-muted flex items-center gap-1 flex-wrap">
            {c.autor_tipo === 'agente' ? <Bot className="w-3.5 h-3.5 text-rl-purple" /> : <User className="w-3.5 h-3.5" />}
            <span className="font-semibold text-rl-text">{c.autor_nome || '-'}</span>
            <span>· {fmtDataHora(c.created_at, locale)}</span>
            {c.autor_tipo === 'pessoa' && <span>· {c.tratado_em ? t('otimizacoes.comentarios.lido') : t('otimizacoes.comentarios.aguardando')}</span>}
          </p>
          <p className="text-sm text-rl-subtle whitespace-pre-wrap [overflow-wrap:anywhere] mt-0.5">{c.texto}</p>
        </div>
      ))}
      <form onSubmit={enviar} className="rounded-lg border border-rl-border bg-rl-card focus-within:border-rl-purple transition-colors">
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') enviar() }}
          rows={2}
          aria-label={t('otimizacoes.comentarios.titulo')}
          placeholder={t('otimizacoes.comentarios.placeholder')}
          className="block w-full max-h-60 resize-none bg-transparent px-3 pt-2.5 text-sm text-rl-text placeholder-rl-muted outline-none [field-sizing:content] min-h-[3.75rem]"
        />
        <div className="flex justify-end p-2">
          <button type="submit" disabled={!texto.trim() || enviando} className="btn-primary btn-sm">
            {enviando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />} {t('otimizacoes.comentarios.enviar')}
          </button>
        </div>
      </form>
    </section>
  )
}
