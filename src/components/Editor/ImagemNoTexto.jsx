// Imagem dentro de um texto em Markdown (editor e leitura). A do VertaTask (`…/vt-anexo/<caminho>`)
// está num bucket privado: troca pelo link assinado do Storage, que vale 1 h (guardado por 50 min).
// Sem acesso ou link vencido (as antigas do ClickUp), vira um link com o nome.
import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { getSignedUrl } from '../../lib/supabase'
import { caminhoDaImagem, BUCKET_IMAGENS } from '../../lib/imagensTexto'
import { useI18n } from '../../i18n'

const assinadas = new Map() // caminho → { url, ate }
async function assinar(caminho) {
  const guardada = assinadas.get(caminho)
  if (guardada && guardada.ate > Date.now()) return guardada.url
  const url = await getSignedUrl(BUCKET_IMAGENS, caminho).catch(() => null)
  if (url) assinadas.set(caminho, { url, ate: Date.now() + 50 * 60_000 })
  return url
}

export default function ImagemNoTexto({ src, alt, enviando = false, link = true }) {
  const { t } = useI18n()
  const caminho = caminhoDaImagem(src)
  const [url, setUrl] = useState(() => (caminho ? assinadas.get(caminho)?.url || null : src))
  const [falhou, setFalhou] = useState(false)

  useEffect(() => {
    setFalhou(false)
    if (!caminho) { setUrl(src); return undefined }
    let vivo = true
    assinar(caminho).then((u) => { if (!vivo) return; if (u) setUrl(u); else setFalhou(true) })
    return () => { vivo = false }
  }, [caminho, src])

  if (falhou) {
    return (
      <a href={src} target="_blank" rel="noopener noreferrer" className="md-imagem-falhou" title={t('ui.editor.imagemIndisponivel')}>
        <ImageOff aria-hidden="true" /> {alt || t('ui.editor.imagem')}
      </a>
    )
  }
  if (!url) return <span className="md-imagem-carregando" role="img" aria-label={alt || t('ui.editor.imagem')} />
  const img = <img src={url} alt={alt || t('ui.editor.imagem')} loading="lazy" onError={() => setFalhou(true)} className={enviando ? 'md-imagem-enviando' : undefined} />
  return link && !enviando ? <a href={url} target="_blank" rel="noopener noreferrer">{img}</a> : img
}
