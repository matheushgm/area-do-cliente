// Cartão de um software ligado ao cliente (Cliente › Links › Softwares conectados). Todo cartão tem o mesmo
// esqueleto: logo, nome, para que serve, selo de status, o que está vinculado (link) e, embaixo, a ação de
// conectar. Trocar e desconectar ficam no menu "⋯", longe do link, e desconectar pede confirmação.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink, MoreHorizontal, X } from 'lucide-react'
import Pill from './Pill'
import LogoApp from './LogoApp'
import { useI18n } from '../../i18n'

const ICONE = 'w-8 h-8 shrink-0 inline-flex items-center justify-center rounded-lg text-rl-muted hover:bg-rl-card hover:text-rl-text transition-colors'

export function useFora(ref, onFechar) {
  useEffect(() => {
    const fora = (e) => { if (ref.current && !ref.current.contains(e.target)) onFechar() }
    const esc = (e) => { if (e.key === 'Escape') onFechar() }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc) }
  }, [ref, onFechar])
}

// itens: [{ id, label, onClick, perigo }]; o item de perigo pede um segundo clique antes de agir.
export function MenuAcoes({ itens }) {
  const { t } = useI18n()
  const [aberto, setAberto] = useState(false)
  const [confirmando, setConfirmando] = useState(null)
  const ref = useRef(null)
  const fechar = () => { setAberto(false); setConfirmando(null) }
  useFora(ref, fechar)
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => (aberto ? fechar() : setAberto(true))} aria-expanded={aberto} aria-haspopup="menu"
        aria-label={t('links.softwares.maisAcoes')} title={t('links.softwares.maisAcoes')} className={ICONE}>
        <MoreHorizontal className="w-4 h-4" />
      </button>
      {aberto && (
        <div role="menu" className="absolute right-0 top-full mt-1 z-40 min-w-[200px] glass-card border border-rl-border shadow-xl p-1">
          {itens.map((i) => {
            const pedindo = confirmando === i.id
            return (
              <button key={i.id} type="button" role="menuitem"
                onClick={() => { if (i.perigo && !pedindo) return setConfirmando(i.id); fechar(); i.onClick() }}
                className={`w-full text-left text-sm px-3 py-2 rounded-lg transition-colors ${i.perigo ? 'text-rl-red hover:bg-rl-red/10' : 'text-rl-text hover:bg-rl-surface'} ${pedindo ? 'bg-rl-red/10 font-semibold' : ''}`}>
                {pedindo ? t('links.softwares.confirmarAcao', { acao: i.label }) : i.label}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// O que está vinculado, como link: abre o software (aba nova; `interno` = rota do app).
export function Recurso({ href, interno, titulo, detalhe, onRemover, rotuloRemover }) {
  const { t } = useI18n()
  const [confirmando, setConfirmando] = useState(false)
  useEffect(() => { if (!confirmando) return; const id = setTimeout(() => setConfirmando(false), 4000); return () => clearTimeout(id) }, [confirmando])
  const conteudo = (
    <>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium text-rl-text truncate">{titulo}</span>
        {detalhe && <span className="block text-xs text-rl-muted truncate">{detalhe}</span>}
      </span>
      {href && <ExternalLink className="w-4 h-4 shrink-0 text-rl-muted group-hover:text-rl-purple" />}
    </>
  )
  const cls = 'group flex-1 min-w-0 flex items-center gap-2 px-3 py-2'
  return (
    <div className="flex items-center rounded-lg border border-rl-border bg-rl-card hover:border-rl-purple/40 transition-colors">
      {!href ? <div className={cls}>{conteudo}</div>
        : interno ? <Link to={href} className={cls}>{conteudo}</Link>
          : <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>{conteudo}</a>}
      {onRemover && (confirmando
        ? <button type="button" onClick={() => { setConfirmando(false); onRemover() }} className="btn-danger btn-sm mr-1.5 shrink-0">{t('links.softwares.confirmar')}</button>
        : <button type="button" onClick={() => setConfirmando(true)} aria-label={rotuloRemover} title={rotuloRemover} className={`${ICONE} mr-1`}><X className="w-4 h-4" /></button>)}
    </div>
  )
}

const STATUS = { ok: 'green', atencao: 'gold', vazio: 'muted' }

/**
 * app: chave do LogoApp (ou `icone` para um ícone no lugar). status: ok | atencao | vazio; `statusTexto` troca o rótulo.
 * acoes: itens do menu "⋯". ancora: o seletor aberto (popover), posto logo abaixo do cabeçalho. rodape: botões de conectar.
 */
export default function CartaoSoftware({ app, icone, nome, proposito, status = 'vazio', statusTexto, acoes, ancora, rodape, children }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-col gap-3 min-w-0 rounded-xl border border-rl-border bg-rl-surface/60 p-3 sm:p-4">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 shrink-0 rounded-lg border border-rl-border bg-rl-card flex items-center justify-center">
          {app ? <LogoApp app={app} className="w-6 h-6" /> : icone}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-sm font-semibold text-rl-text">{nome}</p>
            <Pill cor={STATUS[status]}>{statusTexto || t(`links.softwares.status.${status}`)}</Pill>
          </div>
          <p className="text-xs text-rl-muted mt-0.5">{proposito}</p>
        </div>
        {acoes?.length > 0 && <MenuAcoes itens={acoes} />}
      </div>
      {ancora && <div className="relative h-0">{ancora}</div>}
      <div className="flex-1 space-y-1.5 min-w-0">{children}</div>
      {rodape && <div className="flex flex-wrap items-center gap-2">{rodape}</div>}
    </div>
  )
}
