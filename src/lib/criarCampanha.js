// Criar campanha no Meta pela Área do Cliente (seção "Criar campanha" do cliente).
// Um arquivo só para a tela (CriarCampanhaModule) e o servidor (api/meta-campanha.js):
// objetivos e como cada um vira campanha/conjunto/anúncio na API do Meta, os ângulos
// dos conjuntos, a regra do playbook de quantos conjuntos cabem na verba, os nomes do
// Playbook Nomenclatura e a conta do remanejamento de verba pela Calculadora de ROI.
// Sem i18n aqui: os rótulos ficam em locales/<idioma>/criarCampanha.js.

// ─── Objetivos ───────────────────────────────────────────────────────────────
// destino: o que o anúncio abre. midia: 'video' = só vídeo (ThruPlay).
// custo: qual custo da calculadora de ROI vale como "custo ideal" do conjunto
// ('lead' = CPL, 'venda' = CPA/custo por venda, null = topo, sem regra de CPL).
export const OBJETIVOS = [
  {
    id: 'leads_site', etapa: 'FUNDO', nome: 'Leads', custo: 'lead', destino: 'site',
    meta: { objective: 'OUTCOME_LEADS', optimization_goal: 'OFFSITE_CONVERSIONS', destination_type: 'WEBSITE', evento: 'LEAD' },
    precisa: ['pagina', 'pixel', 'link'], cta: 'LEARN_MORE',
  },
  {
    id: 'leads_form', etapa: 'FUNDO', nome: 'Leads', custo: 'lead', destino: 'form',
    meta: { objective: 'OUTCOME_LEADS', optimization_goal: 'LEAD_GENERATION', destination_type: 'ON_AD' },
    precisa: ['pagina', 'formulario'], cta: 'SIGN_UP',
  },
  {
    id: 'whatsapp', etapa: 'FUNDO', nome: 'Mensagens', custo: 'lead', destino: 'whatsapp',
    meta: { objective: 'OUTCOME_ENGAGEMENT', optimization_goal: 'CONVERSATIONS', destination_type: 'WHATSAPP' },
    precisa: ['pagina', 'whatsapp'], cta: 'WHATSAPP_MESSAGE',
  },
  {
    id: 'vendas_site', etapa: 'FUNDO', nome: 'Vendas', custo: 'venda', destino: 'site',
    meta: { objective: 'OUTCOME_SALES', optimization_goal: 'OFFSITE_CONVERSIONS', destination_type: 'WEBSITE', evento: 'PURCHASE' },
    precisa: ['pagina', 'pixel', 'link'], cta: 'SHOP_NOW',
  },
  {
    id: 'trafego', etapa: 'TOPO', nome: 'Trafego', custo: null, destino: 'site',
    meta: { objective: 'OUTCOME_TRAFFIC', optimization_goal: 'LANDING_PAGE_VIEWS', destination_type: 'WEBSITE' },
    precisa: ['pagina', 'link'], cta: 'LEARN_MORE',
  },
  {
    id: 'video_view', etapa: 'TOPO', nome: 'VideoView', custo: null, destino: 'video', midia: 'video',
    meta: { objective: 'OUTCOME_ENGAGEMENT', optimization_goal: 'THRUPLAY', destination_type: 'ON_VIDEO' },
    precisa: ['pagina'], cta: 'LEARN_MORE',
  },
]
export const OBJETIVO_MAP = Object.fromEntries(OBJETIVOS.map((o) => [o.id, o]))

// Etapas do funil do Playbook Nomenclatura (a Central lê o funil pelo começo do nome).
export const ETAPAS = ['TOPO', 'MEIO', 'FUNDO', 'RMKT']

// Eventos do pixel que dá para otimizar (custom_event_type do promoted_object).
export const EVENTOS_PIXEL = ['LEAD', 'COMPLETE_REGISTRATION', 'CONTACT', 'SCHEDULE', 'SUBMIT_APPLICATION', 'PURCHASE', 'INITIATED_CHECKOUT', 'ADD_TO_CART']

