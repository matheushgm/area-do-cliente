// Pessoas: cor e iniciais do avatar (PessoaAvatar) e slug das menções (@Nome_Sobrenome).
// Nasceu como src/lib/chat.js, no Chat do VertaTask, que saiu em 04/12/2026; o que ficou é usado
// pelas menções dos comentários de tarefa.

const CORES = ['#7b68ee', '#e0479e', '#08c7e0', '#f9a825', '#2ea44f', '#ff5722', '#4169e1', '#9c27b0', '#00897b', '#c2185b']

export function corDe(id = '') {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return CORES[h % CORES.length]
}

export function iniciaisDe(nome = '') {
  return nome.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?'
}

export const slugDe = (nome = '') => nome.trim().replace(/\s+/g, '_')

// Extrai ids mencionados no texto (@Nome_Sobrenome) a partir dos membros
export function extrairMencoes(texto, candidatos) {
  const ids = []
  for (const m of texto.matchAll(/@([\p{L}\p{N}_.]+)/gu)) {
    const slug = m[1].replace(/\.+$/, '') // "@Ana_Souza." no fim da frase
    const achado = candidatos.find((c) => slugDe(c.name) === slug)
    if (achado && !ids.includes(achado.id)) ids.push(achado.id)
  }
  return ids
}
