// Diálogo de confirmação do VertaTask, no lugar do window.confirm. Mesmo formato dos
// alertas de "Excluir cliente" (home) e "Ocultar conta" (Dashboard de Tráfego): centrado
// sobre fundo escuro, cabeçalho com ícone e título, texto do que acontece, o que vai ser
// afetado num quadro e o rodapé Cancelar + ação. Sem palavra para digitar.
//
// Uso: const [confirmar, dialogo] = useConfirmar()
//      if (!(await confirmar({ titulo, texto, itens, acao, perigo }))) return
//      ... e renderizar {dialogo} em algum lugar do componente.
//      Com `acaoSecundaria` aparece um 3º botão e a promessa devolve 'secundaria' nele.
//      `focoCancelar` põe o foco no Cancelar sem o vermelho do `perigo`; `rotuloCancelar` troca o texto dele.
import { useState, useEffect, useRef, useCallback } from 'react'
import { AlertTriangle, Archive, CalendarOff, Trash2, X } from 'lucide-react'
import { FOCO } from './Campos'
import Modal from '../UI/Modal'
import { useI18n, t as tr } from '../../i18n'

const MAX_ITENS = 3

export function ConfirmarDialog({ titulo, texto = null, rotuloItens = null, itens = [], maxItens = MAX_ITENS, acao, acaoSecundaria = null, perigo = false, focoCancelar = perigo, rotuloCancelar = null, icone = null, onConfirmar, onSecundaria, onCancelar }) {
  const { t } = useI18n()
  const cancelar = useRef(null)
  const confirmar = useRef(null)
  // `perigo` põe o foco no Cancelar: um Enter distraído não apaga nada
  useEffect(() => { (focoCancelar ? cancelar : confirmar).current?.focus() }, [focoCancelar])
  const Icone = icone || (perigo ? AlertTriangle : Archive)
  const BotaoIcone = perigo ? Trash2 : Icone
  const resto = itens.length - maxItens
  return (
    <Modal
      acima onClose={onCancelar} role="alertdialog" aria-labelledby="confirmar-titulo"
      className={`ln !p-0 !bg-ln-panel ${perigo ? '!border-ln-red/30' : '!border-ln-ink/[0.1]'}`}
    >
        <div className="flex items-start gap-3 px-5 pt-5">
          <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${perigo ? 'bg-ln-red/10 text-ln-red' : 'bg-ln-ink/[0.05] text-ln-t2'}`}>
            <Icone className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 id="confirmar-titulo" className="text-base font-semibold text-ln-t1">{titulo}</h2>
            {texto && <p className="text-13 leading-relaxed text-ln-t3 mt-1">{texto}</p>}
          </div>
          <button type="button" onClick={onCancelar} className={`ln-iconbtn -mr-1.5 -mt-1 ${FOCO}`} aria-label={t('comum.fechar')}><X className="w-4 h-4" /></button>
        </div>
        {itens.length > 0 && (
          <div className="mx-5 mt-4 rounded-lg border border-ln-ink/[0.08] bg-ln-ink/[0.02] px-3.5 py-2.5">
            {rotuloItens && <p className="text-2xs text-ln-t4 mb-1">{rotuloItens}</p>}
            <ul className="space-y-0.5">
              {itens.slice(0, maxItens).map((it, i) => (
                <li key={i} className={`text-13 font-medium truncate ${perigo ? 'text-ln-red' : 'text-ln-t1'}`}>{it}</li>
              ))}
            </ul>
            {resto > 0 && <p className="text-xs text-ln-t4 mt-1">{t('tarefas.confirmacao.eMais', { n: resto })}</p>}
          </div>
        )}
        <div className="flex justify-end gap-2 px-5 py-4 mt-1">
          <button ref={cancelar} type="button" onClick={onCancelar} className={`inline-flex items-center h-8 px-3.5 rounded-md border border-ln-ink/[0.1] text-13 text-ln-t2 hover:bg-ln-ink/[0.04] ${FOCO}`}>{rotuloCancelar || t('comum.cancelar')}</button>
          {acaoSecundaria && (
            <button type="button" onClick={onSecundaria} className={`inline-flex items-center h-8 px-3.5 rounded-md border border-ln-ink/[0.1] text-13 text-ln-t1 hover:bg-ln-ink/[0.04] ${FOCO}`}>{acaoSecundaria}</button>
          )}
          <button
            ref={confirmar} type="button" onClick={onConfirmar}
            className={`inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md text-13 font-medium ${perigo ? 'bg-ln-red text-white hover:opacity-90' : 'ln-primary'} ${FOCO}`}
          >
            <BotaoIcone className="w-3.5 h-3.5" /> {acao}
          </button>
        </div>
    </Modal>
  )
}

/** Confirmação por promessa: `await confirmar({...})` devolve true/false ('secundaria' no 3º botão). */
export function useConfirmar() {
  const [pedido, setPedido] = useState(null)
  const resolver = useRef(null)
  const confirmar = useCallback((opcoes) => new Promise((resolve) => {
    resolver.current?.(false) // pedido anterior ainda aberto conta como cancelado
    resolver.current = resolve
    setPedido(opcoes)
  }), [])
  const responder = useCallback((ok) => {
    resolver.current?.(ok)
    resolver.current = null
    setPedido(null)
  }, [])
  const cancelar = useCallback(() => responder(false), [responder])
  const dialogo = pedido ? <ConfirmarDialog {...pedido} onConfirmar={() => responder(true)} onSecundaria={() => responder('secundaria')} onCancelar={cancelar} /> : null
  return [confirmar, dialogo]
}

/**
 * Tarefa pai sem vencimento pede confirmação antes de ser criada; subtarefa não.
 * `linhas` = o que vai ser criado ({ parent_id, titulo, data_vencimento }). Devolve true quando pode seguir.
 * O foco fica no Voltar: o Enter que mandou criar não confirma sem querer.
 */
export async function confirmarSemVencimento(confirmar, linhas) {
  const sem = linhas.filter((l) => !l.parent_id && !l.data_vencimento)
  if (!sem.length) return true
  return confirmar({
    icone: CalendarOff, focoCancelar: true,
    titulo: tr('tarefas.confirmacao.semVencimento', { count: sem.length }),
    itens: sem.map((l) => l.titulo),
    rotuloCancelar: tr('comum.voltar'), acao: tr('tarefas.confirmacao.subirSemData'),
  })
}

/** "1 tarefa" / "3 tarefas" e, se houver, " e 2 subtarefas". */
export function contarTarefas(n, nSubs = 0) {
  const tarefas = tr('tarefas.confirmacao.nTarefas', { count: n })
  return nSubs ? tr('tarefas.confirmacao.tarefasESubs', { tarefas, subs: tr('tarefas.confirmacao.nSubtarefas', { count: nSubs }) }) : tarefas
}
