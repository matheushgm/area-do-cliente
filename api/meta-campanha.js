import { getUser, json, jsonErr, msg } from './_http.js'
import { lerLinkDrive } from '../src/lib/pedidoTipos.js'
import { OBJETIVO_MAP, EVENTOS_PIXEL, CTAS, URL_TAGS, montarTargeting, tipoPorNome } from '../src/lib/criarCampanha.js'

// Edge function da seção "Criar campanha" do cliente (CriarCampanhaModule).
// Cria campanha, conjuntos e anúncios no Meta a partir das escolhas do passo a passo e
// remaneja a verba das outras campanhas para caber na Calculadora de ROI.
//
//   GET  ?acao=contexto&projectId=     contas Meta vinculadas ao projeto + ativos (página,
//                                      Instagram, pixel, formulários, WhatsApp, públicos) e
//                                      as campanhas ativas com a verba de cada uma
//   GET  ?acao=busca&tipo=interesse|local&q=&actId=
//   GET  ?acao=alcance&actId=&objetivo=&...      estimativa de alcance (POST com o público)
//   POST { acao: 'drive', url }                  arquivos de um link do Drive (pasta ou arquivo)
//   POST { acao: 'midia', projectId, actId, fileId, tipo, nome }  sobe imagem (hash) ou vídeo (id)
//   GET  ?acao=video&id=&projectId=&actId=        vídeo pronto? + capa
//   POST { acao: 'campanha' | 'conjunto' | 'anuncio' | 'ativar', projectId, actId, ... }
//
// Tudo nasce com a CAMPANHA PAUSADA (conjuntos e anúncios ativos dentro dela, então já
// passam pela revisão do Meta e nada gasta). "ativar" só reduz verba de outras campanhas
// (nunca aumenta) e liga a campanha nova. Toda escrita confere que a conta é uma das
// contas vinculadas ao projeto e não está marcada como somente leitura.
export const config = { runtime: 'edge' }

const GRAPH = 'https://graph.facebook.com/v19.0'
// Contas somente leitura no CLAUDE.md (guardrails: nunca escrever).
const SOMENTE_LEITURA = new Set(['act_796964810049941', 'act_1145182357511010'])
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36'

function tokens() {
  return [
    process.env.META_TOKEN || process.env.META_ACCESS_TOKEN,
    process.env.META_TOKEN_CICAL,
    ...String(process.env.META_TOKENS_EXTRA || '').split(','),
  ].map((t) => String(t || '').trim()).filter(Boolean)
}

function normStr(s) {
  return (s || '').toLowerCase().trim()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ')
}

class ErroMeta extends Error {}

async function graph(path, { token, params = {}, metodo = 'GET', corpo } = {}) {
  const url = new URL(`${GRAPH}/${path}`)
  let init = { method: metodo }
  if (metodo === 'GET') {
    for (const [k, v] of Object.entries({ ...params, access_token: token })) {
      url.searchParams.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v))
    }
  } else {
    const form = new URLSearchParams()
    for (const [k, v] of Object.entries({ ...(corpo || {}), access_token: token })) {
      if (v === undefined || v === null) continue
      form.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v))
    }
    init = { method: metodo, headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form }
  }
  const r = await fetch(url, init)
  const d = await r.json().catch(() => ({}))
  if (!r.ok || d.error) {
    const e = d.error || {}
    throw new ErroMeta(e.error_user_msg || e.error_user_title || e.message || `Meta HTTP ${r.status}`)
  }
  return d
}

