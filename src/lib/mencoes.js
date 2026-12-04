// Menções nos comentários de tarefa (@Nome_Sobrenome). Os avisos de menção vão para o Google Chat
// (api/_notificacoes_chat.js, migration 156); o sino que havia aqui saiu em 04/12/2026.

// Destaque das menções num texto markdown que vai para o MarkdownView (comentário de tarefa):
// @Nome_Sobrenome de quem é do time vira **@Nome Sobrenome**.
export function destacarMencoes(texto, membros = []) {
  if (!texto || !texto.includes('@') || !membros.length) return texto
  const porSlug = new Map(membros.map((m) => [m.name?.trim().replace(/\s+/g, '_'), m]))
  return texto.replace(/(^|[^\w[*])@([\p{L}\p{N}_.]+)/gu, (tudo, antes, bruto) => {
    let slug = bruto
    let sufixo = ''
    while (slug && /[.,;:!?]$/.test(slug)) { sufixo = slug.slice(-1) + sufixo; slug = slug.slice(0, -1) }
    const m = porSlug.get(slug)
    return m ? `${antes}**@${m.name}**${sufixo}` : tudo
  })
}