// Botões (call_to_action.type) oferecidos para cada destino.
export const CTAS = {
  site: ['LEARN_MORE', 'SIGN_UP', 'APPLY_NOW', 'GET_QUOTE', 'CONTACT_US', 'BOOK_TRAVEL', 'SHOP_NOW', 'SUBSCRIBE', 'DOWNLOAD'],
  form: ['SIGN_UP', 'LEARN_MORE', 'APPLY_NOW', 'GET_QUOTE', 'SUBSCRIBE', 'DOWNLOAD'],
  whatsapp: ['WHATSAPP_MESSAGE'],
  video: ['LEARN_MORE', 'SHOP_NOW', 'SIGN_UP', 'CONTACT_US'],
}

// ─── Ângulos dos conjuntos ───────────────────────────────────────────────────
// Ordem em que entram quando a verba não comporta todos (pedido do Matheus em
// 10/12/2026): um conjunto por ângulo, cada um com os criativos daquele ângulo.
export const ANGULOS = ['Dor', 'Problema', 'Solucao', 'Produto', 'Oferta', 'Promessa']

// ─── Quantos conjuntos cabem na verba (Roadmap Ads, "Verba mínima por conjunto") ──
// Cada conjunto precisa de ≥ 2× o custo ideal por dia. Topo não se julga por CPL:
// lá vale um piso fixo por conjunto (editável na tela).
export const PISO_TOPO_DIA = 20
export const PISO_META_DIA = 6 // abaixo disso o Meta recusa o orçamento do conjunto

export function verbaMinimaPorConjunto(custoIdeal, { topo = false, pisoTopo = PISO_TOPO_DIA } = {}) {
  if (topo || !(custoIdeal > 0)) return Math.max(PISO_META_DIA, Number(pisoTopo) || PISO_TOPO_DIA)
  return Math.max(PISO_META_DIA, 2 * custoIdeal)
}

export function conjuntosQueCabem(verbaDia, minimo, maximo = ANGULOS.length) {
  if (!(verbaDia > 0) || !(minimo > 0)) return 0
  return Math.max(0, Math.min(maximo, Math.floor(verbaDia / minimo + 1e-9)))
}

/** Custo ideal (R$) que a calculadora de ROI dá para o objetivo. null = sem regra. */
export function custoIdealDoRoi(resultado, objetivo) {
  if (!resultado || !objetivo?.custo) return null
  const bom = (v) => (Number.isFinite(v) && v > 0 ? v : null)
  if (objetivo.custo === 'venda') {
    return bom(resultado.cpa) ?? bom(resultado.totalInvestimento && resultado.vendasNecessarias
      ? (resultado.totalInvestimento / resultado.vendasNecessarias) : null)
  }
  // E-commerce não tem CPL: o fundo de leads usa o custo por checkout como referência.
  return bom(resultado.custoPorLead) ?? bom(resultado.custoPorCheckout)
}

// ─── Nomenclatura (Playbook Nomenclatura, src/lib/adsRoadmap.js) ─────────────
// Partes com "_", sem espaço, sem barra, sem acento. Nunca AF_ (pedido de 23/11/2026).
export function parteNome(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w === w.toUpperCase() ? w : w[0].toUpperCase() + w.slice(1)))
    .join('')
}

export function nomeCampanha({ etapa, cbo, objetivo, descricao }) {
  const o = OBJETIVO_MAP[objetivo]
  return [etapa || o?.etapa || 'FUNDO', cbo ? 'CBO' : 'ABO', o?.nome || 'Leads', parteNome(descricao) || 'Campanha']
    .join('_').replace(/^AF_/i, '')
}

const TEMPERATURA = { TOPO: 'Frio', MEIO: 'Morno', FUNDO: 'Frio', RMKT: 'Quente' }
export function nomeConjunto({ indice, etapa, publico, angulo }) {
  const n = String(indice + 1).padStart(2, '0')
  return [n, TEMPERATURA[etapa] || 'Frio', 'Meta', parteNome(publico) || 'Amplo', parteNome(angulo)].filter(Boolean).join('_')
}

export function nomeAnuncio({ data, formato, angulo, numero }) {
  const base = [data, formato === 'video' ? 'Video' : 'Imagem', parteNome(angulo)].join('_')
  return numero > 1 ? `${base}${numero}` : base
}

