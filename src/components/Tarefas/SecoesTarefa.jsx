// Seções do painel lateral que se repetem nos três lugares (tarefa, construtor de
// template e prévia de aplicação), para que Subtarefas e Relações tenham a mesma cara:
// `Secao` (título + extra), `ListaSubtarefas` (uma linha por subtarefa, abre ao clicar,
// "Adicionar subtarefa") e `ListaRelacoes` (rótulo + tarefa, remover no hover,
// "Adicionar relação" com tipo e busca). Só apresentação: os dados vêm de quem usa.
import { useEffect, useRef, useState } from 'react'
import { CornerDownRight, Link2, Search, X } from 'lucide-react'
import { AdicionarInline, FOCO, StatusIcon, Avatares } from './Campos'
import { fmtVencimentoClickUp } from '../../lib/tarefas'
import { useI18n, t as tAgora } from '../../i18n'

// Rótulos de relação: quem usa passa o rótulo em português (é também o que IconeRelacao compara)
// e os tipos com `value`; a tela traduz pelos dois. Rótulo desconhecido aparece como veio.
const CHAVE_DO_ROTULO = {
  'Bloqueada por': 'bloqueadaPor', 'Bloqueia': 'bloqueia', 'Relacionada a': 'relacionadaA',
  'Duplicada de': 'duplicadaDe', 'Tem a duplicata': 'temDuplicata',
}
const CHAVE_DO_TIPO = { bloqueada: 'bloqueadaPor', bloqueia: 'bloqueia', relacionada: 'relacionadaA', duplica: 'duplicadaDe' }
export const rotuloRelacao = (rotulo) => (CHAVE_DO_ROTULO[rotulo] ? tAgora(`tarefaPainel.relacao.${CHAVE_DO_ROTULO[rotulo]}`) : rotulo)
const rotuloTipoRelacao = (tp) => (CHAVE_DO_TIPO[tp.value] ? tAgora(`tarefaPainel.relacao.${CHAVE_DO_TIPO[tp.value]}`) : tp.label)

export function Secao({ titulo, extra, children }) {
  return (
    <section>
      <div className="flex items-center gap-2 mb-1.5">
        <p className="ln-label !mb-0">{titulo}</p>
        {extra}
      </div>
      {children}
    </section>
  )
}

/** itens: [{ id, titulo, concluida }]; inicio/fim(item) = o que vai antes/depois do título. */
export function ListaSubtarefas({ itens, onAbrir, onAdicionar, inicio, fim }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-col">
      {itens.map((s) => (
        <div key={s.id} role="button" tabIndex={0} onClick={() => onAbrir(s.id)} onKeyDown={(e) => { if (e.key === 'Enter') onAbrir(s.id) }} className={`ln-row-hover flex items-center gap-2 h-8 -mx-2 px-2 cursor-pointer ${FOCO}`}>
          <CornerDownRight className="w-3 h-3 text-ln-t4 shrink-0" />
          {inicio?.(s)}
          <span className={`text-13 flex-1 min-w-0 truncate ${s.concluida ? 'line-through text-ln-t4' : 'text-ln-t2'}`}>{s.titulo || t('tarefaPainel.semTitulo')}</span>
          {fim && <span className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>{fim(s)}</span>}
        </div>
      ))}
      {!itens.length && !onAdicionar && <p className="text-xs text-ln-t4">{t('tarefaPainel.nenhumaSubtarefa')}</p>}
      {onAdicionar && <div className="-mx-2"><AdicionarInline placeholder={t('tarefaPainel.adicionarSubtarefa')} onCriar={onAdicionar} /></div>}
    </div>
  )
}

/**
 * linhas: [{ key, rotulo, titulo, concluida, onAbrir?, onRemover? }].
 * Para adicionar: tipos [{ value, label }], buscar(q) → Promise<[{ id, titulo, status_tipo? }]>
 * (minBusca caracteres antes de buscar; 0 = mostra tudo ao abrir) e onAdicionar(tipo, alvo).
 */
