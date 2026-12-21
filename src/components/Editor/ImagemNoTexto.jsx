// Imagem dentro de um texto em Markdown (editor e leitura). A do VertaTask (`…/vt-anexo/<caminho>`)
// está num bucket privado: troca pelo link assinado do Storage, que vale 1 h (guardado por 50 min).
// Sem acesso ou link vencido (as antigas do ClickUp), vira um link com o nome. Clicar abre a mesma
// pré-visualização dos anexos (AnexoPreview); no editor (`link={false}`) o clique só seleciona.
import { useEffect, useState } from 'react'
import AnexoPreview from '../UI/AnexoPreview'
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
  // só http(s) e o arquivo local da imagem que está subindo: `javascript:` no href viraria código
  const seguro = /^(https?:|blob:)/i.test(String(src || '')) ? src : null
  const caminho = seguro ? caminhoDaImagem(seguro) : null
  const [url, setUrl] = useState(() => (caminho ? assinadas.get(caminho)?.url || null : seguro))
  const [falhou, setFalhou] = useState(false)
  const [vendo, setVendo] = useState(false)

  useEffect(() => {
    setFalhou(!seguro)
    if (!caminho) { setUrl(seguro); return undefined }
    let vivo = true
    assinar(caminho).then((u) => { if (!vivo) return; if (u) setUrl(u); else setFalhou(true) })
    return () => { vivo = false }
  }, [caminho, seguro])

  if (falhou && (!seguro || !link)) return <span className="md-imagem-falhou"><ImageOff aria-hidden="true" /> {alt || t('ui.editor.imagem')}</span>
  if (falhou) {
    return (
      <a href={seguro} target="_blank" rel="noopener noreferrer" className="md-imagem-falhou" title={t('ui.editor.imagemIndisponivel')}>
        <ImageOff aria-hidden="true" /> {alt || t('ui.editor.imagem')}
      </a>
    )
  }
  if (!url) return <span className="md-imagem-carregando" role="img" aria-label={alt || t('ui.editor.imagem')} />
  const img = <img src={url} alt={alt || t('ui.editor.imagem')} loading="lazy" onError={() => setFalhou(true)} className={enviando ? 'md-imagem-enviando' : undefined} />
  if (!link || enviando) return img
  const nome = alt || t('ui.editor.imagem')
  // a descrição em leitura é um botão que abre o editor: o clique e as teclas da imagem e da
  // pré-visualização (que vem por portal, mas sobe pela árvore do React) param aqui
  return (
    <span className="md-imagem" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {/* a própria imagem é o botão: um <button> em volta encolhe e, com max-width 100%, ela some */}
      <img
        src={url}
        alt={nome}
        loading="lazy"
        onError={() => setFalhou(true)}
        role="button"
        tabIndex={0}
        title={nome}
        className="md-imagem-clicavel"
        onClick={() => setVendo(true)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setVendo(true) } }}
      />
      {vendo && (
        <AnexoPreview
          anexos={[caminho ? { path: caminho, name: nome, type: 'image/*' } : { url, name: nome, type: 'image/*' }]}
          bucket={caminho ? BUCKET_IMAGENS : undefined}
          onFechar={() => setVendo(false)}
        />
      )}
    </span>
  )
}
