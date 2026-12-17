// Etapas da Central de anúncios, calculadas do que o anúncio já tem gravado
// (debriefing.ads[]): nada aqui é um campo novo, e ninguém muda a etapa à mão.
// Puro, sem imports: roda no Node (scripts/etapas_central.check.mjs).

// Fases e etapas na ordem da barra. `time: true` = a vez é do time (número em azul).
export const FASES_CENTRAL = [
  { id: 'roteiro', etapas: [
    { id: 'roteiro_revisar', time: true },
    { id: 'roteiro_revisao', time: true },
    { id: 'roteiro_cliente', time: false },
    { id: 'roteiro_ajustar', time: true },
  ] },
  { id: 'peca', etapas: [
    { id: 'peca_produzir', time: true },
    { id: 'peca_pronta', time: true },
    { id: 'peca_cliente', time: false },
    { id: 'peca_ajustar', time: true },
  ] },
  { id: 'veiculacao', etapas: [
    { id: 'subir', time: true },
    { id: 'no_ar', time: false },
    { id: 'encerrado', time: false },
  ] },
]

export const ETAPAS_CENTRAL = FASES_CENTRAL.flatMap((f) => f.etapas)

const temPeca = (ad) => Boolean((ad?.url || '').trim() || ad?.attachmentPath || ad?.arquivos?.length)

export function etapaDoAnuncio(ad) {
  const status = ad?.status || 'para_subir'
  if (status === 'em_andamento') return 'no_ar'
  if (status === 'finalizado') return 'encerrado'
  if (temPeca(ad)) {
    const ap = ad.aprovacao?.status
    if (ap === 'aprovado') return 'subir'
    if (ap === 'pendente') return 'peca_cliente'
    if (ap === 'reprovado') return 'peca_ajustar'
    return 'peca_pronta'
  }
  const cp = ad?.copyAprovacao?.status
  if (cp === 'revisao') return 'roteiro_revisao'
  if (cp === 'pendente') return 'roteiro_cliente'
  if (cp === 'reprovado' || cp === 'reprovado_interno') return 'roteiro_ajustar'
  if (cp === 'aprovado' || status === 'aprovado_edicao') return 'peca_produzir'
  // Sem roteiro nem peça (cadastro manual): o que falta é a peça.
  if (!String(ad?.copy || '').trim()) return 'peca_produzir'
  return 'roteiro_revisar'
}

// Desde quando o anúncio está na etapa (ISO), para o "há N dias" da lista.
export function desdeQuando(ad, etapa = etapaDoAnuncio(ad)) {
  const c = ad?.copyAprovacao || {}
  const a = ad?.aprovacao || {}
  const porEtapa = {
    roteiro_revisao: c.enviadoEm,
    roteiro_cliente: c.revisao?.decididoEm || c.enviadoEm,
    roteiro_ajustar: c.decididoEm,
    peca_produzir: c.decididoEm,
    peca_cliente: a.enviadoEm,
    peca_ajustar: a.decididoEm,
    subir: a.decididoEm,
    no_ar: ad?.startedAt,
    encerrado: ad?.finishedAt,
  }
  return porEtapa[etapa] || ad?.updatedAt || ad?.createdAt || ad?.addedAt || null
}

const limpar = (s) => String(s || '')
  .replace(/\*\*|__/g, '')
  .replace(/^[\s:*\-–—"“”']+|["“”'\s]+$/g, '')
  .trim()

// Primeira frase útil do roteiro: o texto do GANCHO (rótulo em linha própria ou
// na mesma linha); sem o rótulo, a primeira linha que não é cabeçalho do time.
export function ganchoDoRoteiro(copy) {
  const linhas = String(copy || '').split('\n')
  for (let i = 0; i < linhas.length; i++) {
    const m = /^\s*\*\*\s*gancho\b[^*]*\*\*\s*:?\s*(.*)$/i.exec(linhas[i])
    if (!m) continue
    const resto = limpar(m[1])
    if (resto) return resto
    const prox = linhas.slice(i + 1).find((l) => l.trim())
    return limpar(prox)
  }
  const cabecalho = /^\s*(#|\||\*\*\s*(quem|quando|etapa)\b)/i
  return limpar(linhas.find((l) => l.trim() && !cabecalho.test(l)))
}

// Etapa do funil escrita no cabeçalho do roteiro ("# ROT07 | Fundo | …",
// "**Etapa:** Remarketing"). Valor em português, como o agente escreve.
export function funilDoRoteiro(copy) {
  const topo = String(copy || '').split('\n').slice(0, 2).join(' ')
  const m = /\b(topo|meio|fundo|remarketing)\b/i.exec(topo)
  return m ? m[1].toLowerCase() : null
}