// ─── Contas do projeto ───────────────────────────────────────────────────────
// Cache por instância (5 min): nome normalizado → { actId, token, nome, moeda }.
let cacheContas = { em: 0, mapa: null }
async function mapaDeContas() {
  if (cacheContas.mapa && Date.now() - cacheContas.em < 5 * 60 * 1000) return cacheContas.mapa
  const mapa = new Map()
  for (const token of tokens()) {
    let path = 'me/adaccounts'
    let params = { fields: 'name,account_id,currency,account_status', limit: '500' }
    for (let pagina = 0; pagina < 4; pagina++) {
      let d
      try { d = await graph(path, { token, params }) } catch { break }
      for (const a of d.data || []) {
        const k = normStr(a.name)
        if (!mapa.has(k)) mapa.set(k, { actId: `act_${a.account_id}`, token, nome: a.name, moeda: a.currency, status: a.account_status })
      }
      const next = d.paging?.next
      if (!next) break
      const u = new URL(next)
      path = u.pathname.replace(/^\/v[\d.]+\//, '')
      params = Object.fromEntries(u.searchParams)
      delete params.access_token
    }
  }
  cacheContas = { em: Date.now(), mapa }
  return mapa
}

async function contasDoProjeto(jwt, projectId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(projectId || ''))) return []
  const r = await fetch(
    `${process.env.SUPABASE_URL}/rest/v1/dashboard_accounts_public?project_id=eq.${projectId}&select=account_name,hidden`,
    { headers: { apikey: process.env.SUPABASE_ANON_KEY, Authorization: `Bearer ${jwt}` } },
  )
  const linhas = await r.json().catch(() => [])
  if (!Array.isArray(linhas)) return []
  const mapa = await mapaDeContas()
  const out = []
  for (const l of linhas) {
    const hit = mapa.get(normStr(l.account_name))
    if (hit && !out.some((o) => o.actId === hit.actId)) out.push({ ...hit, nomeDash: l.account_name, oculta: !!l.hidden })
  }
  return out
}

// Conta para escrever: vinculada ao projeto e fora da lista somente leitura.
async function contaParaEscrever(req, jwt, projectId, actId) {
  const contas = await contasDoProjeto(jwt, projectId)
  const c = contas.find((x) => x.actId === actId)
  if (!c) return { erro: msg(req, { pt: 'Essa conta de anúncio não está vinculada a este cliente.', en: 'This ad account is not linked to this client.' }) }
  if (SOMENTE_LEITURA.has(actId)) return { erro: msg(req, { pt: 'Conta marcada como somente leitura: nada é criado nela.', en: 'This account is read-only: nothing can be created in it.' }) }
  return { conta: c }
}

// ─── Contexto (ativos + campanhas ativas) ────────────────────────────────────
const real = (centavos) => (Number(centavos) > 0 ? Number(centavos) / 100 : 0)

