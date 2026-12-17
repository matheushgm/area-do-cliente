// Escopo contratado: uma linha por serviço, com o entregável na mesma linha (conta
// vinculada na mídia, quantidade com período na produção). Regras em src/lib/escopoContratado.js.
import { useState } from 'react'
import { Pencil, ArrowRight } from 'lucide-react'
import { useI18n } from '../../i18n'
import { SERVICES_CONFIG, rotuloServico, rotuloSubServico, rotuloOpcaoServico } from '../../lib/constants'
import { GRUPOS_ESCOPO, escopoDoProjeto, idsDosServicos, periodoDe } from '../../lib/escopoContratado'
import Pill from '../UI/Pill'

// Onde a entrega acontece, por serviço (id da seção do cliente).
const MODULO_DO_SERVICO = { criacao_roteiros: 'debriefing', edicao_criativos: 'debriefing', landing_page: 'lpcentral' }

function Linha({ children, alerta = false }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 rounded-xl border ${alerta ? 'border-rl-gold/30 bg-rl-gold/5' : 'border-rl-border'}`}>
      {children}
    </div>
  )
}

function Nome({ id, periodo }) {
  const { t } = useI18n()
  return (
    <div className="min-w-[180px] flex-1 sm:flex-none sm:w-56">
      <p className="text-sm font-semibold text-rl-text">{rotuloServico(id)}</p>
      {periodo && <p className="text-xs text-rl-muted">{t(`dadosCliente.periodo.${periodo}`)}</p>}
    </div>
  )
}

export default function EscopoContratado({ project, contas, onSalvar, onIrPara }) {
  const { t } = useI18n()
  const [editando, setEditando] = useState(null) // { ids: Set, dados }
  const grupos = escopoDoProjeto(project, SERVICES_CONFIG)
  const total = grupos.reduce((n, g) => n + g.servicos.length, 0)

  function abrirEdicao() {
    setEditando({ ids: new Set(idsDosServicos(project, SERVICES_CONFIG)), dados: structuredClone(project.servicesData || {}) })
  }

  function salvar() {
    const ids = SERVICES_CONFIG.filter((s) => editando.ids.has(s.id))
    onSalvar({
      services: ids.map((s) => s.label),
      // Serviço desmarcado sai com as quantidades: senão voltaria pelo services_data.
      servicesData: Object.fromEntries(Object.entries(editando.dados).filter(([id]) => editando.ids.has(id))),
    })
    setEditando(null)
  }

  const setDado = (id, key, valor) => setEditando((e) => ({ ...e, dados: { ...e.dados, [id]: { ...(e.dados[id] || {}), [key]: valor } } }))
  const alternar = (id) => setEditando((e) => {
    const ids = new Set(e.ids)
    ids.has(id) ? ids.delete(id) : ids.add(id)
    return { ...e, ids }
  })

  return (
    <section className="glass-card p-5 min-w-0">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-rl-text">{t('dadosCliente.escopo.titulo')}</h2>
          <p className="text-xs text-rl-muted mt-0.5">{t('dadosCliente.escopo.subtitulo', { count: total })}</p>
        </div>
        {!editando && (
          <button type="button" onClick={abrirEdicao} className="btn-ghost btn-sm"><Pencil className="w-3.5 h-3.5" />{t('dadosCliente.escopo.editar')}</button>
        )}
      </div>

      {editando ? (
        <div className="space-y-5">
          {GRUPOS_ESCOPO.map((g) => {
            const servicos = SERVICES_CONFIG.filter((s) => g.servicos.includes(s.id) || (g.id === 'outros' && !GRUPOS_ESCOPO.some((o) => o.servicos.includes(s.id))))
            return (
              <div key={g.id}>
                <p className="text-2xs font-semibold uppercase tracking-wider text-rl-muted mb-2">{t(`dadosCliente.grupo.${g.id}`)}</p>
                <div className="space-y-2">
                  {servicos.map((s) => {
                    const marcado = editando.ids.has(s.id)
                    return (
                      <div key={s.id} className={`rounded-xl border px-4 py-3 ${marcado ? 'border-rl-purple/40 bg-rl-purple/5' : 'border-rl-border'}`}>
                        <label className="flex items-center gap-2.5 cursor-pointer text-sm font-medium text-rl-text">
                          <input type="checkbox" checked={marcado} onChange={() => alternar(s.id)} className="w-4 h-4 accent-rl-purple" />
                          {rotuloServico(s.id)}
                        </label>
                        {marcado && s.sub && (
                          <div className="flex flex-wrap items-end gap-4 mt-3 pl-6">
                            {s.sub.map(({ key, type, options, placeholder }) => (
                              <label key={key} className="flex flex-col gap-1 text-xs text-rl-muted">
                                {rotuloSubServico(key)}
                                {type === 'select' ? (
                                  <select value={editando.dados[s.id]?.[key] || ''} onChange={(e) => setDado(s.id, key, e.target.value)} className="input-field h-9 py-0 w-40">
                                    <option value="">—</option>
                                    {options.map((o) => <option key={o} value={o}>{rotuloOpcaoServico(o)}</option>)}
                                  </select>
                                ) : (
                                  <input type="number" min="0" value={editando.dados[s.id]?.[key] || ''} onChange={(e) => setDado(s.id, key, e.target.value)} placeholder={placeholder || '0'} className="input-field h-9 py-0 w-20 text-center" />
                                )}
                              </label>
                            ))}
                            <label className="flex flex-col gap-1 text-xs text-rl-muted">
                              {t('dadosCliente.escopo.periodo')}
                              <select value={periodoDe(s.id, editando.dados[s.id])} onChange={(e) => setDado(s.id, 'periodo', e.target.value)} className="input-field h-9 py-0 w-36">
                                <option value="mes">{t('dadosCliente.periodo.mes')}</option>
                                <option value="contrato">{t('dadosCliente.periodo.contrato')}</option>
                              </select>
                            </label>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setEditando(null)} className="btn-ghost">{t('comum.cancelar')}</button>
            <button type="button" onClick={salvar} className="btn-primary">{t('comum.salvar')}</button>
          </div>
        </div>
      ) : total === 0 ? (
        <div className="rounded-xl border border-dashed border-rl-border px-4 py-6 text-center">
          <p className="text-sm text-rl-muted">{t('dadosCliente.escopo.vazio')}</p>
          <button type="button" onClick={abrirEdicao} className="btn-soft btn-sm mt-3">{t('dadosCliente.escopo.adicionar')}</button>
        </div>
      ) : (
        <div className="space-y-5">
          {grupos.map((g) => (
            <div key={g.id}>
              <p className="text-2xs font-semibold uppercase tracking-wider text-rl-muted mb-2">{t(`dadosCliente.grupo.${g.id}`)}</p>
              <div className="space-y-2">
                {g.servicos.map((s) => {
                  // Mídia: o entregável é a conta vinculada. `contas` nulo = ainda lendo.
                  if (s.canal) {
                    const lista = contas?.[s.canal]
                    const semConta = lista && lista.length === 0
                    return (
                      <Linha key={s.id} alerta={semConta}>
                        <Nome id={s.id} />
                        <p className="text-13 text-rl-subtle flex-1 min-w-[160px]">
                          {!lista ? '…' : semConta ? t('dadosCliente.escopo.semConta') : lista.join(' · ')}
                        </p>
                        {lista && (semConta
                          ? <button type="button" onClick={() => onIrPara('links')} className="btn-soft btn-sm">{t('dadosCliente.escopo.vincular')}</button>
                          : <Pill cor="green">{t('dadosCliente.escopo.contas', { count: lista.length })}</Pill>)}
                      </Linha>
                    )
                  }
                  if (!s.temSub) return <Linha key={s.id}><Nome id={s.id} /></Linha>
                  const semQtd = s.itens.length === 0
                  const modulo = MODULO_DO_SERVICO[s.id]
                  return (
                    <Linha key={s.id} alerta={semQtd}>
                      <Nome id={s.id} periodo={s.periodo} />
                      {semQtd ? (
                        <>
                          <p className="text-13 text-rl-subtle flex-1 min-w-[160px]">{t('dadosCliente.escopo.semQuantidade')}</p>
                          <button type="button" onClick={abrirEdicao} className="btn-soft btn-sm">{t('dadosCliente.escopo.definir')}</button>
                        </>
                      ) : (
                        <>
                          <div className="flex flex-wrap gap-x-6 gap-y-1 flex-1 min-w-[160px]">
                            {s.itens.map(({ key, valor, texto }) => (
                              <p key={key} className="text-13 text-rl-subtle">
                                {texto
                                  ? <span className="font-semibold text-rl-text">{rotuloOpcaoServico(valor)}</span>
                                  : <span className="text-xl font-bold text-rl-text tabular-nums mr-1">{valor}</span>}
                                {' '}{t(`cliente.dados.entregaveis.${key}`)}
                              </p>
                            ))}
                          </div>
                          {modulo && (
                            <button type="button" onClick={() => onIrPara(modulo)} className="btn-ghost btn-sm">
                              {t(`cliente.modulos.${modulo}`)}<ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </Linha>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
