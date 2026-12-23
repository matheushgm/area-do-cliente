/**
 * TrocaItem: troca o item aberto (produto, persona, ata…) sem gastar uma coluna com a lista. Fica no
 * cabeçalho do documento: "Personas · 2 de 3 ▾" abre a lista por cima do texto; as setas vão ao anterior e ao
 * próximo. Com um item só (e sem `acao`) não desenha nada.
 * itens = [{ id, titulo, detalhe?, cor? (classe do detalhe) }]; atual = id; onIr(id);
 * rotulo = nome do conjunto; acao = { label, onClick } no fim da lista (ex.: "Nova persona");
 * children = o que vai ao lado (ex.: a situação do item aberto).
 */
import { useCallback, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useI18n } from '../../i18n'
import { useFora } from './CartaoSoftware'

const SETA = 'w-7 h-7 inline-flex items-center justify-center rounded-lg text-rl-muted hover:bg-rl-surface hover:text-rl-text transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-rl-purple'

export default function TrocaItem({ itens, atual, onIr, rotulo, acao, children }) {
  const { t } = useI18n()
  const [aberto, setAberto] = useState(false)
  const ref = useRef(null)
  const fechar = useCallback(() => setAberto(false), [])
  useFora(ref, fechar)
  const i = Math.max(0, itens.findIndex((x) => x.id === atual))
  const varios = itens.length > 1
  if (!varios && !acao) return children || null
  const passo = (d) => onIr(itens[(i + d + itens.length) % itens.length].id)
  return (
    <div className="flex items-center gap-1 flex-wrap">
      <div ref={ref} className="relative">
        <button
          type="button" onClick={() => setAberto((v) => !v)} aria-haspopup="listbox" aria-expanded={aberto}
          className="inline-flex items-center gap-1 -ml-2 px-2 py-1 rounded-lg text-13 text-rl-muted hover:bg-rl-surface hover:text-rl-text transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-rl-purple"
        >
          {rotulo} · {t('comum.troca.posicao', { n: i + 1, total: itens.length })}
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${aberto ? 'rotate-180' : ''}`} />
        </button>
        {aberto && (
          <div role="listbox" aria-label={rotulo} className="absolute left-0 top-full mt-1 z-40 w-80 max-w-[calc(100vw-3rem)] max-h-[60vh] overflow-y-auto glass-card border border-rl-border shadow-xl p-1">
            {itens.map((x) => {
              const ativo = x.id === atual
              return (
                <button
                  key={x.id} type="button" role="option" aria-selected={ativo} onClick={() => { fechar(); if (!ativo) onIr(x.id) }}
                  className={`w-full text-left rounded-lg px-3 py-2 transition-colors ${ativo ? 'bg-rl-surface' : 'hover:bg-rl-surface'}`}
                >
                  <span className="block text-sm font-semibold text-rl-text line-clamp-2">{x.titulo}</span>
                  {x.detalhe && <span className={`block text-xs mt-0.5 ${x.cor || 'text-rl-muted'}`}>{x.detalhe}</span>}
                </button>
              )
            })}
            {acao && (
              <button type="button" onClick={() => { fechar(); acao.onClick() }} className="w-full flex items-center gap-2 rounded-lg px-3 py-2 mt-1 border-t border-rl-border/60 text-sm font-semibold text-rl-purple hover:bg-rl-surface transition-colors">
                <Plus className="w-4 h-4" />{acao.label}
              </button>
            )}
          </div>
        )}
      </div>
      {varios && (
        <>
          <button type="button" className={SETA} onClick={() => passo(-1)} aria-label={t('comum.troca.anterior')} title={t('comum.troca.anterior')}><ChevronLeft className="w-4 h-4" /></button>
          <button type="button" className={SETA} onClick={() => passo(1)} aria-label={t('comum.troca.proximo')} title={t('comum.troca.proximo')}><ChevronRight className="w-4 h-4" /></button>
        </>
      )}
      {children}
    </div>
  )
}
