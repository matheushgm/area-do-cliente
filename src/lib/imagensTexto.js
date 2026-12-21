// Imagem dentro da descrição e dos comentários das tarefas (21/12/2026). O arquivo fica no bucket
// task-attachments (também é anexo da tarefa) e o texto guarda `![nome](<origem>/vt-anexo/<caminho>)`.
// Endereço completo de propósito: o ClickUp devolve igual na sincronização; um caminho relativo ele
// troca por um ícone genérico (conferido em 21/12/2026) e a imagem sumiria do VertaTask.
// Arquivo puro: importado pela tela, pelo editor, por api/ e pelos self-checks.

export const PREFIXO_IMAGEM = '/vt-anexo/'
export const BUCKET_IMAGENS = 'task-attachments'
const IMAGEM_MD = /!\[([^\]\n]*)\]\(([^()\s]+)\)/g

/** Caminho no bucket de um endereço `/vt-anexo/…` (de qualquer origem), ou null. */
export function caminhoDaImagem(src) {
  try {
    const u = new URL(String(src || ''), 'http://local')
    if (!u.pathname.startsWith(PREFIXO_IMAGEM)) return null
    const p = decodeURIComponent(u.pathname.slice(PREFIXO_IMAGEM.length))
    return p && !p.split('/').includes('..') ? p : null
  } catch {
    return null
  }
}

export const urlDaImagem = (caminho, origem) =>
  `${origem}${PREFIXO_IMAGEM}${String(caminho).split('/').map(encodeURIComponent).join('/')}`

/** Texto alternativo seguro para o Markdown (sem colchetes nem quebra). */
export const altDaImagem = (nome) => String(nome || 'imagem').replace(/[[\]\n\r]/g, ' ').trim() || 'imagem'

/** Troca o endereço das imagens do VertaTask: `trocar(caminho)` devolve o novo ou null (mantém). */
export function trocarImagens(md, trocar) {
  if (!md) return md
  return md.replace(IMAGEM_MD, (todo, alt, src) => {
    const c = caminhoDaImagem(src)
    const novo = c ? trocar(c) : null
    return novo ? `![${alt}](${novo})` : todo
  })
}

/** Para o comentário no ClickUp (texto puro): a imagem vira "📎 nome"; o arquivo já vai como anexo. */
export const imagensParaTexto = (md) =>
  md ? md.replace(IMAGEM_MD, (todo, alt, src) => (caminhoDaImagem(src) ? `📎 ${alt || 'imagem'}` : todo)) : md
