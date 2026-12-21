// Imagem no meio do texto do editor (`![nome](endereço)` no Markdown). Sem JSX: markdownConfig.js
// importa este arquivo e roda também em Node (self-checks e teste de ida e volta).
// Enquanto a imagem colada sobe, o endereço é um `blob:` local: aparece esmaecida e não vai para
// o Markdown (salvar no meio do envio não grava um endereço que só existe nesta aba).
import { createElement } from 'react'
import { DecoratorNode } from 'lexical'

export class ImagemNode extends DecoratorNode {
  // Componente que desenha a imagem; o LexicalMarkdownEditor troca pelo que resolve o link assinado.
  static componente = 'img'

  static getType() {
    return 'vt-imagem'
  }

  static clone(node) {
    return new ImagemNode(node.__src, node.__alt, node.__key)
  }

  static importJSON(json) {
    return $createImagemNode(json.src, json.alt)
  }

  constructor(src, alt, key) {
    super(key)
    this.__src = src || ''
    this.__alt = alt || ''
  }

  exportJSON() {
    return { ...super.exportJSON(), type: 'vt-imagem', version: 1, src: this.__src, alt: this.__alt }
  }

  getSrc() {
    return this.getLatest().__src
  }

  getAlt() {
    return this.getLatest().__alt
  }

  setSrc(src) {
    this.getWritable().__src = src
  }

  enviando() {
    return this.getSrc().startsWith('blob:')
  }

  createDOM() {
    const el = document.createElement('span')
    el.className = 'md-imagem'
    return el
  }

  updateDOM() {
    return false
  }

  isInline() {
    return true
  }

  getTextContent() {
    return this.enviando() ? '' : `![${this.__alt}](${this.__src})`
  }

  decorate() {
    return createElement(ImagemNode.componente, { src: this.__src, alt: this.__alt, enviando: this.__src.startsWith('blob:') })
  }
}

export function $createImagemNode(src, alt) {
  return new ImagemNode(src, alt)
}

export const $isImagemNode = (node) => node instanceof ImagemNode