export function hojeISO(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

// UTMs padrão dos anúncios (url_tags; o Meta troca as macros na hora do clique).
export const URL_TAGS = 'utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_term={{adset.name}}&utm_content={{ad.name}}'

// ─── Posicionamentos ─────────────────────────────────────────────────────────
// Manual: cada caixinha vira chaves de publisher_platforms/*_positions.
export const POSICOES = [
  { id: 'fb_feed', plataforma: 'facebook', chave: 'facebook_positions', valores: ['feed'] },
  { id: 'fb_stories', plataforma: 'facebook', chave: 'facebook_positions', valores: ['story'] },
  { id: 'fb_reels', plataforma: 'facebook', chave: 'facebook_positions', valores: ['facebook_reels'] },
  { id: 'fb_video', plataforma: 'facebook', chave: 'facebook_positions', valores: ['video_feeds'] },
  { id: 'fb_marketplace', plataforma: 'facebook', chave: 'facebook_positions', valores: ['marketplace'] },
  { id: 'ig_feed', plataforma: 'instagram', chave: 'instagram_positions', valores: ['stream'] },
  { id: 'ig_stories', plataforma: 'instagram', chave: 'instagram_positions', valores: ['story'] },
  { id: 'ig_reels', plataforma: 'instagram', chave: 'instagram_positions', valores: ['reels'] },
  { id: 'ig_explore', plataforma: 'instagram', chave: 'instagram_positions', valores: ['explore', 'explore_home'] },
  { id: 'ig_perfil', plataforma: 'instagram', chave: 'instagram_positions', valores: ['profile_feed'] },
  { id: 'messenger', plataforma: 'messenger', chave: 'messenger_positions', valores: ['messenger_home'] },
  { id: 'audience_network', plataforma: 'audience_network', chave: 'audience_network_positions', valores: ['classic'] },
]
export const POSICOES_PADRAO_MANUAL = ['fb_feed', 'fb_stories', 'fb_reels', 'ig_feed', 'ig_stories', 'ig_reels', 'ig_explore']

export function chavesDePosicionamento(ids) {
  const out = { publisher_platforms: [] }
  for (const p of POSICOES.filter((x) => (ids || []).includes(x.id))) {
    if (!out.publisher_platforms.includes(p.plataforma)) out.publisher_platforms.push(p.plataforma)
    out[p.chave] = [...new Set([...(out[p.chave] || []), ...p.valores])]
  }
  return out.publisher_platforms.length ? out : null
}

// ─── Público → targeting ─────────────────────────────────────────────────────
// publico: { modo: 'advantage'|'interesses'|'personalizados', interesses: [{id,name}],
//   personalizados: [{id,name}], excluidos: [{id,name}] }
// regiao: { paises: ['BR'], estados: [{key,name}], cidades: [{key,name,raio}] }
// idade: { min, max }, genero: 'todos'|'homens'|'mulheres'
// posicionamento: { modo: 'advantage'|'manual', ids: [...] }
export function montarTargeting({ publico = {}, regiao = {}, idade = {}, genero = 'todos', posicionamento = {} }) {
  const geo = {}
  const cidades = (regiao.cidades || []).filter((c) => c?.key)
  const estados = (regiao.estados || []).filter((r) => r?.key)
  if (cidades.length) geo.cities = cidades.map((c) => ({ key: String(c.key), radius: Math.min(80, Math.max(1, Number(c.raio) || 15)), distance_unit: 'kilometer' }))
  if (estados.length) geo.regions = estados.map((r) => ({ key: String(r.key) }))
  if (!cidades.length && !estados.length) geo.countries = (regiao.paises?.length ? regiao.paises : ['BR']).map(String)
  geo.location_types = ['home', 'recent']

  const min = Math.min(65, Math.max(18, Number(idade.min) || 18))
  const max = Math.min(65, Math.max(min, Number(idade.max) || 65))
  const adv = publico.modo === 'advantage'
  const t = { geo_locations: geo, targeting_automation: { advantage_audience: adv ? 1 : 0 } }
  if (adv) {
    // Advantage+: idade mínima é limite real só até 25; máximo fica 65 e a faixa
    // escolhida vai como sugestão (age_range).
    t.age_min = Math.min(min, 25)
    t.age_max = 65
    if (min > 18 || max < 65) t.age_range = [min, max]
  } else {
    t.age_min = min
    t.age_max = max
  }
  if (genero === 'homens') t.genders = [1]
  if (genero === 'mulheres') t.genders = [2]

  if (publico.modo === 'interesses' && publico.interesses?.length) {
    t.flexible_spec = [{ interests: publico.interesses.map((i) => ({ id: String(i.id), name: i.name })) }]
  }
  if (publico.modo === 'personalizados' && publico.personalizados?.length) {
    t.custom_audiences = publico.personalizados.map((a) => ({ id: String(a.id) }))
  }
  if (publico.excluidos?.length) t.excluded_custom_audiences = publico.excluidos.map((a) => ({ id: String(a.id) }))

  if (posicionamento.modo === 'manual') {
    const chaves = chavesDePosicionamento(posicionamento.ids)
    if (chaves) Object.assign(t, chaves, { device_platforms: ['mobile', 'desktop'] })
  }
  return t
}

export function rotuloPublico(publico) {
  if (publico?.modo === 'interesses') return 'Interesses'
  if (publico?.modo === 'personalizados') return 'Personalizado'
  return 'Amplo'
}

// ─── Remanejamento pela Calculadora de ROI ───────────────────────────────────
// Tudo em valor no cartão (anúncio + imposto do Meta), igual ao Pace do Planejamento.
//   idealDia   = (orçamento do mês − gasto no mês) ÷ dias que faltam (com hoje)
//   atualDia   = verba diária configurada hoje (Meta × (1 + imposto) + Google)
//   novaDia    = verba da campanha nova × (1 + imposto)
// Se atual + nova passa do ideal, o excesso sai das campanhas ativas do Meta que
// estiverem marcadas, proporcional à verba de cada uma. Só reduz; nunca aumenta.
//
// campanhas: [{ id, nome, modo: 'CBO'|'ABO', daily (R$ anúncio), ajustavel,
//   adsets: [{ id, nome, daily }] }]
// marcadas: Set de ids de campanha que podem ser reduzidas.
export function calcularRemanejamento({ orcamentoMes, gastoMes, diasRestantes, metaDia, googleDia, novaDia, imposto, campanhas = [], marcadas }) {
  const fator = 1 + (Number(imposto) || 0) / 100
  const dias = Math.max(1, diasRestantes || 1)
  const idealDia = Math.max(0, ((orcamentoMes || 0) - (gastoMes || 0)) / dias)
  const atualDia = (metaDia || 0) * fator + (googleDia || 0)
  const novaCartao = (novaDia || 0) * fator
  const excessoCartao = Math.max(0, atualDia + novaCartao - idealDia)
  const excessoMidia = excessoCartao / fator

  const candidatas = campanhas.filter((c) => c.ajustavel && c.daily > 0 && (!marcadas || marcadas.has(c.id)))
  const base = candidatas.reduce((a, c) => a + c.daily, 0)
  const corte = base > 0 ? Math.min(1, excessoMidia / base) : 0
  const ajustes = []
  let reduzido = 0
  for (const c of candidatas) {
    if (!excessoMidia) break
    const mult = 1 - corte
    if (c.modo === 'CBO') {
      const novo = Math.max(PISO_META_DIA, round2(c.daily * mult))
      if (novo < c.daily) {
        ajustes.push({ campanhaId: c.id, campanha: c.nome, nivel: 'campaign', id: c.id, nome: c.nome, de: c.daily, para: novo })
        reduzido += c.daily - novo
      }
    } else {
      for (const s of (c.adsets || []).filter((x) => x.daily > 0)) {
        const novo = Math.max(PISO_META_DIA, round2(s.daily * mult))
        if (novo < s.daily) {
          ajustes.push({ campanhaId: c.id, campanha: c.nome, nivel: 'adset', id: s.id, nome: s.nome, de: s.daily, para: novo })
          reduzido += s.daily - novo
        }
      }
    }
  }
  const sobraExcessoMidia = Math.max(0, excessoMidia - reduzido)
  const depoisDia = atualDia + novaCartao - reduzido * fator
  // Maior verba diária (anúncio) que a campanha nova pode ter sem passar do ideal
  // mesmo sem mexer em nada: o que sobra do ideal depois do que já está rodando.
  const folgaMidia = Math.max(0, (idealDia - atualDia) / fator)
  return {
    idealDia, atualDia, novaCartao, depoisDia, excessoCartao, excessoMidia,
    ajustes, reduzidoMidia: reduzido, sobraExcessoMidia, folgaMidia,
    cabe: sobraExcessoMidia < 0.5,
  }
}

function round2(n) { return Math.round(n * 100) / 100 }

// Dias que faltam no mês, contando hoje.
export function diasRestantesNoMes(d = new Date()) {
  const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  return Math.max(1, ultimo - d.getDate() + 1)
}

// ─── Drive ───────────────────────────────────────────────────────────────────
export function tipoPorNome(nome) {
  const ext = String(nome || '').toLowerCase().split('.').pop()
  if (['mp4', 'mov', 'm4v', 'avi', 'webm', 'mkv'].includes(ext)) return 'video'
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return 'imagem'
  return null
}

// ─── Campanha pré-estruturada para o gestor (migration 171) ───────────────────
// O que vai para campanhas_meta_criadas.plano: tudo resolvido (nomes, verba de cada
// conjunto, segmentação, anúncio por arquivo do Drive com os textos), para o gestor de
// tráfego do Escritório ler, conferir e subir sem precisar da tela. Quem sobe é
// executarPlano (api/_meta_campanha_core.js); mudou o formato, mude lá e no Escritório.
export function montarPlano({ e, conta, objetivo, nomeCamp, nomesConj, anunciosPorConj, verbaDia, verbaPorConjunto, custoIdeal, minimo, cabem, imposto }) {
  const nomeDe = (lista, id) => (lista || []).find((x) => x.id === id)?.nome || null
  const dois = (v) => Math.round(Number(v) * 100) / 100
  const precisa = (k) => objetivo.precisa.includes(k)
  return {
    versao: 1,
    conta: { actId: e.actId, nome: conta?.nome || '' },
    objetivo: e.objetivo,
    etapa: e.etapa,
    descricao: String(e.descricao || '').trim(),
    campanha: { nome: nomeCamp, cbo: !!e.cbo, verbaDia: dois(verbaDia) },
    ativos: {
      paginaId: e.paginaId, pagina: nomeDe(conta?.paginas, e.paginaId),
      instagramId: e.instagramId || null, instagram: nomeDe(conta?.instagrams, e.instagramId),
      pixelId: precisa('pixel') ? e.pixelId : null, pixel: precisa('pixel') ? nomeDe(conta?.pixels, e.pixelId) : null,
      evento: precisa('pixel') ? (e.evento || objetivo.meta.evento || null) : null,
      formularioId: precisa('formulario') ? String(e.formularioId || '').trim() : null,
      formulario: precisa('formulario') ? nomeDe(conta?.formularios, String(e.formularioId || '').trim()) : null,
      whatsapp: precisa('whatsapp') ? String(e.whatsapp || '').replace(/\D/g, '') : null,
      link: precisa('link') ? String(e.link || '').trim() : null,
    },
    segmentacao: { publico: e.publico, posicionamento: e.posicionamento, regiao: e.regiao, idade: e.idade, genero: e.genero },
    conjuntos: e.angulos.map((angulo, i) => {
      const c = e.criativos[angulo] || {}
      return {
        nome: nomesConj[i], angulo, verbaDia: e.cbo ? null : dois(verbaPorConjunto), drive: c.drive || '',
        anuncios: (anunciosPorConj[i] || []).map((f) => ({
          nome: f.nome, arquivo: { id: f.id, nome: f.arquivoNome || f.nome, tipo: f.tipo },
          texto: c.texto || '', titulo: c.titulo || '', descricao: c.descricao || '', cta: c.cta || objetivo.cta,
        })),
      }
    }),
    regra: { custoIdeal: custoIdeal ?? null, minimoPorConjunto: dois(minimo || 0), cabem, imposto },
  }
}
