// Onde fica o destaque e o cartão de um passo do tour (src/components/UI/Tour.jsx). Puro.
// Self-check: node scripts/tour.check.mjs
const FOLGA = 12 // entre o destaque e o cartão
const MARGEM = 12 // até a borda da tela
const RESPIRO = 6 // o destaque passa um pouco do elemento
const entre = (n, min, max) => Math.max(min, Math.min(n, max))

/**
 * alvo = { x, y, l, a } do elemento na tela (ou null); cartao e tela = { l, a }.
 * Devolve { recorte: { x, y, l, a } | null, cartao: { x, y } }, sempre dentro da tela.
 */
export function posicionar(alvo, cartao, tela) {
  const x0 = alvo && Math.max(0, alvo.x - RESPIRO), y0 = alvo && Math.max(0, alvo.y - RESPIRO)
  const x1 = alvo && Math.min(tela.l, alvo.x + alvo.l + RESPIRO), y1 = alvo && Math.min(tela.a, alvo.y + alvo.a + RESPIRO)
  if (!alvo || x1 <= x0 || y1 <= y0) return { recorte: null, cartao: { x: Math.max(0, (tela.l - cartao.l) / 2), y: Math.max(0, (tela.a - cartao.a) / 2) } }
  const recorte = { x: x0, y: y0, l: x1 - x0, a: y1 - y0 }
  const x = entre(x0, MARGEM, Math.max(MARGEM, tela.l - cartao.l - MARGEM))
  const y = entre(y0, MARGEM, Math.max(MARGEM, tela.a - cartao.a - MARGEM))
  const cabe = (espaco, tamanho) => espaco >= tamanho + FOLGA + MARGEM
  if (cabe(tela.a - y1, cartao.a)) return { recorte, cartao: { x, y: y1 + FOLGA } }
  if (cabe(y0, cartao.a)) return { recorte, cartao: { x, y: y0 - FOLGA - cartao.a } }
  if (cabe(tela.l - x1, cartao.l)) return { recorte, cartao: { x: x1 + FOLGA, y } }
  if (cabe(x0, cartao.l)) return { recorte, cartao: { x: x0 - FOLGA - cartao.l, y } }
  // elemento do tamanho da tela (lista no celular): destaca só o começo e o cartão fica no rodapé
  const yc = Math.max(MARGEM, tela.a - cartao.a - MARGEM)
  return { recorte: { ...recorte, a: Math.max(0, yc - FOLGA - y0) }, cartao: { x, y: yc } }
}