// Ícones de bloqueio iguais aos do ClickUp: disco vermelho com traço ("Bloqueia") e triângulo
// amarelo com "!" ("Bloqueada por"). Os outros tipos ficam sem ícone. A Lista usa o
// "Bloqueada por" na linha da tarefa bloqueada (tamanho por `tamanho`).
export function IconeRelacao({ rotulo, tamanho = 'w-3.5 h-3.5' }) {
  if (rotulo === 'Bloqueia') return (
    <svg viewBox="0 0 14 14" className={`${tamanho} shrink-0 text-ln-red`} aria-hidden="true">
      <circle cx="7" cy="7" r="7" fill="currentColor" />
      <rect x="3.5" y="6.1" width="7" height="1.8" rx="0.9" fill="white" />
    </svg>
  )
  if (rotulo === 'Bloqueada por') return (
    <svg viewBox="0 0 14 14" className={`${tamanho} shrink-0 text-ln-yellow`} aria-hidden="true">
      <path d="M6.13 1.5a1 1 0 0 1 1.74 0l5.6 9.75A1 1 0 0 1 12.6 12.75H1.4a1 1 0 0 1-.87-1.5Z" fill="currentColor" />
      <rect x="6.25" y="4.6" width="1.5" height="4.2" rx="0.75" fill="rgb(var(--rl-navy))" />
      <circle cx="7" cy="10.4" r="0.85" fill="rgb(var(--rl-navy))" />
    </svg>
  )
  return null
}

/**
 * Resultado da busca de relação. Com contexto (buscaRelacao.js): cliente › lista, "↳ pai", status,
 * vencimento e responsáveis numa 2ª linha; sem ele (templates), só o título.
 */
export function Achado({ a, membrosMap, onEscolher }) {
  const { t } = useI18n()
  const temContexto = a.lista || a.pai || a.status
  if (!temContexto) return (
    <button type="button" onClick={onEscolher} className="text-left text-13 px-2 h-8 rounded-md hover:bg-ln-ink/5 text-ln-t2 truncate">{a.titulo || t('tarefaPainel.semTitulo')}</button>
  )
  const venc = a.data_vencimento ? fmtVencimentoClickUp(a.data_vencimento, a) : null
  const local = [a.lista?.pasta?.nome, a.lista?.nome].filter(Boolean).join(' › ')
  return (
    <button type="button" onClick={onEscolher} className={`text-left px-2 py-1.5 rounded-md hover:bg-ln-ink/5 flex items-start gap-2 min-w-0 ${FOCO}`}>
      <StatusIcon status={a.status} statuses={a.lista?.statuses} size={14} className="mt-[3px]" />
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className={`text-13 truncate ${a.status_tipo === 'closed' ? 'text-ln-t4 line-through' : 'text-ln-t2'}`}>{a.titulo || t('tarefaPainel.semTitulo')}</span>
        <span className="flex items-center gap-1.5 min-w-0 text-2xs text-ln-t4">
          {a.familia && <span className="shrink-0 px-1 rounded bg-ln-accent/10 text-ln-accent">{t('tarefaPainel.busca.mesmaEntrega')}</span>}
          {a.pelo === 'link' && <span className="shrink-0 px-1 rounded bg-ln-ink/5">{t('tarefaPainel.busca.peloLink')}</span>}
          {local && <span className="truncate" title={local}>{local}</span>}
          {a.pai?.titulo && <span className="inline-flex items-center gap-0.5 min-w-0" title={t('tarefaPainel.busca.subtarefaDe', { titulo: a.pai.titulo })}><CornerDownRight className="w-3 h-3 shrink-0" /><span className="truncate max-w-[160px]">{a.pai.titulo}</span></span>}
          {venc?.texto && <span className={`shrink-0 ${venc.classe}`}>{venc.texto}</span>}
        </span>
      </span>
      {membrosMap && <span className="shrink-0 mt-0.5"><Avatares item={a} membrosMap={membrosMap} size={16} max={2} vazio={false} /></span>}
    </button>
  )
}

/**
 * escopo (opcional): { rotulo, ativo, alternar } = filtro ao lado da busca ("Só deste cliente").
 * membrosMap (opcional): avatares dos responsáveis nos resultados.
 */
