// GERADO por scripts/sync-playbook-vendor.mjs a partir de src/lib/topoSubstituto.js.
// NÃO EDITE AQUI: a alteração se perde na próxima geração. Edite o original.
// Troca do vídeo fraco de topo por um Reel que já está no Instagram do cliente (23/12/2026).
// Regras puras: o que serve, em que ordem e como a escolha é gravada. Sem imports, porque três lugares
// usam este arquivo: a Central, o painel do Dashboard (cópia em public/dash-teste/vendor) e o
// Escritório dos Agentes, que faz a busca e a troca (lib/topoSubstituto.mjs, lido do clone da main).
// Self-check: node scripts/topo_substituto.check.mjs

export const DIAS_RECENTE = 90
export const VIEWS_MINIMAS = 200 // com menos que isso a taxa de quem pula o Reel oscila demais
export const MAX_OPCOES = 3
const DIA = 864e5

/** "DaXqqhpxeCy" a partir de https://www.instagram.com/reel/DaXqqhpxeCy/ (ou /p/, /tv/). */
export const codigoDoLink = (url) => String(url || '').match(/instagram\.com\/(?:[\w.]+\/)?(?:reel|reels|p|tv)\/([\w-]+)/)?.[1] || null

const limpo = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const inicioDoTexto = (s) => { const t = limpo(s).replace(/[^a-z0-9]+/g, ' ').trim(); return t.length >= 40 ? t.slice(0, 60) : null }

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const PRAZO_CURTO = /\b(so hoje|somente hoje|e hoje|e amanha|ultimo dia|ultimos dias|ultimas horas|(neste|nesse|este|esse) (sabado|domingo|fim de semana|feriado)|(nesta|nessa|esta|essa) (segunda|terca|quarta|quinta|sexta|semana))\b/
// Campanhas com fim conhecido (mês-dia): depois dele o post venceu.
const EPOCAS_COM_FIM = [
  [/\b(black friday|operacao black|esquenta black|black november|novembro black|black days?|black week)\b/, '11-30'],
  [/\b(natal|natalin\w+|papai noel)\b/, '12-25'], [/\bdia das criancas\b/, '10-12'], [/\bdia dos pais\b/, '08-15'],
  [/\bdia dos namorados\b/, '06-12'], [/\bdia das maes\b/, '05-15'],
]
const OFERTA = /r\$|\b(promoc\w+|ofertas?|descontos?|condic\w+ especia\w+|fecha mes|virada de chave|fim de ano|\d+x)\b/
const EPOCA = /\b(black friday|natal|natalin\w+|reveillon|ano novo|carnaval|pascoa|dia d[aeo]s? (maes?|pais?|namorados|criancas|mulher|consumidor|cliente)|festa junina|sao joao|volta as aulas|copa|halloween|13o|decimo terceiro)\b/

/** Datas citadas na legenda. Sem ano, vale a primeira ocorrência a partir da publicação. */
export function datasDaLegenda(legenda, publicadoEm) {
  const t = limpo(legenda)
  const base = new Date(publicadoEm).getTime() - 7 * DIA
  const out = []
  const add = (d, m, a) => {
    if (d < 1 || d > 31 || m < 1 || m > 12) return
    let ano = a ? Number(a) + (a.length === 2 ? 2000 : 0) : new Date(base).getUTCFullYear()
    if (!a && Date.UTC(ano, m - 1, d) < base) ano += 1
    out.push(Date.UTC(ano, m - 1, d))
  }
  for (const x of t.matchAll(/(?<![\d/])(\d{2})\/(\d{2})(?:\/(\d{4}|\d{2}))?(?![\d/])/g)) add(+x[1], +x[2], x[3])
  for (const x of t.matchAll(new RegExp(`\\b(\\d{1,2}) de (${MESES.join('|')})(?: de (\\d{4}))?\\b`, 'g'))) add(+x[1], MESES.indexOf(x[2]) + 1, x[3])
  return out
}

/** Por que este post não serve ('data' | 'epoca' | 'prazo') ou null. Data que ainda vem passa, com alerta. */
export function vencido(legenda, publicadoEm, hoje) {
  const datas = datasDaLegenda(legenda, publicadoEm)
  if (datas.length && Math.max(...datas) < Date.parse(hoje)) return 'data'
  const t = limpo(legenda), inicio = new Date(publicadoEm).getTime() - 7 * DIA
  for (const [re, fim] of EPOCAS_COM_FIM) {
    if (!re.test(t)) continue
    let ate = Date.parse(`${new Date(inicio).getUTCFullYear()}-${fim}`)
    if (ate < inicio) ate = Date.parse(`${new Date(inicio).getUTCFullYear() + 1}-${fim}`)
    if (ate < Date.parse(hoje)) return 'epoca'
  }
  return PRAZO_CURTO.test(t) ? 'prazo' : null
}

/** O que o agente precisa conferir antes de propor. */
export function alertasDe(legenda, publicadoEm) {
  const epoca = limpo(legenda).match(EPOCA)?.[0]
  return [OFERTA.test(limpo(legenda)) && 'cita oferta, preço ou condição: confira se ainda vale', epoca && `cita época do ano: ${epoca}`, datasDaLegenda(legenda, publicadoEm).length > 0 && 'cita uma data que ainda não passou'].filter(Boolean)
}

