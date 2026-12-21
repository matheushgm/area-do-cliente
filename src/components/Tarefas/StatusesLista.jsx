// Editor de status de uma lista do VertaTask (painel lateral). Regras em src/lib/statusesLista.js;
// grava por `salvarStatuses` do useTarefas (statuses_local + troca das tarefas dos status removidos).
import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, X, AlertTriangle } from 'lucide-react'
import Modal from '../UI/Modal'
import { FOCO } from './Campos'
import { COR_NEUTRA, statusDaLista } from '../../lib/tarefas'
import { prepararStatuses } from '../../lib/statusesLista'
import { supabase } from '../../lib/supabase'
import { useI18n } from '../../i18n'

const TIPOS = ['open', 'custom', 'closed']

export default function StatusesLista({ lista, onSalvar, onFechar }) {
  const { t } = useI18n()
  const originais = useMemo(() => statusDaLista(lista), [lista])
  const [linhas, setLinhas] = useState(() => originais.map((s) => ({ ...s, label: s.label || s.key, _id: s.key })))
  const [contagem, setContagem] = useState({})
  const [destinos, setDestinos] = useState({})
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState(null)
  const comClickup = !!lista.clickup_list_id

  // tarefas por status (arquivadas também: elas guardam o status e seriam regravadas na troca)
  useEffect(() => {
    let vivo = true
    Promise.all(originais.map((s) => supabase.from('tarefas_itens').select('id', { count: 'exact', head: true }).eq('lista_id', lista.id).eq('status', s.key)
      .then(({ count }) => [s.key, count || 0])))
      .then((pares) => { if (vivo) setContagem(Object.fromEntries(pares)) })
    return () => { vivo = false }
  }, [lista.id, originais])

  const editar = (i, patch) => setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  const mover = (i, d) => setLinhas((ls) => { const n = [...ls]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n })
  const res = prepararStatuses(originais, linhas, contagem, destinos)

  async function salvar() {
    if (res.erros.length) { setErro(res.erros.map((e) => t(`statusesLista.erros.${e}`)).join(' ')); return }
    setSalvando(true)
    const r = await onSalvar(res.statuses, res.trocas)
    setSalvando(false)
    if (r?.error) setErro(t('statusesLista.erroSalvar', { erro: r.error }))
    else onFechar()
  }

  return (
    <Modal tipo="lado" onClose={onFechar} aria-label={t('statusesLista.titulo')} className="ln vt !bg-ln-panel max-w-[480px]">
      <div className="flex flex-col h-full">
        <div className="flex items-center gap-2 px-5 h-14 border-b border-ln-ink/[0.08] shrink-0">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-ln-t1 truncate">{t('statusesLista.titulo')}</h2>
            <p className="text-xs text-ln-t4 truncate">{lista.nome}</p>
          </div>
          <button type="button" onClick={onFechar} className={`ln-iconbtn ${FOCO}`} aria-label={t('comum.fechar')}><X className="w-4 h-4" /></button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-3">
          {comClickup && (
            <p className="flex gap-2 text-xs leading-relaxed text-ln-t3 bg-ln-ink/[0.03] rounded-lg p-3">
              <AlertTriangle className="w-4 h-4 shrink-0 text-ln-orange" />{t('statusesLista.avisoClickup')}
            </p>
          )}
          <ul className="space-y-1.5">
            {linhas.map((s, i) => {
              const travado = comClickup && s.key && !s.local
              const n = s.key ? contagem[s.key] : 0
              return (
                <li key={s._id} className="flex items-center gap-2">
                  <input type="color" value={s.cor || COR_NEUTRA} onChange={(e) => editar(i, { cor: e.target.value })} aria-label={t('statusesLista.cor')} className="w-7 h-7 shrink-0 rounded border border-ln-ink/[0.1] bg-transparent cursor-pointer" />
                  <input value={s.label} onChange={(e) => editar(i, { label: e.target.value })} aria-label={t('statusesLista.nome')} placeholder={t('statusesLista.nome')} className="ln-input !h-8 flex-1 min-w-0 text-13" />
                  <select value={s.tipo} disabled={travado} onChange={(e) => editar(i, { tipo: e.target.value })} aria-label={t('statusesLista.tipo')} title={travado ? t('statusesLista.tipoTravado') : undefined} className="ln-input !h-8 w-[118px] text-xs disabled:opacity-60">
                    {TIPOS.map((k) => <option key={k} value={k}>{t(`statusesLista.tipos.${k}`)}</option>)}
                  </select>
                  <span className="w-[72px] shrink-0 text-2xs text-ln-t4 tabular text-right">{s.key ? t('statusesLista.tarefas', { count: n ?? 0 }) : ''}</span>
                  <button type="button" disabled={i === 0} onClick={() => mover(i, -1)} className={`ln-iconbtn !w-6 !h-6 disabled:opacity-30 ${FOCO}`} aria-label={t('statusesLista.subir')}><ArrowUp className="w-3.5 h-3.5" /></button>
                  <button type="button" disabled={i === linhas.length - 1} onClick={() => mover(i, 1)} className={`ln-iconbtn !w-6 !h-6 disabled:opacity-30 ${FOCO}`} aria-label={t('statusesLista.descer')}><ArrowDown className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))} className={`ln-iconbtn !w-6 !h-6 hover:text-ln-red ${FOCO}`} aria-label={t('statusesLista.remover')}><X className="w-3.5 h-3.5" /></button>
                </li>
              )
            })}
          </ul>
          <button type="button" onClick={() => setLinhas((ls) => [...ls, { label: t('statusesLista.novo'), cor: COR_NEUTRA, tipo: 'custom', local: true, _id: `novo-${Date.now()}` }])} className={`flex items-center gap-1.5 h-8 px-2 rounded-md text-13 text-ln-t3 hover:bg-ln-ink/[0.04] hover:text-ln-t2 ${FOCO}`}>
            <Plus className="w-3.5 h-3.5" /> {t('statusesLista.adicionar')}
          </button>

          {res.removidosComTarefas.length > 0 && (
            <div className="pt-2 space-y-2">
              <p className="text-xs font-semibold text-ln-t2">{t('statusesLista.destinoTitulo')}</p>
              {res.removidosComTarefas.map((s) => (
                <label key={s.key} className="flex items-center gap-2 text-13 text-ln-t3">
                  <span className="flex-1 min-w-0 truncate">{t('statusesLista.destinoDe', { n: contagem[s.key], status: s.label || s.key })}</span>
                  <select value={destinos[s.key] || ''} onChange={(e) => setDestinos((d) => ({ ...d, [s.key]: e.target.value }))} className="ln-input !h-8 w-[170px] text-xs">
                    <option value="">{t('statusesLista.escolher')}</option>
                    {res.statuses.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                  </select>
                </label>
              ))}
            </div>
          )}
          {erro && <p className="text-xs text-ln-red">{erro}</p>}
        </div>

        <div className="flex justify-end gap-2 px-5 py-3 border-t border-ln-ink/[0.08] shrink-0">
          <button type="button" onClick={onFechar} className={`btn-ghost btn-sm ${FOCO}`}>{t('comum.cancelar')}</button>
          <button type="button" onClick={salvar} disabled={salvando} className={`ln-primary ${FOCO}`}>{salvando ? t('statusesLista.salvando') : t('statusesLista.salvar')}</button>
        </div>
      </div>
    </Modal>
  )
}
