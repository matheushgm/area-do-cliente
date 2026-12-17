// Self-check do posicionamento do tour: node scripts/tour.check.mjs
import assert from 'node:assert/strict'
import { posicionar } from '../src/lib/tour.js'

const cartao = { l: 320, a: 180 }
const desk = { l: 1440, a: 900 }, cel = { l: 390, a: 844 }
const casos = {
  abaixo: [{ x: 300, y: 80, l: 600, a: 40 }, desk],
  acima: [{ x: 700, y: 820, l: 600, a: 60 }, desk],
  direita: [{ x: 260, y: 130, l: 400, a: 750 }, desk],
  esquerda: [{ x: 700, y: 10, l: 730, a: 880 }, desk],
  canto: [{ x: 1380, y: 20, l: 50, a: 36 }, desk],
  telaToda: [{ x: 12, y: 150, l: 366, a: 4000 }, cel],
  foraDaTela: [{ x: 12, y: 2000, l: 366, a: 80 }, cel],
  semAlvo: [null, cel],
}
for (const [nome, [alvo, tela]] of Object.entries(casos)) {
  const { recorte: r, cartao: c } = posicionar(alvo, cartao, tela)
  assert.ok(c.x >= 0 && c.y >= 0 && c.x + cartao.l <= tela.l && c.y + cartao.a <= tela.a, `${nome}: cartão fora da tela`)
  if (r) assert.ok(c.x >= r.x + r.l || c.x + cartao.l <= r.x || c.y >= r.y + r.a || c.y + cartao.a <= r.y, `${nome}: cartão cobre o destaque`)
  assert.equal(!r, ['foraDaTela', 'semAlvo'].includes(nome), nome)
}
console.log('tour ok')
