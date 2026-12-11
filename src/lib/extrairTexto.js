// Texto de uma transcrição enviada como arquivo, extraído no navegador (análise de calls do portal).
// .txt/.md direto; .docx (mammoth) e .pdf (pdfjs-dist) carregados só quando alguém escolhe um arquivo.
// Erro com `codigo`: 'doc' (Word 97-2003), 'formato', 'pdf_sem_texto' (escaneado), 'vazio', 'ler'.

export const ACEITOS = '.txt,.md,.docx,.pdf,.doc'

const erro = (codigo) => Object.assign(new Error(codigo), { codigo })

export function extensao(nome) {
  const m = /\.([a-z0-9]+)$/i.exec(String(nome || ''))
  return m ? m[1].toLowerCase() : ''
}

// Junta espaços repetidos e limita as linhas em branco seguidas a uma.
export function limparTexto(s) {
  return String(s || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

async function lerPdf(buffer) {
  const pdfjs = await import('pdfjs-dist')
  const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const doc = await pdfjs.getDocument({ data: buffer }).promise
  const paginas = []
  for (let i = 1; i <= doc.numPages; i++) {
    const { items } = await (await doc.getPage(i)).getTextContent()
    paginas.push(items.map((it) => it.str + (it.hasEOL ? '\n' : ' ')).join(''))
  }
  return paginas.join('\n\n')
}

async function lerDocx(buffer) {
  const mod = await import('mammoth/mammoth.browser.min.js')
  const mammoth = mod.default || mod
  const { value } = await mammoth.extractRawText({ arrayBuffer: buffer })
  return value
}

export async function extrairTexto(file) {
  const ext = extensao(file?.name)
  if (ext === 'doc') throw erro('doc')
  if (!['txt', 'md', 'docx', 'pdf'].includes(ext)) throw erro('formato')
  let bruto
  try {
    if (ext === 'txt' || ext === 'md') bruto = await file.text()
    else if (ext === 'docx') bruto = await lerDocx(await file.arrayBuffer())
    else bruto = await lerPdf(await file.arrayBuffer())
  } catch (e) {
    console.error('[extrairTexto]', e)
    throw erro('ler')
  }
  const texto = limparTexto(bruto)
  if (!texto) throw erro(ext === 'pdf' ? 'pdf_sem_texto' : 'vazio')
  return texto
}