async function ativosDaConta(c) {
  const { actId, token } = c
  const seguro = (p) => p.catch(() => ({ data: [] }))
  const [paginas, igs, pixels, publicos, campanhas, conjuntos, anuncios] = await Promise.all([
    seguro(graph(`${actId}/promote_pages`, { token, params: { fields: 'id,name', limit: 50 } })),
    seguro(graph(`${actId}/instagram_accounts`, { token, params: { fields: 'id,username', limit: 50 } })),
    seguro(graph(`${actId}/adspixels`, { token, params: { fields: 'id,name,last_fired_time', limit: 50 } })),
    seguro(graph(`${actId}/customaudiences`, { token, params: { fields: 'id,name,subtype,approximate_count_lower_bound', limit: 200 } })),
    seguro(graph(`${actId}/campaigns`, {
      token,
      params: {
        fields: 'id,name,objective,effective_status,daily_budget,lifetime_budget,adsets.limit(100){id,name,effective_status,daily_budget,lifetime_budget}',
        effective_status: '["ACTIVE"]', limit: 100,
      },
    })),
    seguro(graph(`${actId}/adsets`, { token, params: { fields: 'promoted_object,destination_type,targeting{instagram_positions}', limit: 100 } })),
    seguro(graph(`${actId}/ads`, { token, params: { fields: 'creative{object_story_spec,asset_feed_spec}', limit: 100 } })),
  ])

  // WhatsApp e eventos do pixel que a conta já usa (dos conjuntos recentes).
  const whatsapps = new Map()
  const eventos = new Set()
  for (const s of conjuntos.data || []) {
    const po = s.promoted_object || {}
    if (po.whatsapp_phone_number) whatsapps.set(String(po.whatsapp_phone_number), { numero: String(po.whatsapp_phone_number), paginaId: po.page_id || null })
    if (po.custom_event_type && po.custom_event_type !== 'OTHER') eventos.add(po.custom_event_type)
  }
  // Formulários instantâneos usados nos anúncios (listar os da página pede token de página).
  const forms = new Map()
  for (const a of anuncios.data || []) {
    const oss = a.creative?.object_story_spec || {}
    const ctas = [oss.link_data?.call_to_action, oss.video_data?.call_to_action, ...(a.creative?.asset_feed_spec?.call_to_actions || [])]
    for (const cta of ctas) {
      const f = cta?.value?.lead_gen_form_id
      if (f) forms.set(String(f), { id: String(f), paginaId: oss.page_id || null, nome: null })
    }
  }
  if (forms.size) {
    try {
      const d = await graph('', { token, params: { ids: [...forms.keys()].slice(0, 40).join(','), fields: 'name,status' } })
      for (const [id, f] of Object.entries(d || {})) if (forms.has(id)) Object.assign(forms.get(id), { nome: f.name || null, status: f.status || null })
    } catch { /* nome do formulário exige token de página: fica só o id */ }
  }

  const camps = (campanhas.data || []).filter((x) => x.effective_status === 'ACTIVE').map((x) => {
    const cbo = real(x.daily_budget) > 0 || real(x.lifetime_budget) > 0
    const adsets = (x.adsets?.data || []).filter((s) => s.effective_status === 'ACTIVE')
      .map((s) => ({ id: s.id, nome: s.name, daily: real(s.daily_budget), vitalicio: real(s.lifetime_budget) > 0 }))
    const daily = cbo ? real(x.daily_budget) : adsets.reduce((a, s) => a + s.daily, 0)
    const vitalicio = cbo ? real(x.lifetime_budget) > 0 : adsets.some((s) => s.vitalicio)
    return { id: x.id, nome: x.name, objetivo: x.objective, modo: cbo ? 'CBO' : 'ABO', daily, vitalicio, ajustavel: !vitalicio && daily > 0, adsets }
  }).sort((a, b) => b.daily - a.daily)

  return {
    actId, nome: c.nome, moeda: c.moeda, status: c.status, somenteLeitura: SOMENTE_LEITURA.has(actId),
    paginas: (paginas.data || []).map((p) => ({ id: p.id, nome: p.name })),
    instagrams: (igs.data || []).map((i) => ({ id: i.id, nome: i.username })),
    pixels: (pixels.data || []).map((p) => ({ id: p.id, nome: p.name, ultimoEvento: p.last_fired_time || null }))
      .sort((a, b) => String(b.ultimoEvento || '').localeCompare(String(a.ultimoEvento || ''))),
    eventosUsados: [...eventos],
    formularios: [...forms.values()],
    whatsapps: [...whatsapps.values()],
    publicos: (publicos.data || []).map((p) => ({ id: p.id, nome: p.name, tipo: p.subtype, tamanho: p.approximate_count_lower_bound ?? null })),
    campanhas: camps,
    metaDia: camps.reduce((a, x) => a + x.daily, 0),
  }
}

// ─── Drive ───────────────────────────────────────────────────────────────────
function urlDownloadDrive(id) {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`
}

function desescapar(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()
}

async function listarDrive(url) {
  const info = lerLinkDrive(url)
  if (!info || info.natureza === 'doc') return { erro: 'link' }
  if (info.natureza === 'arquivo') {
    const r = await fetch(`https://drive.google.com/file/d/${info.id}/view`, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(10000) })
    if (new URL(r.url).hostname === 'accounts.google.com' || r.status === 401 || r.status === 403) return { erro: 'privado' }
    if (!r.ok) return { erro: 'naoEncontrado' }
    const html = await r.text()
    const nome = desescapar((/<title>([^<]*)<\/title>/.exec(html)?.[1] || '').replace(/\s+-\s+Google Drive\s*$/i, ''))
    return { arquivos: [{ id: info.id, nome: nome || info.id, tipo: tipoPorNome(nome) }] }
  }
  // Pasta: a visão embutida lista os arquivos sem precisar de chave de API.
  const r = await fetch(`https://drive.google.com/embeddedfolderview?id=${info.id}`, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(10000) })
  if (new URL(r.url).hostname === 'accounts.google.com' || r.status === 401 || r.status === 403) return { erro: 'privado' }
  if (!r.ok) return { erro: 'naoEncontrado' }
  const html = await r.text()
  const arquivos = []
  const re = /<div class="flip-entry" id="entry-([\w-]+)"[\s\S]*?<a href="([^"]+)"[\s\S]*?<div class="flip-entry-title">([^<]*)<\/div>/g
  let m
  while ((m = re.exec(html)) && arquivos.length < 60) {
    if (/\/folders\//.test(m[2])) continue // subpasta: fica de fora
    const nome = desescapar(m[3])
    arquivos.push({ id: m[1], nome, tipo: tipoPorNome(nome) })
  }
  arquivos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }))
  return { arquivos }
}

