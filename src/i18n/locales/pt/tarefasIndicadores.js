// VertaTask: indicadores no topo da área de tarefas (IndicadoresTarefas.jsx).
export default {
  mostrar: 'Mostrar indicadores',
  ocultar: 'Ocultar indicadores',
  hoje: {
    titulo: 'Tarefas finalizadas hoje',
    dica: 'Tarefas concluídas hoje, de qualquer data de vencimento, contra o que ainda falta do dia (abertas que vencem hoje). As atrasadas ficam à parte.',
    finalizadas: { one: 'finalizada hoje', other: 'finalizadas hoje' },
    outrasDatas: { zero: 'nenhuma de outra data', one: '{count} de outra data', other: '{count} de outras datas' },
    pendentes: { zero: 'nada pendente para hoje', one: '{count} pendente para hoje', other: '{count} pendentes para hoje' },
    atrasadas: { one: 'mais {count} em atraso', other: 'mais {count} em atraso' },
  },
  horas: {
    titulo: 'Horas x workload de hoje',
    dica: 'Feitas: horas lançadas no timer hoje. A fazer: horas das tarefas abertas que vencem hoje (estimativa, senão o tipo de tarefa, senão 1 h, como no Atividades). Capacidade: as horas por dia de cada pessoa na configuração do Atividades.',
    deCapacidade: 'de {h} de capacidade',
    semCapacidade: 'filtre um responsável para ver a capacidade',
    diaNaoUtil: 'hoje não é dia útil',
    feitas: '{h} feitas',
    aFazer: '{h} a fazer',
    livres: '{h} livres',
    acima: '{h} acima',
    semEstimativa: { one: '{count} tarefa sem estimativa', other: '{count} tarefas sem estimativa' },
    semEstimativaDica: 'Sem estimativa própria, a tarefa conta pelas horas do tipo de tarefa ou pelo padrão de 1 h.',
    atrasadas: { one: '{count} atrasada ({h}) fora da conta', other: '{count} atrasadas ({h}) fora da conta' },
    atrasadasDica: 'Tarefas abertas com vencimento antes de hoje. Não entram no workload de hoje.',
  },
  prioridade: {
    titulo: 'Tarefas por prioridade',
    dica: 'Tarefas abertas da tela, por prioridade.',
    urgentesOuAltas: 'urgentes ou altas, de {n} abertas',
    sem: 'Sem prioridade',
  },
}
