// Acompanhamento da sprint de uma pessoa durante a semana: combinado, entregue, o que falta,
// o que entrou fora do plano e o burndown. Status e estimativa editam a própria tarefa.
import { useMemo } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Avatar } from './Campos'
import { CartaoBurndown, LinhaTarefa, fmtPct } from './SprintComum'
import { pessoaDoPerfil } from '../../lib/tarefas'
import { calcularBurndownSprint, fmtMin, nTarefas } from '../../lib/sprints'
import { useI18n } from '../../i18n'
import Kpi from '../UI/Kpi'

function Grupo({ titulo, itens, ctx, editavel, etiqueta }) {
  if (!itens.length) return null
  return (
    <section className="ln-card !p-0 overflow-hidden">
      <p className="px-3 h-9 flex items-center text-xs font-semibold text-ln-t2 border-b border-ln-ink/[0.05]">{titulo} <span className="ml-1.5 text-ln-t4 font-normal tabular">{itens.length}</span></p>
      {itens.map((c) => <LinhaTarefa key={c.item.id} tarefa={c.tarefa} titulo={c.titulo} ctx={ctx} editavel={editavel} etiqueta={etiqueta?.(c)} />)}
    </section>
  )
}

export default function SprintAcompanhar({ sprint, fase, linha, resumo, ctx, membrosMap, config }) {
  const { t } = useI18n()
  const membro = membrosMap.get(linha.pessoa_id)
  const bd = useMemo(() => calcularBurndownSprint(sprint, resumo.lista, config, undefined, resumo.confirmada), [sprint, resumo.lista, resumo.confirmada, config])
  const editavel = fase !== 'concluida'
  const planejadas = resumo.abertas.filter((c) => !c.fora)
  const foraAbertas = resumo.abertas.filter((c) => c.fora)
  return (
    <div className="h-full overflow-y-auto p-3 flex flex-col gap-3">
      <div className="ln-card px-3 py-2.5 flex items-start gap-2.5">
        {membro && <Avatar pessoa={pessoaDoPerfil(membro)} size={24} />}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ln-t1">{t('sprints.nomeNestaSprint', { nome: membro?.name || '' })}</p>
          {linha.riscos && <p className="text-13 text-ln-t2 flex items-start gap-1.5 mt-0.5"><AlertTriangle className="w-3.5 h-3.5 text-ln-yellow mt-[3px] shrink-0" />{linha.riscos}</p>}
          {!resumo.confirmada && resumo.ativos.length > 0 && <p className="text-xs text-ln-yellow mt-1">{t('sprints.acompanhar.naoConfirmada')}</p>}
        </div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        <Kpi tipo="denso" label={t('sprints.tile.combinado')} valor={fmtMin(resumo.compromissoMin)} extra={nTarefas(resumo.compromissoTarefas)} title={t('sprints.tile.combinadoDica')} />
        <Kpi tipo="denso" label={t('sprints.tile.entregue')} valor={fmtMin(resumo.feitoMin)} extra={nTarefas(resumo.feitoTarefas)} cor={resumo.feitoTarefas ? 'text-rl-green' : undefined} />
        <Kpi tipo="denso" label={t('sprints.tile.falta')} valor={fmtMin(resumo.restanteMin)} extra={nTarefas(resumo.abertas.length)} />
        <Kpi tipo="denso" label={t('sprints.tile.foraDoPlano')} valor={fmtMin(resumo.foraMin)} extra={nTarefas(resumo.foras.length)} cor={resumo.foras.length ? 'text-rl-gold' : undefined} title={t('sprints.foraDoPlanoDica')} />
        <Kpi tipo="denso" label={t('sprints.tile.sayDo')} valor={fmtPct(resumo.sayDo)} title={t('sprints.tile.sayDoDica')} />
      </div>
      <CartaoBurndown bd={bd} nome={`${sprint.nome}, ${membro?.name || ''}`} />
      <Grupo titulo={t('sprints.acompanhar.faltaEntregar')} itens={planejadas} ctx={ctx} editavel={editavel} etiqueta={(c) => c.transbordo ? <span className="ln-pill !h-5 !px-1.5 text-2xs shrink-0">{t('sprints.transbordo')}</span> : null} />
      <Grupo titulo={t('sprints.acompanhar.entrouFora')} itens={foraAbertas} ctx={ctx} editavel={editavel} />
      <Grupo titulo={t('sprints.tile.entregue')} itens={resumo.feitos} ctx={ctx} editavel={editavel} etiqueta={(c) => c.fora ? <span className="ln-pill !h-5 !px-1.5 text-2xs !text-ln-orange shrink-0">{t('sprints.tile.foraDoPlano')}</span> : null} />
      <Grupo titulo={t('sprints.tiradasDepois')} itens={resumo.removidas} ctx={ctx} />
      {!resumo.lista.length && <p className="py-10 text-center text-13 text-ln-t4">{t('sprints.nenhumaTarefa')}</p>}
    </div>
  )
}
