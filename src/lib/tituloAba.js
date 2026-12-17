// Título da aba do navegador nas telas internas. Regras (pedido do Matheus, 17/12/2026):
// o mais específico vem primeiro (o Chrome corta o fim), partes separadas por " · ",
// sem "Verta" no fim (o favicon já diz o app) e contador "(n)" na frente só onde há ação.
// Puro: o hook useTituloAba registra e este arquivo decide qual título vale.

export const PADRAO = 'Verta'
const SEP = ' · '
const MAX_PARTE = 18
const MAX_CLIENTE = 16
const LIGACOES = new Set(['a', 'o', 'as', 'os', 'e', 'de', 'da', 'do', 'das', 'dos', '&'])
const SUFIXO_EMPRESA = /[\s,.-]+(ltda|s\.?\/?a\.?|me|epp|eireli)\.?$/i

export function encurtar(texto, max = MAX_PARTE) {
  const s = String(texto ?? '').replace(/\s+/g, ' ').trim()
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s
}

// Nome do cliente: sem LTDA/S.A., até 2 palavras (sem contar "de", "da"...), no máximo 16 caracteres.
export function nomeCurto(nome) {
  const palavras = String(nome ?? '').replace(SUFIXO_EMPRESA, '').trim().split(/\s+/).filter(Boolean)
  const saida = []
  let fortes = 0
  for (const p of palavras) {
    if (fortes === 2) break
    saida.push(p)
    if (!LIGACOES.has(p.toLowerCase())) fortes += 1
  }
  while (saida.length > 1 && LIGACOES.has(saida[saida.length - 1].toLowerCase())) saida.pop()
  return encurtar(saida.join(' '), MAX_CLIENTE)
}

export function montarTitulo(partes, contador) {
  const p = (partes || []).filter(Boolean).map((x) => encurtar(x))
  if (!p.length) return null
  return `${contador > 0 ? `(${contador}) ` : ''}${p.join(SEP)}`
}

// Quem pede título: o AppLayout (nível 0, rótulo do menu) e a página (nível 1). Vale o de nível
// maior; empate, o que montou por último. Sem nenhum, PADRAO.
const pedidos = new Map()
let ordem = 0
export const proximaOrdem = () => ++ordem

export function pedirTitulo(id, nivel, ordemDoPedido, texto) {
  pedidos.set(id, { nivel, ordem: ordemDoPedido, texto })
  aplicar()
}

export function largarTitulo(id) {
  pedidos.delete(id)
  aplicar()
}

export function tituloVencedor(lista) {
  let melhor = null
  for (const p of lista) {
    if (!p.texto) continue
    if (!melhor || p.nivel > melhor.nivel || (p.nivel === melhor.nivel && p.ordem > melhor.ordem)) melhor = p
  }
  return melhor?.texto || PADRAO
}

function aplicar() {
  if (typeof document !== 'undefined') document.title = tituloVencedor(pedidos.values())
}
