// VertaTask: indicators at the top of the task area (IndicadoresTarefas.jsx).
export default {
  mostrar: 'Show indicators',
  ocultar: 'Hide indicators',
  hoje: {
    titulo: 'Tasks finished today',
    dica: 'Tasks completed today, whatever their due date, against what is still left for the day (open tasks due today). Overdue tasks are counted apart.',
    finalizadas: { one: 'finished today', other: 'finished today' },
    outrasDatas: { zero: 'none from another date', one: '{count} from another date', other: '{count} from other dates' },
    pendentes: { zero: 'nothing left for today', one: '{count} left for today', other: '{count} left for today' },
    atrasadas: { one: 'plus {count} overdue', other: 'plus {count} overdue' },
  },
  horas: {
    titulo: "Hours vs today's workload",
    dica: 'Done: hours logged on the timer today. To do: hours of open tasks due today (estimate, else the task type, else 1 h, as in Activities). Capacity: each person’s hours per day from the Activities settings.',
    deCapacidade: 'of {h} capacity',
    semCapacidade: 'filter by assignee to see capacity',
    diaNaoUtil: 'today is not a workday',
    feitas: '{h} done',
    aFazer: '{h} to do',
    livres: '{h} free',
    acima: '{h} over',
    semEstimativa: { one: '{count} task without estimate', other: '{count} tasks without estimate' },
    semEstimativaDica: 'Without its own estimate, a task counts by its task type hours or the 1 h default.',
    atrasadas: { one: '{count} overdue ({h}) not counted', other: '{count} overdue ({h}) not counted' },
    atrasadasDica: 'Open tasks due before today. They are not part of today’s workload.',
  },
  prioridade: {
    titulo: 'Tasks by priority',
    dica: 'Open tasks on screen, by priority.',
    urgentesOuAltas: 'urgent or high, of {n} open',
    sem: 'No priority',
  },
}
