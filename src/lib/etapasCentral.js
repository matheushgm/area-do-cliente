// Etapas da Central de anúncios, calculadas do que o anúncio já tem gravado
// (debriefing.ads[]): nada aqui é um campo novo, e ninguém muda a etapa à mão.
// Puro, sem imports: roda no Node (scripts/etapas_central.check.mjs).

// Fases e etapas na ordem da barra. `time: true` = a vez é do time (número em azul).
export const FASES_CENTRAL = [
  { id: 'roteiro', etapas: [
    // Revisão = o time ainda não conferiu o texto, esteja ele numa leva ou não.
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
  if (cp === 'pendente') return 'roteiro_cliente'
  if (cp === 'reprovado' || cp === 'reprovado_interno') return 'roteiro_ajustar'
  if (cp === 'aprovado' || status === 'aprovado_edicao') return 'peca_produzir'
  // Sem roteiro nem peça: o rascunho (novo anúncio que começa pelo roteiro) espera o texto; o resto, a peça.
  if (!String(ad?.copy || '').trim()) return status === 'rascunho' ? 'roteiro_revisao' : 'peca_produzir'
  return 'roteiro_revisao' // sem leva ou numa leva de revisão interna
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

// Rótulo do texto falado no começo da linha: "**GANCHO (0 a 5s)**", "**Mensagem:** texto", "**CTA da arte:**".
const ROTULO_FALADO = /^\s*\*\*\s*(gancho|mensagem|cta)\b[^*]*\*\*\s*:?\s*(.*)$/i
// Linha do cabeçalho do time ("**Mensagem:** Prova · **Gancho:** Dilema"): outro rótulo na mesma linha.
const outroRotulo = (resto) => /\*\*[^*]+:\s*\*\*|\*\*[^*]+\*\*\s*:/.test(resto)
// Fim de uma seção: outro rótulo em negrito, título, divisória ou tabela.
const FIM_SECAO = /^\s*(\*\*[^*]+\*\*|#|---|\|)/

// Gancho, Mensagem e CTA do roteiro, na ordem, a partir do primeiro GANCHO (o que vem antes é o
// cabeçalho do time). [{ rotulo: 'gancho' | 'mensagem' | 'cta', texto }]; roteiro sem rótulos = [].
export function secoesDoRoteiro(copy) {
  const secoes = []
  let atual = null
  for (const linha of String(copy || '').split('\n')) {
    const m = ROTULO_FALADO.exec(linha)
    const rotulo = m && !outroRotulo(m[2]) && m[1].toLowerCase()
    if (rotulo && (secoes.length || rotulo === 'gancho')) {
      atual = { rotulo, linhas: [m[2]] }
      secoes.push(atual)
    } else if (atual && FIM_SECAO.test(linha)) {
      atual = null
    } else if (atual) {
      atual.linhas.push(linha)
    }
  }
  return secoes
    .map((x) => ({ rotulo: x.rotulo, texto: limpar(x.linhas.join('\n').trim()) }))
    .filter((x) => x.texto)
}

// Primeira frase útil do roteiro: o texto do GANCHO; sem o rótulo, a primeira
// linha que não é cabeçalho do time.
export function ganchoDoRoteiro(copy) {
  const gancho = secoesDoRoteiro(copy).find((x) => x.rotulo === 'gancho')
  if (gancho) return gancho.texto.split('\n').find((l) => l.trim())?.trim() || ''
  const cabecalho = /^\s*(#|\||\*\*\s*(quem|quando|etapa|mensagem|gancho)\b)/i
  return limpar(String(copy || '').split('\n').find((l) => l.trim() && !cabecalho.test(l)))
}

// O que aconteceu com o anúncio, em ordem: [{ id, quando, nome? }]. Só o que ficou gravado.
export function andamentoDoAnuncio(ad) {
  const c = ad?.copyAprovacao || {}
  const a = ad?.aprovacao || {}
  const revisao = c.revisao || {}
  const ev = [
    { id: 'criado', quando: ad?.createdAt || ad?.addedAt },
    { id: 'enviadoRevisao', quando: (c.etapa === 'interna' || c.revisao || c.status === 'revisao') && c.enviadoEm },
    c.status === 'reprovado_interno'
      ? { id: 'revisaoReprovou', quando: revisao.decididoEm || c.decididoEm, nome: revisao.por?.nome }
      : { id: 'revisado', quando: revisao.decididoEm, nome: revisao.por?.nome },
    c.status === 'aprovado' && { id: c.editado ? 'clienteAprovouAjuste' : 'clienteAprovou', quando: c.decididoEm },
    c.status === 'reprovado' && { id: 'clienteReprovou', quando: c.decididoEm },
    { id: 'pecaEnviada', quando: a.enviadoEm },
    a.status === 'aprovado' && { id: 'pecaAprovada', quando: a.decididoEm },
    a.status === 'reprovado' && { id: 'pecaReprovada', quando: a.decididoEm },
    { id: 'noAr', quando: ad?.startedAt },
    { id: 'encerrado', quando: ad?.finishedAt },
  ]
  return ev.filter((x) => x && x.quando).sort((x, y) => String(x.quando).localeCompare(String(y.quando)))
}

// Etapa do funil escrita no cabeçalho do roteiro ("# ROT07 | Fundo | …",
// "**Etapa:** Remarketing"). Valor em português, como o agente escreve.
export function funilDoRoteiro(copy) {
  const topo = String(copy || '').split('\n').slice(0, 2).join(' ')
  const m = /\b(topo|meio|fundo|remarketing)\b/i.exec(topo)
  return m ? m[1].toLowerCase() : null
}

// "Voltar uma etapa": o que desfazer no anúncio para ele voltar. null = não volta (roteiro aprovado
// ou reprovado, peça reprovada e peça pronta: a decisão fica, ou a peça se tira pela lista de arquivos).
// { patch, para, levaId?, apagaDecisao? }: levaId = tirar o anúncio dessa leva (quem grava mexe nas levas).
export function voltaDaEtapa(ad, etapa = etapaDoAnuncio(ad)) {
  let volta = null
  if (etapa === 'encerrado') volta = { patch: { status: 'em_andamento', finishedAt: null } }
  else if (etapa === 'no_ar') volta = { patch: { status: 'para_subir', startedAt: null } }
  else if (etapa === 'subir') volta = { patch: { aprovacao: null }, apagaDecisao: true }
  else if (etapa === 'peca_cliente') volta = { patch: { aprovacao: null } }
  else if ((etapa === 'roteiro_cliente' || etapa === 'roteiro_revisao') && ad?.copyAprovacao?.levaId) {
    volta = { patch: { copyAprovacao: null }, levaId: ad.copyAprovacao.levaId }
  }
  return volta && { ...volta, para: etapaDoAnuncio({ ...ad, ...volta.patch }) }
}
