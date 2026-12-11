import { lerLinkDrive } from '../src/lib/pedidoTipos.js'
import { OBJETIVO_MAP, EVENTOS_PIXEL, CTAS, URL_TAGS, PISO_META_DIA, montarTargeting, tipoPorNome } from '../src/lib/criarCampanha.js'

// Núcleo da criação de campanha no Meta, sem HTTP de entrada: usado pela função
// api/meta-campanha.js (botão da tela) e pelo gestor de tráfego do Escritório dos
// Agentes (lib/campanhasMeta.mjs, que importa este arquivo do clone da main).
// Roda no edge da Vercel e no Node. Mensagens em português: quem chama traduz pelo
// `codigo` quando precisa (ErroCampanha).
//
// O `plano` é a campanha pré-estruturada que a tela grava em campanhas_meta_criadas
// (montarPlano em src/lib/criarCampanha.js): conta, campanha, ativos, segmentação e
// conjuntos com os anúncios (arquivo do Drive + textos). executarPlano sobe tudo com a
// CAMPANHA PAUSADA; ligar continua sendo um passo de uma pessoa.

export const GRAPH = 'https://graph.facebook.com/v19.0'
// Contas somente leitura no CLAUDE.md (guardrails: nunca escrever).
export const SOMENTE_LEITURA = new Set(['act_796964810049941', 'act_1145182357511010'])
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36'

export class ErroMeta extends Error {}
export class ErroCampanha extends Error {
  constructor(codigo, texto, dados = {}) { super(texto); this.codigo = codigo; this.dados = dados }
}