function base64(buf) {
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

// ─── Montagem de campanha, conjunto e anúncio ────────────────────────────────
const reais = (v) => Math.round(Number(v) * 100) // R$ → centavos (o Meta usa a menor unidade)

export function corpoCampanha(b) {
  const o = OBJETIVO_MAP[b.objetivo]
  const c = {
    name: String(b.nome || '').slice(0, 250), objective: o.meta.objective, status: 'PAUSED',
    buying_type: 'AUCTION', special_ad_categories: Array.isArray(b.categoriasEspeciais) ? b.categoriasEspeciais : [],
  }
  if (b.cbo) {
    c.daily_budget = reais(b.verbaDia)
    c.bid_strategy = 'LOWEST_COST_WITHOUT_CAP'
  } else {
    c.is_adset_budget_sharing_enabled = false
  }
  return c
}

export function corpoConjunto(b) {
  const o = OBJETIVO_MAP[b.objetivo]
  const c = {
    name: String(b.nome || '').slice(0, 250), campaign_id: b.campanhaId, status: 'ACTIVE',
    billing_event: 'IMPRESSIONS', optimization_goal: o.meta.optimization_goal,
    destination_type: o.meta.destination_type,
    targeting: montarTargeting(b),
  }
  if (!b.cbo) {
    c.daily_budget = reais(b.verbaDia)
    c.bid_strategy = 'LOWEST_COST_WITHOUT_CAP'
  }
  if (o.destino === 'site' && b.pixelId && o.meta.evento) {
    const evento = EVENTOS_PIXEL.includes(b.evento) ? b.evento : o.meta.evento
    c.promoted_object = { pixel_id: String(b.pixelId), custom_event_type: evento }
  } else if (o.id === 'leads_form' || o.id === 'video_view') {
    c.promoted_object = { page_id: String(b.paginaId) }
  } else if (o.id === 'whatsapp') {
    c.promoted_object = { page_id: String(b.paginaId), whatsapp_phone_number: String(b.whatsapp || '').replace(/\D/g, '') }
  }
  return c
}

function linkComUtm(link) { return String(link || '').trim() }

export function specDoCriativo(b) {
  const o = OBJETIVO_MAP[b.objetivo]
  const cta = (CTAS[o.destino] || []).includes(b.cta) ? b.cta : o.cta
  const oss = { page_id: String(b.paginaId) }
  if (b.instagramId) oss.instagram_user_id = String(b.instagramId)

  let link = linkComUtm(b.link)
  let valor = link ? { link } : undefined
  if (o.id === 'leads_form') { link = 'https://fb.me/'; valor = { lead_gen_form_id: String(b.formularioId) } }
  if (o.id === 'whatsapp') { link = 'https://api.whatsapp.com/send'; valor = { app_destination: 'WHATSAPP' } }

  if (b.midia?.tipo === 'video') {
    const vd = { video_id: String(b.midia.videoId), image_url: b.midia.capa, message: b.texto || '' }
    if (b.titulo) vd.title = b.titulo
    if (b.descricao) vd.link_description = b.descricao
    if (valor) vd.call_to_action = { type: cta, value: valor }
    oss.video_data = vd
  } else {
    const ld = { image_hash: String(b.midia?.hash || ''), link: link || b.link, message: b.texto || '' }
    if (b.titulo) ld.name = b.titulo
    if (b.descricao) ld.description = b.descricao
    if (valor) ld.call_to_action = { type: cta, value: valor }
    oss.link_data = ld
  }
  return oss
}

function validarEscolhas(req, b, nivel) {
  const o = OBJETIVO_MAP[b.objetivo]
  if (!o) return msg(req, { pt: 'Objetivo inválido.', en: 'Invalid objective.' })
  if (nivel === 'campanha' && b.cbo && !(Number(b.verbaDia) >= 6)) return msg(req, { pt: 'A verba diária precisa ser de pelo menos R$ 6.', en: 'Daily budget must be at least R$ 6.' })
  if (nivel === 'conjunto') {
    if (!b.campanhaId) return msg(req, { pt: 'Campanha não informada.', en: 'Campaign missing.' })
    if (!b.cbo && !(Number(b.verbaDia) >= 6)) return msg(req, { pt: 'A verba diária do conjunto precisa ser de pelo menos R$ 6.', en: 'Ad set daily budget must be at least R$ 6.' })
    if (o.destino === 'site' && o.meta.evento && !b.pixelId) return msg(req, { pt: 'Escolha o pixel.', en: 'Pick a pixel.' })
    if (['leads_form', 'video_view', 'whatsapp'].includes(o.id) && !b.paginaId) return msg(req, { pt: 'Escolha a página.', en: 'Pick a Page.' })
    if (o.id === 'whatsapp' && !String(b.whatsapp || '').replace(/\D/g, '')) return msg(req, { pt: 'Informe o número do WhatsApp.', en: 'Enter the WhatsApp number.' })
  }
  if (nivel === 'anuncio') {
    if (!b.conjuntoId || !b.paginaId) return msg(req, { pt: 'Conjunto ou página não informados.', en: 'Ad set or Page missing.' })
    if (o.destino === 'site' && !/^https?:\/\//i.test(String(b.link || ''))) return msg(req, { pt: 'Informe o link de destino (com https://).', en: 'Enter the destination link (with https://).' })
    if (o.id === 'leads_form' && !b.formularioId) return msg(req, { pt: 'Escolha o formulário.', en: 'Pick the instant form.' })
    if (b.midia?.tipo === 'video' ? !(b.midia.videoId && b.midia.capa) : !b.midia?.hash) return msg(req, { pt: 'Mídia ainda não enviada.', en: 'Media not uploaded yet.' })
  }
  return null
}

// ─── Handler ─────────────────────────────────────────────────────────────────
export default async function handler(req) {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) return jsonErr(msg(req, { pt: 'Servidor não configurado.', en: 'Server not configured.' }), 500)
  if (!tokens().length) return jsonErr(msg(req, { pt: 'META_TOKEN não configurado no servidor.', en: 'META_TOKEN is not set on the server.' }), 503)

  const auth = await getUser(req)
  if (!auth.ok) return jsonErr(auth.message, 401)
  const jwt = auth.jwt

  const url = new URL(req.url)
  let b = {}
  if (req.method === 'POST') {
    try { b = await req.json() } catch { return jsonErr(msg(req, { pt: 'JSON inválido.', en: 'Invalid JSON.' }), 400) }
  } else {
    b = Object.fromEntries(url.searchParams)
  }
  const acao = b.acao

  try {
    // ── Leitura ──────────────────────────────────────────────────────────────
    if (acao === 'contexto') {
      const contas = await contasDoProjeto(jwt, b.projectId)
      const detalhes = await Promise.all(contas.map((c) => ativosDaConta(c).catch((e) => ({ actId: c.actId, nome: c.nome, erro: e.message }))))
      return json({ contas: detalhes }, 200, { 'cache-control': 'no-store' })
    }

    if (acao === 'busca') {
      const token = tokens()[0]
      const q = String(b.q || '').trim().slice(0, 80)
      if (q.length < 2) return json({ itens: [] })
      if (b.tipo === 'interesse') {
        const d = await graph('search', { token, params: { type: 'adinterest', q, limit: 20, locale: 'pt_BR' } })
        return json({ itens: (d.data || []).map((i) => ({ id: i.id, name: i.name, tamanho: i.audience_size_upper_bound || null, caminho: (i.path || []).slice(1, -1).join(' › ') })) })
      }
      const d = await graph('search', { token, params: { type: 'adgeolocation', q, location_types: '["country","region","city"]', limit: 12, locale: 'pt_BR' } })
      return json({ itens: (d.data || []).map((l) => ({ key: l.key, name: l.name, tipo: l.type, regiao: l.region || null, pais: l.country_code || null })) })
    }

    if (acao === 'alcance') {
      const contas = await contasDoProjeto(jwt, b.projectId)
      const c = contas.find((x) => x.actId === b.actId)
      if (!c) return jsonErr(msg(req, { pt: 'Conta não vinculada.', en: 'Account not linked.' }), 403)
      const o = OBJETIVO_MAP[b.objetivo] || OBJETIVO_MAP.leads_site
      const params = { optimization_goal: o.meta.optimization_goal, targeting_spec: montarTargeting(b) }
      if (o.destino === 'site' && b.pixelId && o.meta.evento) params.promoted_object = { pixel_id: String(b.pixelId), custom_event_type: o.meta.evento }
      const d = await graph(`${c.actId}/delivery_estimate`, { token: c.token, params })
      const e = d.data?.[0] || {}
      return json({ min: e.estimate_mau_lower_bound ?? null, max: e.estimate_mau_upper_bound ?? null })
    }

    if (acao === 'drive') {
      const res = await listarDrive(b.url)
      if (res.erro === 'link') return jsonErr(msg(req, { pt: 'Isso não parece um link de pasta ou arquivo do Google Drive.', en: "That doesn't look like a Google Drive folder or file link." }), 400)
      if (res.erro === 'privado') return jsonErr(msg(req, { pt: 'O link está fechado. No Drive, deixe "Qualquer pessoa com o link" pode ver.', en: 'The link is private. In Drive, set it to "Anyone with the link" can view.' }), 400)
      if (res.erro) return jsonErr(msg(req, { pt: 'Não encontrei esse link no Drive.', en: "Couldn't find that link in Drive." }), 404)
      return json(res)
    }

    if (acao === 'video') {
      const { conta, erro } = await contaParaEscrever(req, jwt, b.projectId, b.actId)
      if (erro) return jsonErr(erro, 403)
      const d = await graph(String(b.id).replace(/\D/g, ''), { token: conta.token, params: { fields: 'status,thumbnails{uri,is_preferred}' } })
      const st = d.status?.video_status
      const thumbs = d.thumbnails?.data || []
      const capa = (thumbs.find((t) => t.is_preferred) || thumbs[0])?.uri || null
      return json({ pronto: st === 'ready' && !!capa, status: st || null, capa, erro: st === 'error' })
    }

    // ── Escrita ──────────────────────────────────────────────────────────────
    if (req.method !== 'POST') return jsonErr(msg(req, { pt: 'Use POST.', en: 'Use POST.' }), 405)
    const { conta, erro } = await contaParaEscrever(req, jwt, b.projectId, b.actId)
    if (erro) return jsonErr(erro, 403)
    const token = conta.token

    if (acao === 'midia') {
      const id = String(b.fileId || '')
      if (!/^[\w-]{10,}$/.test(id)) return jsonErr(msg(req, { pt: 'Arquivo inválido.', en: 'Invalid file.' }), 400)
      const nome = String(b.nome || id).slice(0, 100)
      if (b.tipo === 'video') {
        // O Meta baixa o vídeo direto do Drive; o processamento é acompanhado por ?acao=video.
        const d = await graph(`${conta.actId}/advideos`, { token, metodo: 'POST', corpo: { file_url: urlDownloadDrive(id), name: nome } })
        return json({ tipo: 'video', videoId: d.id })
      }
      const r = await fetch(urlDownloadDrive(id), { headers: { 'user-agent': UA }, redirect: 'follow' })
      const tipo = r.headers.get('content-type') || ''
      if (!r.ok || tipo.includes('text/html')) {
        return jsonErr(msg(req, { pt: `Não consegui baixar "${nome}" do Drive (o link precisa estar aberto).`, en: `Couldn't download "${nome}" from Drive (the link must be public).` }), 400)
      }
      const buf = await r.arrayBuffer()
      if (buf.byteLength > 30 * 1024 * 1024) return jsonErr(msg(req, { pt: 'Imagem maior que 30 MB.', en: 'Image larger than 30 MB.' }), 400)
      const d = await graph(`${conta.actId}/adimages`, { token, metodo: 'POST', corpo: { bytes: base64(buf), name: nome } })
      const img = Object.values(d.images || {})[0]
      if (!img?.hash) throw new ErroMeta(msg(req, { pt: 'O Meta não devolveu a imagem.', en: 'Meta did not return the image.' }))
      return json({ tipo: 'imagem', hash: img.hash, url: img.url || null })
    }

    if (acao === 'campanha') {
      const v = validarEscolhas(req, b, 'campanha')
      if (v) return jsonErr(v, 400)
      const d = await graph(`${conta.actId}/campaigns`, { token, metodo: 'POST', corpo: corpoCampanha(b) })
      return json({ id: d.id })
    }

    if (acao === 'conjunto') {
      const v = validarEscolhas(req, b, 'conjunto')
      if (v) return jsonErr(v, 400)
      const d = await graph(`${conta.actId}/adsets`, { token, metodo: 'POST', corpo: corpoConjunto(b) })
      return json({ id: d.id })
    }

    if (acao === 'anuncio') {
      const v = validarEscolhas(req, b, 'anuncio')
      if (v) return jsonErr(v, 400)
      const cr = await graph(`${conta.actId}/adcreatives`, {
        token, metodo: 'POST',
        corpo: { name: String(b.nome || '').slice(0, 250), object_story_spec: specDoCriativo(b) },
      })
      const ad = await graph(`${conta.actId}/ads`, {
        token, metodo: 'POST',
        corpo: { name: String(b.nome || '').slice(0, 250), adset_id: b.conjuntoId, creative: { creative_id: cr.id }, status: 'ACTIVE', url_tags: OBJETIVO_MAP[b.objetivo]?.destino === 'site' ? URL_TAGS : undefined },
      })
      return json({ criativoId: cr.id, id: ad.id })
    }

    if (acao === 'ativar') {
      // 1) Reduz a verba das campanhas escolhidas (só para baixo, só desta conta).
      const ajustes = Array.isArray(b.ajustes) ? b.ajustes.slice(0, 200) : []
      const feitos = []
      for (const a of ajustes) {
        const id = String(a.id || '').replace(/\D/g, '')
        const para = Number(a.para)
        if (!id || !(para >= 1)) continue
        const atual = await graph(id, { token, params: { fields: 'account_id,daily_budget' } })
        if (`act_${atual.account_id}` !== conta.actId) throw new ErroMeta(msg(req, { pt: 'Ajuste fora desta conta (bloqueado).', en: 'Adjustment outside this account (blocked).' }))
        const de = real(atual.daily_budget)
        if (!(de > 0) || reais(para) >= reais(de)) continue // só reduz
        await graph(id, { token, metodo: 'POST', corpo: { daily_budget: reais(para) } })
        feitos.push({ id, de, para })
      }
      // 2) Liga a campanha nova.
      const camp = String(b.campanhaId || '').replace(/\D/g, '')
      const atual = await graph(camp, { token, params: { fields: 'account_id' } })
      if (`act_${atual.account_id}` !== conta.actId) throw new ErroMeta(msg(req, { pt: 'Campanha fora desta conta (bloqueado).', en: 'Campaign outside this account (blocked).' }))
      await graph(camp, { token, metodo: 'POST', corpo: { status: 'ACTIVE' } })
      return json({ ok: true, ajustes: feitos })
    }

    return jsonErr(msg(req, { pt: 'Ação desconhecida.', en: 'Unknown action.' }), 400)
  } catch (e) {
    if (e instanceof ErroMeta) return jsonErr(msg(req, { pt: `Meta: ${e.message}`, en: `Meta: ${e.message}` }), 502)
    return jsonErr(msg(req, { pt: `Erro: ${e.message}`, en: `Error: ${e.message}` }), 500)
  }
}