/** Tudo que já virou anúncio na conta: pelo id do post, pelo código do link, pelo código no nome e pelo começo do texto. */
export function indiceDeAnunciados(anuncios = []) {
  const ids = new Set(), codigos = new Set(), textos = new Set(), nomes = []
  for (const a of anuncios) {
    const c = a.creative || {}
    for (const id of [c.source_instagram_media_id, c.effective_instagram_media_id]) if (id) ids.add(String(id))
    const cod = codigoDoLink(c.instagram_permalink_url)
    if (cod) codigos.add(cod)
    const t = inicioDoTexto(c.body)
    if (t) textos.add(t)
    if (a.name) nomes.push(a.name)
  }
  const emNomes = nomes.join('\n')
  return (m) => {
    const cod = codigoDoLink(m.permalink)
    return ids.has(String(m.id)) || (!!cod && (codigos.has(cod) || emNomes.includes(cod))) || textos.has(inicioDoTexto(m.caption))
  }
}

/**
 * Separa os Reels que podem virar anúncio. `jaPropostos` = ids que já apareceram em outro cartão do cliente.
 * Devolve { livres, descartados: { motivo: quantidade } }.
 */
export function filtrarReels({ midias = [], anuncios = [], jaPropostos = [], hoje }) {
  const anunciado = indiceDeAnunciados(anuncios)
  const propostos = new Set([...jaPropostos].map(String))
  const limite = Date.parse(hoje) - DIAS_RECENTE * DIA
  const livres = [], descartados = {}
  for (const m of midias) {
    if (m.media_product_type !== 'REELS') continue
    const motivo = Date.parse(m.timestamp) < limite ? 'antigo'
      : anunciado(m) ? 'ja_anunciado'
        : propostos.has(String(m.id)) ? 'ja_proposto'
          : m.boost_eligibility_info?.eligible_to_boost === false ? 'instagram_nao_deixa_anunciar'
            : { data: 'data_vencida', epoca: 'epoca_passou', prazo: 'prazo_vencido' }[vencido(m.caption, m.timestamp, hoje)]
    if (motivo) descartados[motivo] = (descartados[motivo] || 0) + 1
    else livres.push(m)
  }
  return { livres, descartados }
}

export function mediana(nums) {
  const v = nums.filter((n) => n != null).sort((a, b) => a - b)
  if (!v.length) return null
  const k = Math.floor(v.length / 2)
  return v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2
}

/**
 * Melhores primeiro. gancho = 100 - % que pulou o Reel no começo (reels_skip_rate do Instagram). Só passa quem
 * tem visualização suficiente e segura pelo menos tanta gente quanto a metade de cima do próprio perfil.
 * `reels` = [{ ..., gancho, views }], já com as métricas. `ganchosDoPerfil` = todos os medidos, inclusive descartados.
 */
export function ordenarReels(reels = [], ganchosDoPerfil = reels.map((r) => r.gancho)) {
  const corte = mediana(ganchosDoPerfil)
  return {
    corte,
    bons: reels.filter((r) => r.gancho != null && (r.views || 0) >= VIEWS_MINIMAS && r.gancho >= corte)
      .sort((a, b) => b.gancho - a.gancho || b.views - a.views),
  }
}

/** Nomenclatura do playbook: AAAA-MM-DD_Formato_Angulo, com o código do post no fim (evita anunciar duas vezes). */
export function nomeDoAnuncio({ hoje, angulo, permalink }) {
  const a = String(angulo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^A-Za-z0-9]+/).filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1)).join('').slice(0, 40) || 'Organico'
  return [hoje, 'Reels', a, codigoDoLink(permalink)].filter(Boolean).join('_')
}

// ── Cartão ───────────────────────────────────────────────────────────────────
/** Opções de Reel gravadas no pedido (projeto_sugestoes.payload.substitutos). */
export const opcoesDe = (d) => (Array.isArray(d?.payload?.substitutos) ? d.payload.substitutos : [])
/** A opção marcada: a escolhida na tela, a já gravada ou a primeira (a de melhor gancho). */
export const opcaoMarcada = (d, escolha) => {
  const ops = opcoesDe(d)
  return ops.find((o) => o.id === (escolha || d?.payload?.substituto_escolhido)) || ops[0] || null
}
/** O que muda na linha ao aprovar um pedido de troca; {} nos outros pedidos. */
export const patchEscolha = (d, escolha) => {
  const o = opcaoMarcada(d, escolha)
  return o ? { payload: { ...d.payload, substituto_escolhido: o.id } } : {}
}
/** A troca já começou: o Reel subiu e o atual espera ele entregar para sair. */
export const trocaEmAndamento = (d) => d?.status === 'aceita' && d.execucao_status === 'pendente' && !!d.execucao_log?.troca?.novo_ad_id
/** Vídeo pausado sem substituto no Instagram: falta alguém gravar. */
export const faltaGravar = (d) => d?.status === 'aceita' && !!d.execucao_log?.gravar && !d.execucao_log.gravar.dispensado && !d.tarefa_id && !d.clickup_task_url
