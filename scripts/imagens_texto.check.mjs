// Self-check da imagem na descrição e nos comentários (src/lib/imagensTexto.js + nó de imagem do editor).
//   node scripts/imagens_texto.check.mjs [descricoes.json]
// O arquivo opcional é uma lista de textos reais (ex.: descrições com imagem do banco) e cada um
// precisa voltar idêntico da ida e volta pelo editor.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createHeadlessEditor } from '@lexical/headless'
import { $getRoot } from 'lexical'
import { EDITOR_NODES, $markdownParaEditor, $editorParaMarkdown } from '../src/components/Editor/markdownConfig.js'
import { $isImagemNode, $createImagemNode } from '../src/components/Editor/ImagemNode.js'
import { caminhoDaImagem, urlDaImagem, altDaImagem, trocarImagens, imagensParaTexto } from '../src/lib/imagensTexto.js'

// endereço
const url = urlDaImagem('b4c6-uuid/1700000000-print_1.png', 'https://app.revenuelab.com.br')
assert.equal(url, 'https://app.revenuelab.com.br/vt-anexo/b4c6-uuid/1700000000-print_1.png')
assert.equal(caminhoDaImagem(url), 'b4c6-uuid/1700000000-print_1.png')
assert.equal(caminhoDaImagem('http://localhost:5173/vt-anexo/a/b.png'), 'a/b.png')
assert.equal(caminhoDaImagem('https://t9.p.clickup-attachments.com/x/y.png'), null)
assert.equal(caminhoDaImagem('https://app.revenuelab.com.br/vt-anexo/a/../../b.png'), null)
assert.equal(caminhoDaImagem('nada'), null)
assert.equal(caminhoDaImagem(urlDaImagem('a/nome com espaço.png', 'http://o')), 'a/nome com espaço.png')
assert.equal(altDaImagem('foto [1]\n.png'), 'foto  1  .png')

// troca no texto
const md = `x ![a.png](${url}) y ![c](https://clickup.com/c.png)`
assert.equal(trocarImagens(md, (c) => `https://assinada/${c}`), 'x ![a.png](https://assinada/b4c6-uuid/1700000000-print_1.png) y ![c](https://clickup.com/c.png)')
assert.equal(trocarImagens(md, () => null), md)
assert.equal(imagensParaTexto(md), 'x 📎 a.png y ![c](https://clickup.com/c.png)')

// ida e volta pelo editor
function idaEVolta(texto) {
  const ed = createHeadlessEditor({ nodes: EDITOR_NODES, onError: (e) => { throw e } })
  ed.update(() => { $getRoot().clear(); $markdownParaEditor(texto) }, { discrete: true })
  return ed.getEditorState().read(() => {
    let imagens = 0
    const andar = (n) => { if ($isImagemNode(n)) imagens++; n.getChildren?.().forEach(andar) }
    andar($getRoot())
    return { md: $editorParaMarkdown(), imagens }
  })
}
const casos = [
  [`Antes\n\n![print 1.png](${url})\n\nDepois`, 1],
  ['No meio ![a](https://x.com/a.png) e [link](https://y.com) **negrito**', 1],
  ['- item ![i](https://x/y.png)\n- outro', 1],
  ['sem imagem [x](http://a)', 0],
  ['![com espaço](http://a b.png) fica texto', 0],
  ['![x](javascript:alert%281%29) e ![y](javascript:void0) ficam texto', 0],
  ['![](data:image/svg+xml,%3Csvg%3E) fica texto', 0],
]
for (const [texto, imagens] of casos) {
  const r = idaEVolta(texto)
  assert.equal(r.md, texto)
  assert.equal(r.imagens, imagens, texto)
}

// imagem ainda subindo (blob:) não vai para o Markdown
{
  const ed = createHeadlessEditor({ nodes: EDITOR_NODES, onError: (e) => { throw e } })
  ed.update(() => { $getRoot().clear(); $markdownParaEditor('Texto ') }, { discrete: true })
  ed.update(() => { $getRoot().getFirstChild().append($createImagemNode('blob:http://x/1', 'a.png')) }, { discrete: true })
  assert.equal(ed.getEditorState().read(() => $editorParaMarkdown()).trim(), 'Texto')
}

const arq = process.argv[2]
if (arq) {
  const textos = JSON.parse(fs.readFileSync(arq, 'utf8'))
  let iguais = 0, imagens = 0
  const diferentes = []
  for (const t of textos) { const r = idaEVolta(t); imagens += r.imagens; if (r.md === t) iguais++; else diferentes.push([t, r.md]) }
  console.log(`${textos.length} textos reais: ${iguais} iguais, ${diferentes.length} diferentes, ${imagens} imagens viraram nó`)
  for (const [a, b] of diferentes.slice(0, 3)) console.log('  antes :', JSON.stringify(a).slice(0, 240), '\n  depois:', JSON.stringify(b).slice(0, 240))
}
console.log('imagens_texto ok')
