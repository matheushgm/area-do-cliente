export default {
  menu: 'Notifications',
  titulo: 'Notifications in Google Chat',
  explicacao: 'Task and optimization alerts arrive as a direct message from the VertaTask app in Google Chat. Choose which ones you want.',
  semChat: "We haven't found your conversation with VertaTask in Google Chat yet. Open Google Chat, find the VertaTask app and send it a message: alerts will arrive from then on.",
  tipos: {
    tarefa_mencao: 'Mentions',
    tarefa_comentario: 'Comments',
    tarefa_atribuida: 'Tasks assigned to me',
    otimizacao_campanha: 'Campaign down to one ad',
  },
  descricoes: {
    tarefa_mencao: 'When someone @mentions you in a comment.',
    tarefa_comentario: "Comments on tasks you follow or are assigned to.",
    tarefa_atribuida: 'When someone makes you the assignee of a task.',
    otimizacao_campanha: "When the only ad in one of your clients' campaigns goes over the cut-off cost and the agent needs you.",
  },
  erro: "Couldn't save: {erro}",
}
