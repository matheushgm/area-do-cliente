import { fmtCurrency } from './utils'

// Palavras-chave do Lab. Google Ads.
// Cada item de keywordGroups[].keywords[] é gravado como
//   { id, keyword, buscas, concorrencia, cpc }
// buscas = só dígitos ("1000"), concorrencia = 'Baixo' | 'Médio' | 'Alto' (em pt),
// cpc = texto como digitado, com vírgula decimal ("2,50"); vazio = não informado.
// Entradas antigas podem ter searches/competition: os leitores abaixo aceitam os dois.

export function buscasDe(k) {
  return Number(k?.buscas ?? k?.searches) || 0
}

export function concorrenciaDe(k) {
  return k?.concorrencia ?? k?.competition ?? ''
}

/** "2,50" | "2.50" | 2.5 → 2.5; vazio ou inválido → null. */
export function lerCpc(v) {
  if (v === null || v === undefined || v === '') return null
  const s = String(v).trim()
  // Com vírgula, o ponto é milhar ("1.234,50"); sem vírgula, o ponto é decimal ("2.50").
  const n = typeof v === 'number' ? v : Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Limpa o que é digitado no campo: só dígitos e uma vírgula, até 2 casas. */
export function limparCpc(texto) {
  const s = String(texto || '').replace(/\./g, ',').replace(/[^\d,]/g, '')
  const [inteiro, ...resto] = s.split(',')
  if (!resto.length) return inteiro
  return `${inteiro || '0'},${resto.join('').slice(0, 2)}`
}

/**
 * CPC médio das palavras com CPC preenchido, ponderado pelas buscas/mês
 * (a palavra com mais busca pesa mais, é onde vai a maior parte dos cliques).
 * Se nenhuma das palavras com CPC tem buscas, cai na média simples.
 * @returns {{ media: number|null, n: number, ponderada: boolean }}
 */
export function cpcMedio(keywords = []) {
  const comCpc = keywords
    .filter((k) => (k?.keyword || '').trim())
    .map((k) => ({ cpc: lerCpc(k.cpc), buscas: buscasDe(k) }))
    .filter((k) => k.cpc !== null)
  if (!comCpc.length) return { media: null, n: 0, ponderada: false }
  const pesoTotal = comCpc.reduce((acc, k) => acc + k.buscas, 0)
  if (pesoTotal > 0) {
    const soma = comCpc.reduce((acc, k) => acc + k.cpc * k.buscas, 0)
    return { media: soma / pesoTotal, n: comCpc.length, ponderada: true }
  }
  const soma = comCpc.reduce((acc, k) => acc + k.cpc, 0)
  return { media: soma / comCpc.length, n: comCpc.length, ponderada: false }
}

/** CPC em reais com centavos, no idioma da pessoa; sem valor = '—'. */
export function fmtCpc(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  return fmtCurrency(n, 2)
}