export async function graph(path, { token, params = {}, metodo = 'GET', corpo } = {}) {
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

export function urlDownloadDrive(id) {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`
}

function desescapar(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()
}

export async function listarDrive(url) {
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
export const reais = (v) => Math.round(Number(v) * 100) // R$ → centavos (o Meta usa a menor unidade)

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

// ─── Mídia ───────────────────────────────────────────────────────────────────
// Imagem: baixa do Drive e manda em base64 para adimages (devolve o hash).
// Vídeo: o Meta baixa direto do Drive por file_url; acompanhe com statusVideo.
export async function subirMidia({ actId, token, arquivo }) {
  const id = String(arquivo?.id || '')
  const nome = String(arquivo?.nome || id).slice(0, 100)
  if (!/^[\w-]{10,}$/.test(id)) throw new ErroCampanha('arquivoInvalido', `Arquivo inválido: ${nome}`, { nome })
  if (arquivo.tipo === 'video') {
    const d = await graph(`${actId}/advideos`, { token, metodo: 'POST', corpo: { file_url: urlDownloadDrive(id), name: nome } })
    return { tipo: 'video', videoId: d.id }
  }
  const r = await fetch(urlDownloadDrive(id), { headers: { 'user-agent': UA }, redirect: 'follow' })
  const tipo = r.headers.get('content-type') || ''
  if (!r.ok || tipo.includes('text/html')) throw new ErroCampanha('drive', `Não consegui baixar "${nome}" do Drive (o link precisa estar aberto).`, { nome })
  const buf = await r.arrayBuffer()
  if (buf.byteLength > 30 * 1024 * 1024) throw new ErroCampanha('grande', `"${nome}" passa de 30 MB.`, { nome })
  const d = await graph(`${actId}/adimages`, { token, metodo: 'POST', corpo: { bytes: base64(buf), name: nome } })
  const img = Object.values(d.images || {})[0]
  if (!img?.hash) throw new ErroCampanha('semImagem', 'O Meta não devolveu a imagem.')
  return { tipo: 'imagem', hash: img.hash, url: img.url || null }
}

export async function statusVideo({ token, id }) {
  const d = await graph(String(id).replace(/\D/g, ''), { token, params: { fields: 'status,thumbnails{uri,is_preferred}' } })
  const st = d.status?.video_status
  const thumbs = d.thumbnails?.data || []
  const capa = (thumbs.find((t) => t.is_preferred) || thumbs[0])?.uri || null
  return { pronto: st === 'ready' && !!capa, status: st || null, capa, erro: st === 'error' }
}

// ─── Campanha, conjunto e anúncio ────────────────────────────────────────────
export async function criarCampanhaMeta({ actId, token, ...b }) {
  return graph(`${actId}/campaigns`, { token, metodo: 'POST', corpo: corpoCampanha(b) })
}

export async function criarConjuntoMeta({ actId, token, ...b }) {
  return graph(`${actId}/adsets`, { token, metodo: 'POST', corpo: corpoConjunto(b) })
}

export async function criarAnuncioMeta({ actId, token, ...b }) {
  const nome = String(b.nome || '').slice(0, 250)
  const cr = await graph(`${actId}/adcreatives`, { token, metodo: 'POST', corpo: { name: nome, object_story_spec: specDoCriativo(b) } })
  const ad = await graph(`${actId}/ads`, {
    token, metodo: 'POST',
    corpo: { name: nome, adset_id: b.conjuntoId, creative: { creative_id: cr.id }, status: 'ACTIVE', url_tags: OBJETIVO_MAP[b.objetivo]?.destino === 'site' ? URL_TAGS : undefined },
  })
  return { criativoId: cr.id, id: ad.id }
}

// ─── Plano pré-estruturado ───────────────────────────────────────────────────
const TRAVESSAO = /[–—]/

/**
 * Confere o plano antes de subir. `problemas` impedem a subida (faltou algo que o Meta
 * recusaria); `avisos` são para quem revisa decidir (regra do playbook, copy).
 */
export function conferirPlano(plano) {
  const problemas = []
  const avisos = []
  const o = OBJETIVO_MAP[plano?.objetivo]
  if (!plano || plano.versao !== 1) return { problemas: ['Plano em formato desconhecido.'], avisos }
  if (!o) problemas.push('Objetivo inválido.')
  const at = plano.ativos || {}
  const camp = plano.campanha || {}
  const conjuntos = Array.isArray(plano.conjuntos) ? plano.conjuntos : []
  if (!/^act_\d+$/.test(String(plano.conta?.actId || ''))) problemas.push('Conta de anúncio inválida.')
  if (SOMENTE_LEITURA.has(plano.conta?.actId)) problemas.push('Conta marcada como somente leitura: nada é criado nela.')
  if (!String(camp.nome || '').trim()) problemas.push('Campanha sem nome.')
  if (/^af[_-]/i.test(String(camp.nome || ''))) problemas.push('Nome de campanha com o prefixo AF_ (proibido desde 23/11/2026).')
  if (!at.paginaId) problemas.push('Página não escolhida.')
  if (o) {
    if (o.precisa.includes('pixel') && !at.pixelId) problemas.push('Pixel não escolhido.')
    if (o.precisa.includes('formulario') && !at.formularioId) problemas.push('Formulário não escolhido.')
    if (o.precisa.includes('whatsapp') && !String(at.whatsapp || '').replace(/\D/g, '')) problemas.push('Número do WhatsApp vazio.')
    if (o.precisa.includes('link') && !/^https?:\/\/\S+\.\S+/i.test(String(at.link || ''))) problemas.push('Link de destino inválido (precisa de https://).')
  }
  if (!conjuntos.length) problemas.push('Nenhum conjunto.')
  if (camp.cbo && !(Number(camp.verbaDia) >= PISO_META_DIA)) problemas.push(`Verba diária da campanha abaixo de R$ ${PISO_META_DIA}.`)
  const minimo = Number(plano.regra?.minimoPorConjunto) || 0
  const porConjunto = camp.cbo ? Number(camp.verbaDia) / Math.max(1, conjuntos.length) : null
  if (camp.cbo && minimo && porConjunto < minimo) {
    avisos.push(`Regra do playbook: cada conjunto deveria ter pelo menos R$ ${minimo.toFixed(2)}/dia e a campanha dá R$ ${porConjunto.toFixed(2)} por conjunto.`)
  }
  conjuntos.forEach((cj, i) => {
    const rot = cj.nome || `Conjunto ${i + 1}`
    if (!String(cj.nome || '').trim()) problemas.push(`Conjunto ${i + 1} sem nome.`)
    if (!camp.cbo && !(Number(cj.verbaDia) >= PISO_META_DIA)) problemas.push(`${rot}: verba diária abaixo de R$ ${PISO_META_DIA}.`)
    if (!camp.cbo && minimo && Number(cj.verbaDia) < minimo) avisos.push(`${rot}: R$ ${Number(cj.verbaDia).toFixed(2)}/dia, abaixo do mínimo do playbook (R$ ${minimo.toFixed(2)}).`)
    const ads = Array.isArray(cj.anuncios) ? cj.anuncios : []
    if (!ads.length) problemas.push(`${rot}: nenhum anúncio.`)
    ads.forEach((a) => {
      if (!a.arquivo?.id || !a.arquivo?.tipo) problemas.push(`${a.nome || rot}: sem arquivo do Drive.`)
      if (o?.midia === 'video' && a.arquivo?.tipo !== 'video') problemas.push(`${a.nome}: este objetivo só aceita vídeo.`)
      if (!String(a.texto || '').trim()) problemas.push(`${a.nome || rot}: sem texto principal.`)
      if ([a.texto, a.titulo, a.descricao].some((x) => TRAVESSAO.test(String(x || '')))) avisos.push(`${a.nome}: o texto tem travessão (regra da casa: trocar por vírgula, ponto ou dois-pontos).`)
    })
  })
  return { problemas, avisos }
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * Sobe o plano inteiro: mídias (uma vez por arquivo), campanha PAUSADA, conjuntos e
 * anúncios. Anúncio que falha não derruba os outros (vai para `falhas`). Erro antes de
 * terminar lança ErroCampanha('parcial') com o que já foi criado em `dados.criados`.
 * `aoProgresso(texto, criados)` é chamado a cada etapa (a tela e o agente mostram).
 */
export async function executarPlano(plano, { token, aoProgresso = () => {}, limiteVideoMs = 10 * 60 * 1000, esperar = pausa } = {}) {
  const { problemas } = conferirPlano(plano)
  if (problemas.length) throw new ErroCampanha('plano', `O plano tem problemas: ${problemas.join(' ')}`, { problemas })
  const actId = plano.conta.actId
  const objetivo = plano.objetivo
  const o = OBJETIVO_MAP[objetivo]
  const at = plano.ativos
  const criados = { campanha: null, conjuntos: [], anuncios: [], falhas: [] }
  const progresso = (texto) => { try { aoProgresso(texto, criados) } catch { /* quem chama não derruba a subida */ } }
  try {
    // 1) Mídias
    const unicos = new Map()
    for (const cj of plano.conjuntos) for (const a of cj.anuncios) unicos.set(a.arquivo.id, a.arquivo)
    const midias = new Map()
    let n = 0
    for (const arq of unicos.values()) {
      n += 1
      progresso(`Enviando mídia ${n} de ${unicos.size}: ${arq.nome}`)
      midias.set(arq.id, await subirMidia({ actId, token, arquivo: arq }))
    }
    for (const [id, m] of midias) {
      if (m.tipo !== 'video') continue
      const nome = unicos.get(id).nome
      progresso(`Esperando o Meta processar o vídeo ${nome}`)
      const fim = Date.now() + limiteVideoMs
      for (;;) {
        const v = await statusVideo({ token, id: m.videoId })
        if (v.pronto) { m.capa = v.capa; break }
        if (v.erro) throw new ErroCampanha('video', `O Meta não conseguiu processar o vídeo ${nome}.`, { nome })
        if (Date.now() > fim) throw new ErroCampanha('videoDemorou', `O vídeo ${nome} passou de ${Math.round(limiteVideoMs / 60000)} min processando.`, { nome })
        await esperar(6000)
      }
    }

    // 2) Campanha (pausada)
    progresso(`Criando a campanha ${plano.campanha.nome} (pausada)`)
    const camp = await criarCampanhaMeta({ actId, token, objetivo, nome: plano.campanha.nome, cbo: plano.campanha.cbo, verbaDia: plano.campanha.verbaDia })
    criados.campanha = camp.id
    progresso(`Campanha criada: ${camp.id}`)

    // 3) Conjuntos e anúncios
    for (const cj of plano.conjuntos) {
      progresso(`Criando o conjunto ${cj.nome}`)
      const conj = await criarConjuntoMeta({
        actId, token, objetivo, nome: cj.nome, campanhaId: camp.id, cbo: plano.campanha.cbo, verbaDia: cj.verbaDia,
        pixelId: at.pixelId, evento: EVENTOS_PIXEL.includes(at.evento) ? at.evento : o.meta.evento, paginaId: at.paginaId, whatsapp: at.whatsapp,
        ...plano.segmentacao,
      })
      criados.conjuntos.push({ id: conj.id, nome: cj.nome, angulo: cj.angulo })
      for (const a of cj.anuncios) {
        progresso(`Criando o anúncio ${a.nome}`)
        try {
          const ad = await criarAnuncioMeta({
            actId, token, objetivo, nome: a.nome, conjuntoId: conj.id, paginaId: at.paginaId, instagramId: at.instagramId,
            cta: (CTAS[o.destino] || []).includes(a.cta) ? a.cta : o.cta, link: at.link, texto: a.texto, titulo: a.titulo,
            descricao: a.descricao, formularioId: at.formularioId, midia: midias.get(a.arquivo.id),
          })
          criados.anuncios.push({ id: ad.id, nome: a.nome, conjunto: conj.id })
        } catch (e) {
          criados.falhas.push({ nome: a.nome, erro: e.message })
          progresso(`O anúncio ${a.nome} não subiu: ${e.message}`)
        }
      }
    }
    progresso(criados.falhas.length ? `Pronto, com ${criados.falhas.length} anúncio(s) que não subiram. Campanha pausada.` : 'Tudo criado. A campanha está pausada.')
    return criados
  } catch (e) {
    if (e instanceof ErroCampanha && e.codigo === 'plano') throw e
    throw new ErroCampanha('parcial', e.message, { criados, codigoOriginal: e.codigo || null })
  }
}