export function ListaRelacoes({ linhas, tipos, buscar, minBusca = 2, onAdicionar, placeholder, escopo = null, membrosMap = null }) {
  const { t } = useI18n()
  const [adicionando, setAdicionando] = useState(false)
  const [tipo, setTipo] = useState(tipos?.[0]?.value)
  const [q, setQ] = useState('')
  const [achados, setAchados] = useState([])
  const busca = useRef(null)
  const [rodada, setRodada] = useState(0) // refaz a busca depois de adicionar (a lista muda)

  useEffect(() => {
    if (!adicionando || q.trim().length < minBusca) { setAchados([]); return undefined }
    let vivo = true
    const h = setTimeout(async () => { const r = await buscar(q.trim()); if (vivo) setAchados(r || []) }, minBusca ? 250 : 0)
    return () => { vivo = false; clearTimeout(h) }
  }, [q, adicionando, minBusca, rodada, escopo?.ativo]) // eslint-disable-line react-hooks/exhaustive-deps

  const fechar = () => { setAdicionando(false); setQ(''); setAchados([]) }
  // o formulário continua aberto, com o mesmo tipo, para adicionar várias em seguida
  async function escolher(alvo) {
    const ok = await onAdicionar(tipo, alvo)
    if (ok !== false) { setQ(''); setRodada((n) => n + 1); busca.current?.focus() }
  }

  return (
    <div className="flex flex-col">
      {linhas.map((r) => (
        <div key={r.key} className="group/rel flex items-center gap-2 h-8 -mx-2 px-2 rounded-lg hover:bg-ln-ink/[0.03]">
          <span className="text-2xs text-ln-t4 w-[110px] shrink-0 inline-flex items-center gap-1.5"><IconeRelacao rotulo={r.rotulo} />{rotuloRelacao(r.rotulo)}</span>
          <button type="button" onClick={r.onAbrir} disabled={!r.onAbrir} className={`flex-1 min-w-0 truncate text-left text-13 hover:text-ln-accent disabled:hover:text-inherit ${r.concluida ? 'line-through text-ln-t4' : 'text-ln-t2'} ${FOCO}`}>{r.titulo || t('tarefaPainel.tarefaRemovida')}</button>
          {r.onRemover && <button type="button" onClick={r.onRemover} className="ln-iconbtn !w-5 !h-5 opacity-0 group-hover/rel:opacity-100 focus-visible:opacity-100" aria-label={t('tarefaPainel.removerRelacao')}><X className="w-3 h-3" /></button>}
        </div>
      ))}
      {!onAdicionar ? null : adicionando ? (
        <div className="mt-1 flex flex-col gap-1.5">
          <div className="flex gap-1.5">
            <select className="ln-input !h-8 !w-[150px]" value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label={t('tarefaPainel.tipoRelacao')}>
              {tipos.map((tp) => <option key={tp.value} value={tp.value}>{rotuloTipoRelacao(tp)}</option>)}
            </select>
            <div className="ln-input !h-8 flex items-center gap-1.5 flex-1">
              <Search className="w-3.5 h-3.5 text-ln-t4" />
              <input ref={busca} autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); fechar() } }} placeholder={placeholder ?? t('tarefaPainel.busca.placeholderTitulo')} className="flex-1 min-w-0 bg-transparent outline-none text-xs" />
            </div>
            <button type="button" onClick={fechar} className="ln-iconbtn" aria-label={t('comum.fechar')} title={t('tarefaPainel.fecharEsc')}><X className="w-3.5 h-3.5" /></button>
          </div>
          {escopo && (
            <label className="self-start inline-flex items-center gap-1.5 text-2xs text-ln-t3 cursor-pointer select-none">
              <input type="checkbox" checked={escopo.ativo} onChange={escopo.alternar} className="accent-[rgb(var(--ln-accent))]" />
              {escopo.rotulo}
            </label>
          )}
          {achados.map((a) => <Achado key={a.id} a={a} membrosMap={membrosMap} onEscolher={() => escolher(a)} />)}
          {q.trim().length >= minBusca && !achados.length && (escopo?.ativo ? (
            <p className="px-2 text-xs text-ln-t4">{t('tarefaPainel.busca.nadaCliente')} <button type="button" onClick={escopo.alternar} className="text-ln-accent hover:underline">{t('tarefaPainel.busca.buscarTodos')}</button></p>
          ) : <p className="px-2 text-xs text-ln-t4">{t('tarefaPainel.busca.nadaEncontrado')}</p>)}
        </div>
      ) : (
        <button type="button" onClick={() => setAdicionando(true)} className={`self-start inline-flex items-center gap-1.5 h-7 px-2 -mx-2 rounded-md text-xs text-ln-t4 hover:text-ln-t2 hover:bg-ln-ink/[0.03] ${FOCO}`}><Link2 className="w-3.5 h-3.5" /> {t('tarefaPainel.adicionarRelacao')}</button>
      )}
      {!onAdicionar && !linhas.length && <p className="text-xs text-ln-t4">{t('tarefaPainel.nenhumaRelacao')}</p>}
    </div>
  )
}
