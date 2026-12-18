// Central de LPs: páginas que receberam tráfego de anúncio + as cadastradas à mão.
// A página com tráfego entra na lista sozinha, calculada na hora: nada é gravado até
// alguém editar (uma conta com PMax tem centenas de páginas). A etapa também é calculada.
// Puro, sem imports: roda no Node (scripts/lps_trafego.check.mjs).

export const DIAS_JANELA = 90 // quanto do histórico de tráfego a Central lê
export const DIAS_NO_AR = 7 // tráfego nesse intervalo = no ar

// `time: true` = a vez é do time (número em azul), como na Central de anúncios.
export const FASES_LP = [
  { id: 'producao', etapas: [
    { id: 'producao', time: true },
    { id: 'cliente', time: false },
    { id: 'ajustar', time: true },
  ] },
  { id: 'veiculacao', etapas: [
    { id: 'pronta', time: true },
    { id: 'no_ar', time: false },
    { id: 'parada', time: false },
  ] },
]
export const ETAPAS_LP = FASES_LP.flatMap((f) => f.etapas)

export const diaMenos = (dia, n) => {
  const d = new Date(`${dia}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}

function urlDe(texto) {
  const s = String(texto || '').trim()
  if (!s) return null
  try { return new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`) } catch { return null }
}

// Endereço para pôr num href: sempre http(s) (o link é digitado; `javascript:` gravado rodaria no clique de um colega).
export const linkSeguro = (url) => urlDe(url)?.href || ''

// Mesma página = mesmo domínio + caminho, sem www, query, âncora nem barra no fim
// (a regra do `paginaDoLink` do viewer do Dashboard de Tráfego).
export function chaveDaPagina(url) {
  const u = urlDe(url)
  if (!u) return ''
  return (u.hostname.replace(/^www\./, '') + u.pathname).replace(/\/+$/, '').toLowerCase()
}

// Link de anúncio que não é página: conversa, post ou perfil.
const NAO_E_PAGINA = /(^|\.)(wa\.me|whatsapp\.com|facebook\.com|fb\.com|fb\.me|instagram\.com|m\.me)$/i
export function ehPagina(url) {
  const u = urlDe(url)
  return Boolean(u && u.hostname.includes('.') && !NAO_E_PAGINA.test(u.hostname))
}

const zero = () => ({ gasto: 0, cliques: 0, visitas: 0, conv: 0, anuncios: new Set() })

// entradas: [{ canal: 'meta' | 'google', url, dia: 'yyyy-mm-dd', gasto, cliques, visitas?, conv, adId? }]
// → uma linha por página, com os números por canal e o primeiro e o último dia com tráfego.
export function paginasComTrafego(entradas) {
  const mapa = new Map()
  for (const e of entradas || []) {
    if (!ehPagina(e.url) || !(e.gasto > 0 || e.cliques > 0)) continue
    const chave = chaveDaPagina(e.url)
    let p = mapa.get(chave)
    if (!p) {
      p = { chave, url: `https://${chave}`, canais: {}, gasto: 0, cliques: 0, conv: 0, primeiro: e.dia, ultimo: e.dia }
      mapa.set(chave, p)
    }
    const c = (p.canais[e.canal] ||= zero())
    c.gasto += e.gasto || 0; c.cliques += e.cliques || 0; c.visitas += e.visitas || 0; c.conv += e.conv || 0
    if (e.adId) c.anuncios.add(e.adId)
    p.gasto += e.gasto || 0; p.cliques += e.cliques || 0; p.conv += e.conv || 0
    if (e.dia < p.primeiro) p.primeiro = e.dia
    if (e.dia > p.ultimo) p.ultimo = e.dia
  }
  for (const p of mapa.values()) for (const c of Object.values(p.canais)) c.anuncios = c.anuncios.size
  return [...mapa.values()]
}

// Tráfego manda: página recebendo anúncio está no ar, diga o cadastro o que disser.
export function etapaDaLp(lp, trafego, hoje) {
  if (trafego && trafego.ultimo >= diaMenos(hoje, DIAS_NO_AR)) return 'no_ar'
  if (trafego || lp?.status === 'desativada') return 'parada'
  const ap = lp?.aprovacao?.status
  if (ap === 'pendente') return 'cliente'
  if (ap === 'reprovado') return 'ajustar'
  if (ap === 'aprovado' || lp?.status === 'no_ar') return 'pronta'
  return 'producao'
}

// Cadastradas (lp_central.lps) + páginas com tráfego, casadas pela chave da página.
// `key` não muda quando a página detectada vira cadastro (o painel aberto continua aberto).
export function juntarLps(cadastradas, paginas, hoje) {
  const porChave = new Map((paginas || []).map((p) => [p.chave, p]))
  const usadas = new Set()
  const linhas = []
  for (const lp of cadastradas || []) {
    const chave = chaveDaPagina(lp.url)
    const primeira = chave && !usadas.has(chave) // segundo cadastro da mesma página fica sem os números
    if (primeira) usadas.add(chave)
    const trafego = primeira ? porChave.get(chave) || null : null
    linhas.push({ key: primeira ? `u:${chave}` : `i:${lp.id}`, chave, lp, trafego, url: lp.url || '', nome: lp.nome || '' })
  }
  for (const p of paginas || []) {
    if (!usadas.has(p.chave)) linhas.push({ key: `u:${p.chave}`, chave: p.chave, lp: null, trafego: p, url: p.url, nome: '' })
  }
  for (const l of linhas) l.etapa = etapaDaLp(l.lp, l.trafego, hoje)
  // Quem gasta mais primeiro; sem tráfego, a mais nova.
  return linhas.sort((a, b) => (b.trafego?.gasto || 0) - (a.trafego?.gasto || 0)
    || (b.lp?.createdAt || '').localeCompare(a.lp?.createdAt || ''))
}
