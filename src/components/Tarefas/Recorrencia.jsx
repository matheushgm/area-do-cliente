// Tarefas recorrentes (2026-12-04), no modelo do ClickUp: a regra fica no calendário do vencimento
// ("Repetir", no rodapé). `EditorRecorrencia` é o formulário que toma o lugar do calendário no mesmo
// popover; `IconeRecorrencia` é o ↻ ao lado da data. Quem recorre é o banco (migration 152): este
// arquivo só edita tarefas_itens.recorrencia e mostra a prévia das próximas datas (src/lib/recorrencia.js).
import { useMemo, useState } from 'react'
import { Repeat, X, ArrowLeft } from 'lucide-react'
import { FOCO } from './Campos'
import { DataInput, fmtCurto } from './Calendario'
import { useI18n } from '../../i18n'
import { FREQUENCIAS, MENSAL, UNIDADES, LEVAR, LEVAR_PADRAO, proximasDatas, regraPadrao, diaDaSemana, ordinalDoMes, recorrenciaAtiva } from '../../lib/recorrencia'
import { rotuloStatus } from '../../lib/tarefas'

const hojeYmd = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const fmtDiaMes = (s, locale) => new Date(`${s}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long' })

/** "toda semana", "a cada 2 semanas", "todo dia útil"… (título do ícone). */
export function resumoRegra(regra, t) {
  if (!regra) return ''
  let base
  if (regra.freq === 'diaria') base = t(regra.pular_fds ? 'tarefaRecorrencia.resumo.diariaUtil' : 'tarefaRecorrencia.resumo.diaria')
  else if (regra.freq === 'dias_depois') base = t('tarefaRecorrencia.resumo.dias_depois', { count: Number(regra.intervalo) || 1 })
  else if (regra.freq === 'personalizada') {
    const n = Number(regra.intervalo) || 1
    base = t('tarefaRecorrencia.resumo.personalizada', { n, unidade: t(`tarefaRecorrencia.unidade.${regra.unidade || 'dia'}`, { count: n }) })
  } else base = t(`tarefaRecorrencia.resumo.${regra.freq || 'semanal'}`)
  return regra.gatilho === 'agendado' ? `${base}, ${t('tarefaRecorrencia.resumo.agendado')}` : base
}

export function IconeRecorrencia({ item, className = '' }) {
  const { t } = useI18n()
  if (!recorrenciaAtiva(item)) return null
  const titulo = t('tarefaRecorrencia.icone', { regra: resumoRegra(item.recorrencia, t) })
  return <span role="img" aria-label={titulo} title={titulo} className={`inline-flex shrink-0 ${className}`}><Repeat className="w-3 h-3 text-ln-accent" aria-hidden="true" /></span>
}

const Check = ({ checked, onChange, children, dica, disabled = false }) => (
  <label className={`flex items-start gap-2 text-[12px] ${disabled ? 'opacity-50' : 'cursor-pointer'}`} title={dica || undefined}>
    <input type="checkbox" className="mt-[2px] accent-[rgb(var(--ln-accent))]" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    <span className="text-ln-t2 leading-snug">{children}</span>
  </label>
)
const Rotulo = ({ children }) => <span className="ln-label !text-[11px] w-[84px] shrink-0 pt-1.5">{children}</span>
const Linha = ({ rotulo, children }) => <div className="flex items-start gap-2">{rotulo != null && <Rotulo>{rotulo}</Rotulo>}<div className="flex-1 min-w-0 flex flex-col gap-1.5">{children}</div></div>
const selectCls = '!h-7 !text-[12px] w-full'

/**
 * @param regra      a regra atual (null = nova)
 * @param venc       vencimento atual 'yyyy-mm-dd' ('' = sem)
 * @param statuses   statuses da lista (para "Status da próxima")
 * @param onSalvar   (regra, vencYmd) => void
 * @param onRemover  () => void  (só com regra existente)
 * @param onVoltar   () => void  (volta ao calendário sem salvar)
 */
export function EditorRecorrencia({ regra: regraAtual, venc: vencAtual, statuses = [], onSalvar, onRemover, onVoltar }) {
  const { t, locale } = useI18n()
  const [hoje] = useState(hojeYmd)
  const [venc, setVenc] = useState(vencAtual || hoje)
  const [r, setR] = useState(() => {
    const base = regraPadrao(vencAtual || hoje)
    return regraAtual ? { ...base, ...regraAtual, fim: { ...base.fim, ...regraAtual.fim }, levar: { ...LEVAR_PADRAO, ...regraAtual.levar } } : base
  })
  const mudar = (patch) => setR((x) => ({ ...x, ...patch }))
  const mudarLevar = (k, v) => setR((x) => ({ ...x, levar: { ...x.levar, [k]: v } }))
  const dow = diaDaSemana(venc)
  const nomeDia = (i) => t(`tarefaRecorrencia.diaSemana.${i}`)
  // a âncora é o vencimento escolhido: dia do mês, dia da semana e ordinal saem dele
  const final = useMemo(() => ({
    ...r, ancora: venc,
    dias_semana: r.freq === 'personalizada' && r.unidade === 'semana' && !(r.dias_semana || []).length ? [dow] : r.dias_semana,
  }), [r, venc, dow])
  const proximas = useMemo(() => proximasDatas(final, venc, hoje, 3), [final, venc, hoje])
  const tudo = LEVAR.every((k) => k === 'manter_marcados' || r.levar[k])
  const abertos = statuses.filter((s) => s.tipo !== 'closed')

  return (
    <div className="flex flex-col min-h-0">
      <div className="flex items-center gap-2 px-3 h-10 border-b border-ln-ink/[0.06] shrink-0">
        <button type="button" onClick={onVoltar} className={`ln-iconbtn !w-6 !h-6 ${FOCO}`} aria-label={t('tarefaRecorrencia.voltar')} title={t('tarefaRecorrencia.voltar')}><ArrowLeft className="w-3.5 h-3.5" /></button>
        <Repeat className="w-3.5 h-3.5 text-ln-accent" aria-hidden="true" />
        <span className="text-[12.5px] font-semibold text-ln-t1">{t('tarefaRecorrencia.titulo')}</span>
      </div>

      <div className="flex-1 min-h-0 overflow-auto px-3 py-3 flex flex-col gap-3">
        <Linha rotulo={t('tarefaRecorrencia.vencimento')}>
          <DataInput value={venc} onChange={(v) => setVenc(v || hoje)} className={selectCls} aria-label={t('tarefaRecorrencia.vencimento')} />
        </Linha>

        <Linha rotulo={t('tarefaRecorrencia.agenda')}>
          <select className={`ln-input ${selectCls}`} value={r.freq} onChange={(e) => mudar({ freq: e.target.value })} aria-label={t('tarefaRecorrencia.agenda')}>
            {FREQUENCIAS.map((f) => <option key={f} value={f}>{t(`tarefaRecorrencia.freq.${f}`)}</option>)}
          </select>
          {r.freq === 'semanal' && <p className="text-[11.5px] text-ln-t3">{t('tarefaRecorrencia.semanalNo', { diaSemana: nomeDia(dow) })}</p>}
          {r.freq === 'anual' && <p className="text-[11.5px] text-ln-t3">{t('tarefaRecorrencia.anualNo', { data: fmtDiaMes(venc, locale) })}</p>}
          {r.freq === 'mensal' && (
            <select className={`ln-input ${selectCls}`} value={r.mensal} onChange={(e) => mudar({ mensal: e.target.value })} aria-label={t('tarefaRecorrencia.freq.mensal')}>
              {MENSAL.map((m) => (
                <option key={m} value={m}>{t(`tarefaRecorrencia.mensal.${m}`, { dia: Number(venc.slice(8, 10)), ordinal: t(`tarefaRecorrencia.ordinal.${Math.min(ordinalDoMes(venc), 5)}`), diaSemana: nomeDia(dow) })}</option>
              ))}
            </select>
          )}
          {r.freq === 'dias_depois' && (
            <div className="flex items-center gap-2 text-[12px] text-ln-t2">
              <input type="number" min={1} max={365} className={`ln-input !h-7 !text-[12px] w-16 tabular`} value={r.intervalo} onChange={(e) => mudar({ intervalo: Math.max(1, Number(e.target.value) || 1) })} aria-label={t('tarefaRecorrencia.diasDepois')} />
              <span>{t('tarefaRecorrencia.diasDepois')}</span>
            </div>
          )}
          {r.freq === 'personalizada' && (
            <>
              <div className="flex items-center gap-2 text-[12px] text-ln-t2">
                <span>{t('tarefaRecorrencia.aCada')}</span>
                <input type="number" min={1} max={365} className="ln-input !h-7 !text-[12px] w-14 tabular" value={r.intervalo} onChange={(e) => mudar({ intervalo: Math.max(1, Number(e.target.value) || 1) })} aria-label={t('tarefaRecorrencia.aCada')} />
                <select className="ln-input !h-7 !text-[12px] flex-1" value={r.unidade} onChange={(e) => mudar({ unidade: e.target.value })} aria-label={t('tarefaRecorrencia.aCada')}>
                  {UNIDADES.map((u) => <option key={u} value={u}>{t(`tarefaRecorrencia.unidade.${u}`, { count: Number(r.intervalo) || 1 })}</option>)}
                </select>
              </div>
              {r.unidade === 'semana' && (
                <div className="flex items-center gap-1" role="group" aria-label={t('tarefaRecorrencia.nosDias')}>
                  {[0, 1, 2, 3, 4, 5, 6].map((i) => {
                    const lista = final.dias_semana || []
                    const on = lista.includes(i)
                    return (
                      <button
                        key={i} type="button" aria-pressed={on} title={nomeDia(i)} aria-label={nomeDia(i)}
                        onClick={() => mudar({ dias_semana: on ? lista.filter((x) => x !== i) : [...lista, i].sort() })}
                        className={`w-7 h-7 rounded-md text-[11px] font-semibold transition-colors ${on ? 'bg-ln-accent text-white' : 'bg-ln-ink/[0.04] text-ln-t3 hover:bg-ln-accent/10 hover:text-ln-accent'} ${FOCO}`}
                      >{t(`tarefaRecorrencia.diaSemanaCurto.${i}`)}</button>
                    )
                  })}
                </div>
              )}
            </>
          )}
        </Linha>

        <Linha rotulo={t('tarefaRecorrencia.recorrer')}>
          {['concluir', 'agendado'].map((g) => (
            <label key={g} className="flex items-start gap-2 text-[12px] cursor-pointer">
              <input type="radio" name="rec-gatilho" className="mt-[2px] accent-[rgb(var(--ln-accent))]" checked={r.gatilho === g} onChange={() => mudar({ gatilho: g })} />
              <span className="leading-snug"><span className="text-ln-t1 font-medium">{t(`tarefaRecorrencia.gatilho.${g}`)}</span><span className="block text-[11px] text-ln-t4">{t(`tarefaRecorrencia.gatilho.${g}Dica`)}</span></span>
            </label>
          ))}
        </Linha>

        <Linha rotulo={t('tarefaRecorrencia.opcoes')}>
          <Check checked={r.criar_nova} onChange={(v) => mudar({ criar_nova: v })} dica={t('tarefaRecorrencia.criarNovaDica')}>
            {t('tarefaRecorrencia.criarNova')}
            {!r.criar_nova && <span className="block text-[11px] text-ln-t4">{t('tarefaRecorrencia.criarNovaDica')}</span>}
          </Check>
          <Check checked={r.pular_fds} onChange={(v) => mudar({ pular_fds: v })}>{t('tarefaRecorrencia.pularFds')}</Check>
          <Check checked={r.fim.tipo === 'nunca'} onChange={(v) => mudar({ fim: { ...r.fim, tipo: v ? 'nunca' : 'vezes' } })}>{t('tarefaRecorrencia.sempre')}</Check>
          {r.fim.tipo !== 'nunca' && (
            <div className="flex items-center gap-2 pl-5">
              <select className="ln-input !h-7 !text-[12px] w-[110px]" value={r.fim.tipo} onChange={(e) => mudar({ fim: { ...r.fim, tipo: e.target.value, data: r.fim.data || venc } })} aria-label={t('tarefaRecorrencia.sempre')}>
                <option value="vezes">{t('tarefaRecorrencia.fim.vezes')}</option>
                <option value="data">{t('tarefaRecorrencia.fim.data')}</option>
              </select>
              {r.fim.tipo === 'vezes' ? (
                <span className="flex items-center gap-1.5 text-[12px] text-ln-t2">
                  <input type="number" min={1} max={999} className="ln-input !h-7 !text-[12px] w-14 tabular" value={r.fim.vezes} onChange={(e) => mudar({ fim: { ...r.fim, vezes: Math.max(1, Number(e.target.value) || 1) } })} aria-label={t('tarefaRecorrencia.fim.vezes')} />
                  {t('tarefaRecorrencia.vezes', { count: Number(r.fim.vezes) || 1 })}
                </span>
              ) : (
                <DataInput value={r.fim.data || ''} onChange={(v) => mudar({ fim: { ...r.fim, data: v || null } })} className="!h-7 !text-[12px] flex-1" aria-label={t('tarefaRecorrencia.fim.data')} />
              )}
            </div>
          )}
          {!!r.feitas && <p className="text-[11px] text-ln-t4">{t('tarefaRecorrencia.jaFeitas', { count: r.feitas })}</p>}
          {abertos.length > 0 && (
            <label className="flex items-center gap-2 text-[12px] text-ln-t2">
              <span className="shrink-0">{t('tarefaRecorrencia.statusNovo')}</span>
              <select className="ln-input !h-7 !text-[12px] flex-1 min-w-0" value={r.status_novo || ''} onChange={(e) => mudar({ status_novo: e.target.value || null })}>
                <option value="">{t('tarefaRecorrencia.statusInicial')}</option>
                {abertos.map((s) => <option key={s.key} value={s.key}>{rotuloStatus(s.label || s.key)}</option>)}
              </select>
            </label>
          )}
        </Linha>

        {r.criar_nova && (
          <Linha rotulo={t('tarefaRecorrencia.levarTitulo')}>
            <Check checked={tudo} onChange={(v) => setR((x) => ({ ...x, levar: Object.fromEntries(LEVAR.map((k) => [k, k === 'manter_marcados' ? x.levar.manter_marcados : v])) }))}>
              <span className="font-medium text-ln-t1">{t('tarefaRecorrencia.incluirTudo')}</span>
            </Check>
            <div className="grid grid-cols-1 gap-1.5 pl-1">
              {LEVAR.map((k) => {
                const sub = k === 'manter_marcados' ? 'checklists' : k === 'remapear_subtarefas' ? 'subtarefas' : null
                return (
                  <div key={k} className={sub ? 'pl-5' : ''}>
                    <Check checked={r.levar[k]} disabled={sub && !r.levar[sub]} onChange={(v) => mudarLevar(k, v)}>{t(`tarefaRecorrencia.levar.${k}`)}</Check>
                  </div>
                )
              })}
            </div>
            <p className="text-[11px] text-ln-t4 leading-snug">{t('tarefaRecorrencia.levarNota')}</p>
          </Linha>
        )}

        <div className="rounded-md bg-ln-accent/[0.06] px-2.5 py-2 text-[12px]">
          <span className="font-semibold text-ln-t1">{t('tarefaRecorrencia.proximas')}: </span>
          <span className="text-ln-t2 tabular">{proximas.length ? proximas.map(fmtCurto).join(' · ') : t('tarefaRecorrencia.semProximas')}</span>
        </div>
      </div>

      <div className="flex items-center gap-2 px-3 py-2.5 border-t border-ln-ink/[0.06] shrink-0">
        {regraAtual && onRemover && (
          <button type="button" onClick={onRemover} className={`h-7 px-2 rounded-md text-[12px] font-medium text-ln-t3 hover:text-ln-red hover:bg-ln-red/[0.07] inline-flex items-center gap-1 ${FOCO}`}>
            <X className="w-3 h-3" /> {t('tarefaRecorrencia.naoRepetir')}
          </button>
        )}
        <span className="flex-1" />
        <button type="button" onClick={onVoltar} className={`h-7 px-2.5 rounded-md text-[12px] font-medium text-ln-t2 hover:bg-ln-ink/[0.05] ${FOCO}`}>{t('tarefaRecorrencia.cancelar')}</button>
        <button type="button" onClick={() => onSalvar(final, venc)} className={`ln-primary !h-7 !text-[12px] ${FOCO}`}>{t('tarefaRecorrencia.salvar')}</button>
      </div>
    </div>
  )
}
