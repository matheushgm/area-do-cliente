import { useEffect, useId, useState } from 'react'
import { montarTitulo, pedirTitulo, largarTitulo, proximaOrdem } from '../lib/tituloAba'

// Título da aba do navegador (regras em src/lib/tituloAba.js). `partes` do mais específico ao
// mais geral, já traduzidas; vazias são ignoradas. `contador` > 0 vira "(n) " na frente.
// O AppLayout usa nivel 0 (rótulo do menu); a página usa o padrão 1 e vence.
export function useTituloAba(partes, { contador = 0, nivel = 1 } = {}) {
  const id = useId()
  const [ordem] = useState(proximaOrdem)
  const texto = montarTitulo(partes, contador)
  useEffect(() => { pedirTitulo(id, nivel, ordem, texto) }, [id, nivel, ordem, texto])
  useEffect(() => () => largarTitulo(id), [id])
}
