// VertaTask: indicadores no topo da área de tarefas (IndicadoresTarefas.jsx).
export default {
  mostrar: 'Mostrar indicadores',
  ocultar: 'Ocultar indicadores',
  hoje: {
    titulo: 'Tarefas de hoje',
    dica: 'Tarefas que vencem hoje, com os filtros da tela, e quantas já foram concluídas. As atrasadas ficam à parte.',
    deN: 'de {n} concluídas',
    concluidas: { one: '{count} concluída', other: '{count} concluídas' },
    pendentes: { one: '{count} pendente', other: '{count} pendentes' },
    atrasadas: { one: 'mais {count} em atraso', other: 'mais {count} em atraso' },
  },
  horas: {
    titulo: 'Horas x workload da semana',
    dica: 'Feitas: horas lançadas no timer de segunda a domingo. A fazer: horas das tarefas abertas que vencem até domingo, atrasadas incluídas (estimativa, senão o tipo de tarefa, senão 1 h, como no Atividades). Capacidade: 5 dias úteis vezes as horas por dia de cada pessoa da configuração do Atividades.',
    deCapacidade: 'de {h} de capacidade',
    semCapacidade: 'filtre um responsável para ver a capacidade',
    feitas: '{h} feitas',
    aFazer: '{h} a fazer',
    livres: '{h} livres',
    acima: '{h} acima',
    semEstimativa: { one: '{count} tarefa sem estimativa', other: '{count} tarefas sem estimativa' },
    semEstimativaDica: 'Sem estimativa própria, a tarefa conta pelas horas do tipo de tarefa ou pelo padrão de 1 h.',
  },
  prioridade: {
    titulo: 'Tarefas por prioridade',
    dica: 'Tarefas abertas da tela, por prioridade.',
    urgentesOuAltas: 'urgentes ou altas, de {n} abertas',
    sem: 'Sem prioridade',
  },
}
