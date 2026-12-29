// Preferências de notificação (menu do avatar → Notificações, NotificacoesModal).
export default {
  menu: 'Notificações',
  titulo: 'Notificações no Google Chat',
  explicacao: 'Os avisos das tarefas e das otimizações chegam como mensagem direta do app VertaTask no Google Chat. Escolha quais você quer receber.',
  semChat: 'Ainda não achamos sua conversa com o VertaTask no Google Chat. Abra o Google Chat, procure o app VertaTask e mande uma mensagem para ele: a partir daí os avisos chegam.',
  tipos: {
    tarefa_mencao: 'Menções',
    tarefa_comentario: 'Comentários',
    tarefa_atribuida: 'Tarefas atribuídas a mim',
    otimizacao_campanha: 'Campanha com um anúncio só',
  },
  descricoes: {
    tarefa_mencao: 'Quando alguém marca você com @ num comentário.',
    tarefa_comentario: 'Comentários em tarefas que você segue ou de que é responsável.',
    tarefa_atribuida: 'Quando alguém põe você como responsável de uma tarefa.',
    otimizacao_campanha: 'Quando o único anúncio de uma campanha dos seus clientes passa do custo de corte e o agente precisa de você.',
  },
  erro: 'Não foi possível salvar: {erro}',
}
