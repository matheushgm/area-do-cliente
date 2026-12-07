// VertaTask: indicators at the top of the task area (IndicadoresTarefas.jsx).
export default {
  mostrar: 'Show indicators',
  ocultar: 'Hide indicators',
  hoje: {
    titulo: "Today's tasks",
    dica: 'Tasks due today, with the filters on screen, and how many are done. Overdue tasks are counted apart.',
    deN: 'of {n} done',
    concluidas: { one: '{count} done', other: '{count} done' },
    pendentes: { one: '{count} pending', other: '{count} pending' },
    atrasadas: { one: 'plus {count} overdue', other: 'plus {count} overdue' },
  },
  horas: {
    titulo: 'Hours vs workload this week',
    dica: 'Done: hours logged on the timer from Monday to Sunday. To do: hours of open tasks due by Sunday, overdue included (estimate, else the task type, else 1 h, as in Activities). Capacity: 5 workdays times each person’s hours per day from the Activities settings.',
    deCapacidade: 'of {h} capacity',
    semCapacidade: 'filter by assignee to see capacity',
    feitas: '{h} done',
    aFazer: '{h} to do',
    livres: '{h} free',
    acima: '{h} over',
    semEstimativa: { one: '{count} task without estimate', other: '{count} tasks without estimate' },
    semEstimativaDica: 'Without its own estimate, a task counts by its task type hours or the 1 h default.',
  },
  prioridade: {
    titulo: 'Tasks by priority',
    dica: 'Open tasks on screen, by priority.',
    urgentesOuAltas: 'urgent or high, of {n} open',
    sem: 'No priority',
  },
}
