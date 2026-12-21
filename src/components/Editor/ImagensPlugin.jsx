// Colar (Ctrl+V) ou arrastar imagem para dentro do editor. A imagem aparece na hora, esmaecida, com o
// arquivo local; `onImagem(file)` sobe o arquivo e devolve { src, alt } (ou null, e ela sai do texto).
// Só arquivos de imagem: texto colado e outros arquivos seguem o caminho de sempre.
// `registrar(fn)` entrega a mesma inserção ao botão de imagem da barra do MarkdownEditor.
import { useEffect } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { mergeRegister } from '@lexical/utils'
import {
  $getNodeByKey, $getRoot, $getSelection, $insertNodes, $isRangeSelection,
  COMMAND_PRIORITY_HIGH, DRAGOVER_COMMAND, DROP_COMMAND, PASTE_COMMAND,
} from 'lexical'
import { $createImagemNode } from './ImagemNode.js'

const imagensDe = (dados) => Array.from(dados?.files || []).filter((f) => f.type.startsWith('image/'))

export default function ImagensPlugin({ onImagem, registrar = null }) {
  const [editor] = useLexicalComposerContext()

  useEffect(() => {
    function inserir(arquivos) {
      for (const arquivo of arquivos) {
        const local = URL.createObjectURL(arquivo)
        let chave = null
        editor.update(() => {
          const sel = $getSelection()
          if (!$isRangeSelection(sel)) $getRoot().selectEnd()
          const no = $createImagemNode(local, arquivo.name)
          $insertNodes([no])
          chave = no.getKey()
        })
        Promise.resolve(onImagem(arquivo)).catch(() => null).then((r) => {
          editor.update(() => {
            const no = chave && $getNodeByKey(chave)
            if (!no) return
            if (r?.src) no.setSrc(r.src)
            else no.remove()
          })
          URL.revokeObjectURL(local)
        })
      }
    }
    registrar?.((arquivos) => inserir(arquivos.filter((f) => f.type.startsWith('image/'))))
    return mergeRegister(
      () => registrar?.(null),
      editor.registerCommand(PASTE_COMMAND, (e) => {
        const arquivos = imagensDe(e?.clipboardData)
        if (!arquivos.length) return false
        e.preventDefault()
        inserir(arquivos)
        return true
      }, COMMAND_PRIORITY_HIGH),
      editor.registerCommand(DRAGOVER_COMMAND, (e) => {
        if (!Array.from(e?.dataTransfer?.items || []).some((i) => i.kind === 'file')) return false
        e.preventDefault()
        return true
      }, COMMAND_PRIORITY_HIGH),
      editor.registerCommand(DROP_COMMAND, (e) => {
        const arquivos = imagensDe(e?.dataTransfer)
        if (!arquivos.length) return false
        e.preventDefault()
        inserir(arquivos)
        return true
      }, COMMAND_PRIORITY_HIGH),
    )
  }, [editor, onImagem, registrar])

  return null
}
