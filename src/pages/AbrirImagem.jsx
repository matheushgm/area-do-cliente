// /vt-anexo/<caminho>: endereço das imagens coladas no texto das tarefas (src/lib/imagensTexto.js).
// O arquivo está num bucket privado; aqui, com a pessoa logada, troca pelo link assinado e vai até ele.
// É o que abre quando alguém clica na imagem no ClickUp ou copia o endereço.
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { getSignedUrl } from '../lib/supabase'
import { caminhoDaImagem, BUCKET_IMAGENS } from '../lib/imagensTexto'
import { useI18n } from '../i18n'

export default function AbrirImagem() {
  const { t } = useI18n()
  const { pathname } = useLocation()
  const [falhou, setFalhou] = useState(false)
  useEffect(() => {
    const caminho = caminhoDaImagem(pathname)
    if (!caminho) { setFalhou(true); return }
    getSignedUrl(BUCKET_IMAGENS, caminho).then((url) => (url ? window.location.replace(url) : setFalhou(true)))
  }, [pathname])
  return (
    <p className="p-8 text-sm text-rl-subtle">
      {falhou ? t('ui.editor.imagemNaoEncontrada') : t('ui.editor.abrindoImagem')}
    </p>
  )
}
