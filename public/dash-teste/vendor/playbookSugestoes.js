// GERADO por scripts/sync-playbook-vendor.mjs a partir de src/lib/playbookSugestoes.js.
// NÃO EDITE AQUI: a alteração se perde na próxima geração. Edite o original.
// Sugestões de otimização a partir do playbook de tráfego da Revenue Lab.
//
// Funções puras: recebem as linhas do dash_insights (Meta e Google) do projeto,
// a meta de CPL da conta e devolvem uma lista de sugestões com evidência.
// Cada sugestão tem uma `chave` estável (regra + entidade) pra que o usuário
// possa aceitar (vira tarefa no ClickUp) ou descartar sem ela voltar no dia
// seguinte. As regras seguem o Roadmap Ads (playbook por faixa de verba) e os
// guardrails da operação: desligar só com gasto mínimo e depois de 72h,
// escalar em passos de 20%, 3 criativos novos por semana no fundo, etc.

import { num, googleImpr, classifyFunnel, CFG, addDays, maxDate, fmtDate, fmtBR } from './dashboardData.js'
import { TEXTOS, idiomaPlaybook } from './playbookTextos.js'
import { bolsaDaCampanha, cartaoMeta } from './paceVerba.js'

const META_STATUS_AD = 'Status do Aúncio'   // o typo é da planilha original
const GASTO_MINIMO_SEM_RESULTADO = 35        // R$, guardrail quando não há meta

export const PRIORIDADE_ORDEM = { urgente: 0, alta: 1, media: 2 }
export const PRIORIDADE_LABEL = { urgente: 'Urgente', alta: 'Alta', media: 'Média' }
export const PRIORIDADE_CLICKUP = { urgente: 'urgent', alta: 'high', media: 'normal' }

// Idioma dos textos (ver playbookTextos.js). `T` e `lang` são trocados no começo de cada
// geração (`usarIdioma`), que roda inteira de forma síncrona; os rótulos soltos abaixo
// (prioridade, tipo, local) leem o idioma na hora da chamada.
let lang = 'pt'
let T = TEXTOS.pt
function usarIdioma() { lang = idiomaPlaybook(); T = TEXTOS[lang] }

export function rotuloPrioridade(p) { return TEXTOS[idiomaPlaybook()].prioridade[p] || p }
// "Tipo de tarefa" do ClickUp: o valor gravado é o nome da opção em português.
export function rotuloTipo(tipo) { return TEXTOS[idiomaPlaybook()].tipo[tipo] || tipo }

const loc = () => (lang === 'en' ? 'en-US' : 'pt-BR')
const fmtDec = (n, d) => (lang === 'en' ? n.toFixed(d) : n.toFixed(d).replace('.', ','))
const fmtMoney = (n) => 'R$ ' + (n ?? 0).toLocaleString(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtPct = (n, d = 2) => (n == null ? '—' : fmtDec(n, d) + '%')
const fmtInt = (n) => Math.round(n ?? 0).toLocaleString(loc())
// dd/mm em português, mm/dd em inglês
const fmtDia = (iso) => { if (!iso || lang !== 'en') return fmtBR(iso); const [, m, d] = iso.split('-'); return `${m}/${d}` }

// Conversão Meta: a coluna `Conversões` do dash (evento de otimização da campanha)
// quando existe; senão a soma legada WhatsApp + leads + vendas (CFG).
function convMeta(r) {
  if (r['Conversões'] != null && r['Conversões'] !== '' && r['Conversões'] !== '-') {
    const c = num(r['Conversões'])
    // Rede de segurança pra campanha de VENDAS: se o coletor não reconheceu o
    // evento de otimização (Conversões 0) mas há compras na linha, a conversão
    // é a compra. Evita sugerir "desligar sem conversão" pra anúncio que vende.
    if (c === 0 && /SALES|CONVERSIONS/i.test(r['Objetivo de Campanha'] || '')) {
      const vendas = num(r['Número de vendas'])
      if (vendas > 0) return vendas
    }
    return c
  }
  return CFG.meta.convKeys.reduce((a, k) => a + num(r[k]), 0)
}

function isPaused(status) { return /paus|inativ|off|disabled|archiv/i.test(status || '') }

// ─── Métrica de julgamento por campanha ──────────────────────────────────────
// O CPL da calculadora só vale pra campanha de lead/conversa. Compra é julgada
// pelo CAC (custo por venda) e MQL pelo custo por MQL, as duas na base de MÍDIA,
// como o CPL (o gasto do dash é só mídia; ver migration 097). Formulário nativo
// conta como MQL quando o projeto marca `metrica_formulario = 'mql'`
// (formulário condicional/qualificado: Nectar FORMS, Multichat360, WJK).
export const METRICA_LABEL = { lead: 'CPL', mql: 'custo por MQL', compra: 'custo por venda' }
// No texto das sugestões os rótulos vêm do idioma (T.metrica / T.metricaMeta).

export function metricaDaLinha(r, metas = {}) {
  const obj = r['Objetivo de Campanha'] || ''
  const tipo = r['Tipo de resultado'] || ''
  if (/SALES|CONVERSIONS/i.test(obj) || /compra/i.test(tipo)) return 'compra'
  if (/mql/i.test(tipo)) return 'mql'
  if (metas.formularioMql && /formul/i.test(tipo)) return 'mql'
  return 'lead'
}

// Métrica de um grupo de linhas (anúncio, conjunto, campanha): a da linha mais nova.
function metricaDe(rows, metas) {
  const ult = rows.reduce((b, r) => (!b || (r._d || '') > (b._d || '') ? r : b), null)
  return ult ? metricaDaLinha(ult, metas) : 'lead'
}

// Meta da métrica. Sem CAC / custo por MQL cadastrado NÃO cai no CPL: julgar
// compra pelo CPL foi a origem das recusas de 13 a 15/10/2026.
function metaDe(metas, metrica) {
  const v = metrica === 'compra' ? metas.cac : metrica === 'mql' ? metas.mql : metas.cpl
  return v > 0 ? Number(v) : null
}

// ─── Régua de custo do Meta (regra do Matheus, 29/12/2026) ──────────────────
// A calculadora de ROI é o teto. Enquanto a média está abaixo dela, o corte é a média; quando a média
// passa do teto, o corte volta a ser a calculadora. Na calculadora o corte é exato (1×). Na média tem margem de
// 20% (MARGEM_MEDIA, Matheus em 30/12/2026), sem nunca passar da calculadora: na média exata sempre haveria
// anúncio para cortar. Sai quem custa mais que o corte e quem gastou o corte sem converter. A média é a do conjunto quando a campanha tem mais de um conjunto
// ativo, e a da campanha quando tem um só (`mediaPropria` em regrasMeta). Sem calculadora, o teto é o custo
// médio real da conta (14 dias, fundo + meio, mesma métrica).
export const MIN_CONV_MEDIA = 5 // conversões mínimas em 14 dias pra confiar na média da conta
// Google continua com a régua de 14/11/2026: corte em 2× a meta; com a meta vazia ou média real da conta
// ≥ 1,5× a meta, a régua é a média e o corte, 1,5× ela.
export const GOOGLE_FATOR_CORTE = 2
export const GOOGLE_DIVERGENCIA_MEDIA = 1.5
export const GOOGLE_FATOR_MEDIA = 1.5
// Remanejar verba entre conjuntos (regra do Matheus, 23/12/2026): a régua é a média dos
// conjuntos da própria campanha nos 7 dias, não a meta da calculadora. Conjunto que custa
// ≥ 1,5× essa média cede 20% da verba.
export const FATOR_MEDIA_CAMPANHA = 1.5
export const MIN_CONV_CAMPANHA = 5 // conversões mínimas da campanha em 7 dias pra confiar na média
// Vem depois da régua dos anúncios (29/12/2026): conjunto que hoje tem anúncio para cortar não cede verba;
// primeiro sai o anúncio. Também cede o conjunto acima da calculadora e da média da campanha.
// Nenhum anúncio sai por custo antes de gastar GASTO_MINIMO_SEM_RESULTADO, em qualquer régua.
export const FATOR_CORTE = 1
export const MARGEM_MEDIA = 1.2
// Criativos ativos que cada conjunto de fundo precisa ter; abaixo disso e sem gaveta, pedir ao cliente.
export const ALVO_CRIATIVOS = 3
// A decisão dessa regra vence: 3 dias depois, se o conjunto seguir caro, a sugestão volta.
export const DIAS_REABRE_REMANEJAR = 3
// Remanejar verba entre campanhas da mesma conta (regra do Matheus, 24/12/2026), sempre com
// aprovação. Só compara campanhas equivalentes: mesma etapa do funil (remarketing à parte), mesma
// métrica e mesmo tipo de resultado. Quem custa ≥ 1,5× a média do grupo em 7 dias e já gastou
// ≥ 2× essa média cede 20% da verba diária.
export const FATOR_MEDIA_GRUPO = 1.5
export const GASTO_MIN_GRUPO = 2 // × a média do grupo
export const PCT_REMANEJAR_CAMP = 0.2 // teto dos dois lados: quem cede e quem recebe mudam no máximo 20%
// Aumentar verba (regra do Matheus, 25/12/2026) só em duas condições. 1) O gasto do cliente está abaixo do
// orçamento do período e o aumento cabe na folga (paceVerba.js): meta:escalar e google:perda_orcamento.
// 2) Sem folga, ou sem orçamento cadastrado, a verba sai de outra campanha ou conjunto da mesma conta, com
// custo ≥ 1,5× o de quem recebe: meta:trocar_verba e google:trocar_verba. Sem nenhuma das duas, não sugere.
export const PCT_AUMENTO = 0.2
const VERBA_MINIMA_DIA = 6 // R$ por dia que quem cede precisa manter (o Meta recusa abaixo de ~R$ 5,79)
// Contas em que a verba é definida por unidade ou por produto: não se move entre campanhas.
const CONTAS_VERBA_FIXA = /nacional kart|tetralite/i
const RE_REMARKETING = /(^|[^a-z])(rmkt|remarketing|retargeting)([^a-z]|$)/i
// Anúncios que o conjunto precisa manter depois de uma pausa (regra do Matheus,
// 14/11/2026). Pausar o último anúncio deixa o conjunto ativo e sem entrega. Nesse
// caso: se a campanha tem outro conjunto ativo com resultado melhor, a sugestão é
// desligar o anúncio E o conjunto e levar a verba pra esse conjunto; senão, trocar
// o criativo (sobe o substituto, depois pausa).
export const MIN_ADS_CONJUNTO = 1
// Anúncio com CTR baixo (regra do Matheus, 15/12/2026): gastou 1× a régua de custo (o CPL
// alvo) com CTR de link de 0,5% ou menos, sai sem esperar o gasto de 2× a meta. Só
// entra quem não converteu: com conversão, quem decide é o custo (regra de custo alto).
export const CTR_MIN_ANUNCIO = 0.5 // %

// `propria` = { valor, fonte: 'conjunto' | 'campanha' }, custo médio em 7 dias (null com menos de MIN_CONV_CAMPANHA).
export function reguaDeCusto(meta, media, propria = null) {
  const teto = meta || (media > 0 ? media : null)
  const r = { fator: FATOR_CORTE, meta: meta || null, media: media ?? null, teto }
  if (propria?.valor > 0 && (!teto || propria.valor < teto)) {
    const fator = meta ? Math.min(MARGEM_MEDIA, meta / propria.valor) : MARGEM_MEDIA
    return { ...r, valor: propria.valor, fonte: propria.fonte, fator }
  }
  return teto ? { ...r, valor: teto, fonte: meta ? 'meta' : 'media', fator: meta ? FATOR_CORTE : MARGEM_MEDIA } : null
}
export function reguaDoGoogle(meta, media) {
  if (media > 0 && (!meta || media >= meta * GOOGLE_DIVERGENCIA_MEDIA)) return { valor: media, fonte: 'media', fator: GOOGLE_FATOR_MEDIA, meta: meta || null, media }
  return meta ? { valor: meta, fonte: 'meta', fator: GOOGLE_FATOR_CORTE, meta, media: media ?? null } : null
}

// Metas da conta a partir do mapa `accounts` do dashboard (cpl_targets_public).
export function metasDaConta(acc) {
  return {
    cpl: acc?.cplTarget?.value ?? null,
    cac: acc?.cacTarget ?? null,
    mql: acc?.mqlTarget ?? null,
    formularioMql: acc?.metricaFormulario === 'mql',
    ecommerce: acc?.funil === 'ecommerce', // sem a régua de 5% de landing page, que é de lead
  }
}

// Funil: o nome manda (TOPO/MEIO/FUNDO). Sem marca no nome, decide o tipo de
// resultado; senão "[Forms] Onix" ou "CBO - SONIC" no WhatsApp (Sempre Chevrolet,
// PVB) ficam sem fundo e fora de toda regra de CPL.
export function funilDaLinha(r) {
  const f = classifyFunnel(r['Nome da campanha'])
  if (f !== 'outro') return f
  const tipo = r['Tipo de resultado'] || ''
  if (/compra|conversa|lead|mql|formul|convers/i.test(tipo)) return 'fundo'
  if (/thruplay|alcance|visitas ao perfil|impress|engajamento|seguidor/i.test(tipo)) return 'topo'
  return 'outro'
}

// A campanha otimiza pra clique/conversão? Engajamento com publicação, ThruPlay,
// alcance, impressões e visita ao perfil entregam pra quem NÃO clica: CTR baixo e
// zero conversão ali são esperados (Óticas AF_MEIO_ENGAJAMENTO / AF_MEIO_VIDEO_VIEW).
function otimizaConversao(r) {
  const tipo = r['Tipo de resultado'] || ''
  const destino = r['Destino do conjunto de anúncio'] || ''
  if (/thruplay|alcance|impress|engajamento com|visitas ao perfil|seguidor/i.test(tipo)) return false
  if (/^(ON_POST|ON_VIDEO|INSTAGRAM_PROFILE)/.test(destino)) return false
  return true
}

// Campanha de vaga/recrutamento (VAGA_, VAGAS_, RH_, "campanha de vaga"): o lead é
// candidato, não cliente, e sai a poucos reais. Fica fora da média real da conta,
// senão puxa a régua de custo do fundo de venda para baixo (MedCare 21/12: vaga a
// R$ 3 levou a média para R$ 25 com o fundo a R$ 81). Mesma regra do aquisicao=false
// do Escritório (lib/centralAnuncios.mjs), mais o RH_ como palavra.
const RE_VAGA = /vaga|recrut|curr[ií]culo|contrata[çc]|(^|[^a-z])rh([^a-z]|$)/i
export function campanhaDeVaga(nomeCampanha) {
  return RE_VAGA.test(nomeCampanha || '')
}

// ─── Agregação ───────────────────────────────────────────────────────────────
function aggMeta(rows) {
  let spend = 0, imps = 0, clicks = 0, conv = 0, fSum = 0, fImps = 0
  let v3s = 0, vPlays = 0, v25 = 0, v95 = 0, tSum = 0, tN = 0
  for (const r of rows) {
    const i = num(r['Impressões'])
    spend += num(r['Valor investido'])
    imps += i
    clicks += num(r['Número de cliques no link'])
    conv += convMeta(r)
    const f = num(r['Frequência'])
    if (f > 0 && i > 0) { fSum += f * i; fImps += i }
    // Vídeo (topo de funil). "Exibido" conta autoplay e fica ~ igual às
    // impressões; a taxa de gancho é 3 s / impressões, como no Gerenciador.
    v3s += num(r['Número de vezes que assistiram os 3 primeiros segundos'])
    vPlays += num(r['Número de vezes que o vídeo foi exibido'])
    v25 += num(r['Número de vezes que assistiram 25% do vídeo'])
    v95 += num(r['Número de vezes que assistiram 95% do vídeo'])
    const t = num(r['Tempo médio do vídeo em segundos'])
    if (t > 0 && i > 0) { tSum += t * i; tN += i }
  }
  return {
    spend, imps, clicks, conv,
    ctr: imps > 0 ? clicks / imps * 100 : null,
    cpl: conv > 0 ? spend / conv : null,
    freq: fImps > 0 ? fSum / fImps : null,
    dias: new Set(rows.map((r) => r._d)).size,
    temVideo: vPlays > 0 || v3s > 0,
    gancho: imps > 0 && (vPlays > 0 || v3s > 0) ? v3s / imps * 100 : null,
    ret25: v3s > 0 ? v25 / v3s * 100 : null,
    thruplay: v3s > 0 ? v95 / v3s * 100 : null,
    tempoMedio: tN > 0 ? tSum / tN : null,
  }
}

function aggGoogle(rows) {
  let spend = 0, imps = 0, clicks = 0, conv = 0, perdaSum = 0, perdaN = 0
  for (const r of rows) {
    spend += num(r['Gasto'])
    imps += googleImpr(r)
    clicks += num(r['CLiques']) || num(r['Cliques'])
    conv += num(r['Conversões'])
    const perda = r['% de perda por orçamento']
    if (perda != null && perda !== '' && perda !== '-') { perdaSum += num(perda); perdaN++ }
  }
  return {
    spend, imps, clicks, conv,
    ctr: imps > 0 ? clicks / imps * 100 : null,
    cpl: conv > 0 ? spend / conv : null,
    convRate: clicks > 0 ? conv / clicks * 100 : null,
    perdaOrcamento: perdaN > 0 ? perdaSum / perdaN : null,
    dias: new Set(rows.map((r) => r._d)).size,
  }
}

function groupRows(rows, keyFn) {
  const m = new Map()
  for (const r of rows) {
    const k = keyFn(r)
    if (!k) continue
    if (!m.has(k)) m.set(k, [])
    m.get(k).push(r)
  }
  return m
}

// Status mais recente de um anúncio (linha do último dia)
function ultimoStatus(rows, dateKey, statusKey) {
  let best = null
  for (const r of rows) if (!best || (r[dateKey] || '') > (best[dateKey] || '')) best = r
  return best?.[statusKey] || ''
}

// Normaliza a data da linha pra ISO (a planilha pode vir dd/mm/aaaa) e
// devolve as janelas: últimos `dias` dias e os `dias` anteriores.
// Hoje (yyyy-mm-dd) em America/Sao_Paulo, o fuso das contas.
export function hojeSP() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

// Último dia FECHADO que serve de fim da janela: o dia mais recente do dash, mas
// nunca hoje. O Gerenciador do Meta e o Google Ads fecham "Últimos 7 dias" em
// ontem; incluir o dia parcial de hoje fazia o card divergir dos dois (gasto e
// conversões menores, e "sem gasto nos 2 últimos dias" falso de manhã cedo).
function ultimoDiaFechado(maxDia) {
  const ontem = addDays(hojeSP(), -1)
  return maxDia && ontem && maxDia > ontem ? ontem : maxDia
}

// Janela de análise (7 dias fechados) pra mostrar na tela: { inicio, fim } ou null.
export function janelaAnalise(meta = [], google = []) {
  const m = maxDate(meta, 'Dia'), g = maxDate(google, 'Data')
  const fim = ultimoDiaFechado([m, g].filter(Boolean).sort().pop() || null)
  return fim ? { inicio: addDays(fim, -6), fim } : null
}

function janelas(rows, dateKey, dias = 7) {
  const norm = rows.map((r) => (r._d ? r : { ...r, _d: fmtDate(r[dateKey]) })).filter((r) => r._d)
  const fim = ultimoDiaFechado(maxDate(norm, '_d'))
  if (!fim) return { atual: [], anterior: [], inicio: null, fim: null }
  const inicio = addDays(fim, -(dias - 1))
  const inicioAnt = addDays(inicio, -dias)
  const fimAnt = addDays(inicio, -1)
  return {
    fim, inicio,
    atual: norm.filter((r) => r._d >= inicio && r._d <= fim),
    anterior: norm.filter((r) => r._d >= inicioAnt && r._d <= fimAnt),
  }
}

// Monta a descrição em markdown que vai para o ClickUp
// Caminho até a entidade no gerenciador (Campanha → Conjunto → Anúncio).
// Só entram os níveis que a regra conhece; o card e o ClickUp mostram iguais.
function caminhoLinhas(caminho) {
  if (!caminho) return []
  const out = []
  if (caminho.campanha) out.push(T.caminho.campanha(caminho.campanha))
  if (caminho.conjunto) out.push(T.caminho.conjunto(caminho.conjunto))
  if (caminho.anuncio) out.push(T.caminho.anuncio(caminho.anuncio, caminho.adId))
  if (caminho.url) out.push(T.caminho.abrir(caminho.url, caminho.cid))
  if (caminho.link) out.push(T.caminho.link(caminho.link))
  return out
}

// Link direto pro Gerenciador de Anúncios (Meta) ou pro Google Ads, no nível
// mais específico que a regra conhece. Os IDs vêm das linhas do dash
// (account_id / campaign_id / adset_id / ad_id no Meta; customer_id /
// campaign_id no Google). Sem o ID da conta não há link.
export function linkGerenciador(canal, c = {}) {
  if (canal === 'meta') {
    if (!c.accountId) return null
    const base = 'https://adsmanager.facebook.com/adsmanager/manage'
    if (c.adId) return `${base}/ads?act=${c.accountId}&selected_ad_ids=${c.adId}`
    if (c.adsetId) return `${base}/ads?act=${c.accountId}&selected_adset_ids=${c.adsetId}`
    if (c.campaignId) return `${base}/adsets?act=${c.accountId}&selected_campaign_ids=${c.campaignId}`
    return `${base}/campaigns?act=${c.accountId}`
  }
  if (canal === 'google') {
    // Limite conhecido: quando o acesso é pela MCC, o Google Ads abre o seletor
    // de contas e ignora `__e`/`campaignId` (só o `ocid` interno pularia isso, e
    // ele não vem pela API). O link serve pra abrir o Google Ads; o CID vai no
    // card pra colar na busca do seletor.
    if (!c.customerId) return null
    const e = `__e=${c.customerId}`
    if (c.campaignId) return `https://ads.google.com/aw/adgroups?campaignId=${c.campaignId}&${e}`
    return `https://ads.google.com/aw/campaigns?${e}`
  }
  return null
}

// CID do Google no formato da interface (967-903-4908)
export function fmtCid(id) {
  const d = String(id || '').replace(/\D/g, '')
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d
}

// Monta o `caminho` de uma sugestão já com o link do gerenciador.
function caminhoDe(canal, c) {
  return { ...c, url: linkGerenciador(canal, c), cid: canal === 'google' && c.customerId ? fmtCid(c.customerId) : null }
}

// Valor mais recente de uma coluna de ID nas linhas (a conta é igual em todas;
// conjunto/campanha de um anúncio também, mas pega a linha mais nova por segurança)
function idDe(rows, key) {
  let best = null
  for (const r of rows) if (r[key] && (!best || (r._d || '') > (best._d || ''))) best = r
  return best ? String(best[key]) : null
}

// Valores distintos de uma coluna nas linhas (ex.: conjuntos em que um anúncio rodou)
function distintos(rows, key) {
  return [...new Set(rows.map((r) => (r[key] || '').trim()).filter(Boolean))]
}

function descricao({ acao, regra, contexto, caminho, evidencias, passos }) {
  const linhas = []
  if (acao) linhas.push(`${T.descricao.otimizacao} ${acao}`, '')
  if (contexto) linhas.push(contexto, '')
  const cam = caminhoLinhas(caminho)
  if (cam.length) {
    linhas.push(T.descricao.onde, ...cam, '')
  }
  if (evidencias?.length) {
    linhas.push(T.descricao.evidencia)
    for (const e of evidencias) linhas.push(`- ${e.label}: ${e.valor}`)
    linhas.push('')
  }
  if (passos?.length) {
    linhas.push(T.descricao.oQueFazer)
    passos.forEach((p, i) => linhas.push(`${i + 1}. ${p}`))
    linhas.push('')
  }
  if (regra) linhas.push(T.descricao.regra(regra))
  return linhas.join('\n')
}

function sugestao(base) {
  return { horas: 1, tipo: 'Otimização', ...base, descricao: descricao(base) }
}

// ─── Meta Ads ────────────────────────────────────────────────────────────────
// Orçamento de AGORA por ID de campanha/conjunto, do snapshot `meta_status`:
// Map id → { orc: 'ABO' | 'CBO', orcDia, orcTotal }. Usado pela regra de remanejar
// verba entre conjuntos (só ABO, e o valor em reais do corte de 20%).
export function orcamentosDoStatus(rows = []) {
  const m = new Map()
  for (const r of rows || []) {
    const nivel = r['Nível']
    if ((nivel !== 'conjunto' && nivel !== 'campanha') || !r['ID']) continue
    m.set(String(r['ID']), {
      orc: r['Orçamento'] || '', orcDia: num(r['Orçamento diário']) || null, orcTotal: num(r['Orçamento total']) || null,
      // Só conjunto no ar (migration 192): anúncios ativos agora e quantos esperam na gaveta sem teste.
      ...(String(r['Anúncios ativos'] ?? '') !== '' ? { ads: num(r['Anúncios ativos']), gaveta: num(r['Gaveta']) } : {}),
    })
  }
  return m
}
function orcDe(orcamentos, id) {
  if (!id || !orcamentos) return null
  return (typeof orcamentos.get === 'function' ? orcamentos.get(String(id)) : orcamentos[id]) || null
}

// ─── Aumento de verba: folga do orçamento ou troca (25/12/2026) ──────────────
// `verba` = campanha → bolsaDaCampanha (de qual orçamento sai o aumento). null = o orçamento ainda não carregou: nada é
// sugerido. Bolsa com pace null = cliente sem orçamento cadastrado: só a troca.
const RE_MARCA_GOOGLE = /institucional|(^|[^a-z])(marca|brand)([^a-z]|$)/i
const evidFolga = (pace, aumento) => [
  { label: T.verba.ev.orcamento, valor: `${pace.unidade ? `${pace.unidade}: ` : ''}${fmtMoney(pace.orcamento)} (${fmtDia(pace.de)} - ${fmtDia(pace.ate)})` },
  { label: T.verba.ev.gasto, valor: fmtMoney(pace.gasto) },
  { label: T.verba.ev.ritmo, valor: fmtMoney(pace.ritmo) },
  { label: T.verba.ev.limite, valor: fmtMoney(pace.necessario) },
  { label: T.verba.ev.aumento, valor: fmtMoney(aumento) },
]
const contextoFolga = (p) => T.verba.folga({ unidade: p.unidade, orcamento: fmtMoney(p.orcamento), ate: fmtDia(p.ate), gasto: fmtMoney(p.gasto), ritmo: fmtMoney(p.ritmo), limite: fmtMoney(p.necessario), n: p.restantes })
const semMapa = ({ ritmoPorConta: _ritmoPorConta, ...pace }) => pace

/**
 * Reparte a folga e acha de quem tirar. `candidatos` (o melhor primeiro) = quem merece mais verba:
 * { id, dia, base, a, grupo, roas, monta }; `unidades` = todos os donos de verba da conta, no mesmo formato.
 * `dia` = verba diária (null = não dá para ler; aí o aumento é estimado por `base`, o gasto médio).
 * `presos` = donos que outra sugestão de hoje já mexe. Quem está dentro da meta também cede, se custa 1,5× o de quem
 * recebe: com o orçamento no limite, é a única forma de o melhor crescer. Devolve [{ c, aumento, pace }] ou [{ c, de, valor, aumento, pace }].
 */
function repartirVerba({ candidatos, unidades, verba, presos, podeTrocar }) {
  if (!verba) return []
  const out = [], vistos = new Set(), usados = new Set(presos) // vistos = já recebeu, já cedeu ou já foi avaliado
  const folgas = new Map() // o que sobra de cada bolsa
  for (const c of candidatos) {
    if (vistos.has(c.id)) continue // dois conjuntos da mesma campanha CBO dividem a verba dela: vale o melhor
    vistos.add(c.id)
    const bolsa = verba(c.e.camp)
    if (!bolsa) continue
    const { chave, pace } = bolsa, folga = folgas.get(chave) ?? bolsa.folga
    const aumento = cartaoMeta((c.dia || c.base) * PCT_AUMENTO, bolsa.imposto)
    if (aumento <= folga) { folgas.set(chave, folga - aumento); usados.add(c.id); out.push({ c, aumento, pace }); continue }
    if (!podeTrocar || !c.dia || !c.trocavel || usados.has(c.id)) continue
    const de = unidades.filter((d) => d.id !== c.id && d.trocavel && d.dia && !vistos.has(d.id) && !usados.has(d.id) && d.grupo === c.grupo
      && d.a.dias >= 3 && d.a.spend >= Math.max(GASTO_MINIMO_SEM_RESULTADO, c.a.cpl * GASTO_MIN_GRUPO)
      && (d.a.conv === 0 || d.a.cpl >= c.a.cpl * FATOR_MEDIA_GRUPO)
      && (c.roas == null || c.roas > d.roas))
      .map((d) => ({ ...d, valor: Math.floor(Math.min(d.dia, c.dia) * PCT_AUMENTO * 100) / 100 }))
      .filter((d) => d.valor >= 1 && d.dia - d.valor >= VERBA_MINIMA_DIA)
      .sort((x, y) => (y.a.cpl ?? Infinity) - (x.a.cpl ?? Infinity) || y.a.spend - x.a.spend)[0]
    if (!de) continue
    usados.add(c.id); usados.add(de.id); vistos.add(de.id)
    out.push({ c, de, valor: de.valor, aumento, pace })
  }
  return out
}

/** Sugestão de troca (condição 2), igual no Meta e no Google. */
function sugestaoTroca({ canal, pref, c, de, valor, aumento, pace, lbl, caminho, evidencias }) {
  const R = T.verba.troca, N = T.verba.nivel
  const quem = (x) => `${N[x.nivel]} "${x.nome}"`
  const res = (x) => {
    const txt = x.a.conv > 0 ? T.regras.conjDesligar.resConv({ lbl, cpl: fmtMoney(x.a.cpl), conv: fmtInt(x.a.conv) }) : R.semConv({ gasto: fmtMoney(x.a.spend) })
    return x.roas > 0 ? `${txt}, ROAS ${fmtDec(x.roas, 1)}` : txt
  }
  const lado = (x, novo) => ({ [x.nivel === 'conjunto' ? 'adsetId' : 'campaignId']: x.id, nome: x.nome, nivel: x.nivel, orcDia: x.dia, novo })
  const nomes = { de: quem(de), para: quem(c), valor: fmtMoney(valor) }
  return sugestao({
    chave: `${canal}:trocar_verba:${c.id}`, canal, prioridade: 'media', entidade: c.nome,
    titulo: `${pref}${R.titulo(nomes)}`,
    acao: R.acao({ ...nomes, vDe: fmtMoney(de.dia), vDeNovo: fmtMoney(de.dia - valor), vPara: fmtMoney(c.dia), vParaNovo: fmtMoney(c.dia + valor) }),
    caminho, regra: R.regra,
    contexto: `${pace ? R.semFolga({ aumento: fmtMoney(aumento), folga: fmtMoney(pace.folga), orcamento: fmtMoney(pace.orcamento), ate: fmtDia(pace.ate) }) : R.semOrcamento} ${R.contexto({ ...nomes, resDe: res(de), resPara: res(c) })}`,
    evidencias: [
      ...evidencias,
      { label: R.ev.de, valor: nomes.de }, { label: R.ev.deRes, valor: res(de) },
      { label: R.ev.verbaDe, valor: `${fmtMoney(de.dia)} → ${fmtMoney(de.dia - valor)}` },
      { label: R.ev.verbaPara, valor: `${fmtMoney(c.dia)} → ${fmtMoney(c.dia + valor)}` },
      ...(pace ? evidFolga(pace, aumento).slice(0, 4) : []),
    ],
    passos: R.passos(nomes),
    // Pra quem for executar: `valor` (por dia) é o teto aprovado.
    remanejar: { de: lado(de, de.dia - valor), para: lado(c, c.dia + valor), valor, pct: PCT_AUMENTO * 100 },
    ...(pace && { pace: semMapa(pace) }), condicao: 'troca', horas: 0.5,
  })
}

function regrasMeta(rowsMeta, metas, conta, orcamentos = null, verba = undefined) {
  const out = []
  const metaCpl = metaDe(metas, 'lead')
  if (!rowsMeta.length) return out
  const w = janelas(rowsMeta, 'Dia', 7)
  const atual = w.atual
  const canal = 'meta'
  const pref = conta ? `[${conta}] ` : ''

  // Topo de funil NÃO se avalia por CPL/conversão: lá a régua é visita ao perfil,
  // seguidores e vídeo (gancho, retenção). Toda regra de CPL, conversão e escala
  // olha só campanhas de fundo e meio; a conta como um todo também.
  const accountId = idDe(atual, 'account_id')
  const contaCam = (extra = {}) => caminhoDe(canal, { accountId, ...extra })
  const funilDe = funilDaLinha
  // Meio de engajamento/ThruPlay é MEIO no nome mas não gera conversão: fica fora das regras de CPL.
  const ehConversao = (r) => { const f = funilDe(r); return (f === 'fundo' || f === 'meio') && otimizaConversao(r) }
  const atualConv = atual.filter(ehConversao)
  const tot = aggMeta(atual)
  const totConv = aggMeta(atualConv)
  // Custo médio real da conta por métrica (14 dias, fundo + meio, sem campanha de vaga),
  // base da régua de custo
  const conv14 = [...atualConv, ...w.anterior.filter(ehConversao)]
    .filter((r) => !campanhaDeVaga(r['Nome da campanha']))
  const mediaReal = {}
  for (const mt of ['lead', 'mql', 'compra']) {
    const ag = aggMeta(conv14.filter((r) => metricaDaLinha(r, metas) === mt))
    mediaReal[mt] = ag.conv >= MIN_CONV_MEDIA ? ag.cpl : null
  }
  const ehMediaPropria = (rg) => rg?.fonte === 'campanha' || rg?.fonte === 'conjunto'
  const notaRegua = (rg, lbl) => {
    const meta = rg?.meta ? fmtMoney(rg.meta) : null
    if (ehMediaPropria(rg)) return T.regua.notaPropria({ lbl, media: fmtMoney(rg.valor), teto: rg.teto ? fmtMoney(rg.teto) : null, meta, onde: rg.fonte, corte: fmtMoney(rg.valor * rg.fator), noTeto: rg.fator < MARGEM_MEDIA })
    return rg?.fonte === 'media' ? T.regua.nota({ lbl, media: fmtMoney(rg.media), meta }) : ''
  }
  const evidMedia = (rg, lbl) => {
    if (ehMediaPropria(rg)) return [{ label: T.regua.propriaLabel(lbl, rg.fonte), valor: fmtMoney(rg.valor) }]
    return rg?.media != null ? [{ label: T.regua.mediaLabel(lbl), valor: fmtMoney(rg.media) }] : []
  }

  // Sem entrega: gastou na semana anterior e zerou nos últimos 2 dias
  const ultimos2 = atual.filter((r) => r._d >= addDays(w.fim, -1))
  const gasto2 = ultimos2.reduce((a, r) => a + num(r['Valor investido']), 0)
  const totAnt = aggMeta(w.anterior)
  if (totAnt.spend > 50 && tot.spend > 0 && gasto2 === 0) {
    const R = T.regras.semEntrega
    out.push(sugestao({
      chave: `meta:sem_entrega:${conta || 'conta'}`, canal, prioridade: 'urgente',
      titulo: `${pref}${R.titulo()}`,
      acao: R.acao(),
      caminho: contaCam(),
      regra: R.regra,
      contexto: R.contexto({ gasto: fmtMoney(totAnt.spend) }),
      evidencias: [
        { label: R.ev.gastoAnt, valor: fmtMoney(totAnt.spend) },
        { label: R.ev.gasto2, valor: fmtMoney(gasto2) },
      ],
      passos: R.passos(),
      horas: 0.5,
    }))
  }

  if (metaCpl == null && totConv.spend > 0) {
    const R = T.regras.cplIndefinido
    out.push(sugestao({
      chave: `meta:cpl_indefinido:${conta || 'conta'}`, canal, prioridade: 'media',
      titulo: `${pref}${R.titulo()}`,
      acao: R.acao(),
      regra: R.regra,
      contexto: R.contexto(),
      evidencias: [{ label: R.ev.cplAtual, valor: totConv.cpl != null ? fmtMoney(totConv.cpl) : T.ev.semConversao }],
      passos: R.passos(),
      tipo: 'Estratégia', horas: 0.5,
    }))
  }

  // Por anúncio pelo `ad_id` (identificador único no Meta). O nome NÃO identifica
  // o anúncio: "01" pode existir em vários conjuntos e campanhas, e mesmo dentro
  // do mesmo conjunto dois anúncios podem ter o mesmo nome. Nunca somar métricas
  // de anúncios diferentes só porque o nome coincide. Linhas antigas sem ad_id
  // caem no fallback campanha + conjunto + nome.
  const SEP = '\u0001'
  const chaveAd = (r) => {
    if (!r['Nome do Anúncio']) return null
    const id = (r.ad_id || '').toString().trim()
    return id ? `id${SEP}${id}` : ['nm', r['Nome da campanha'] || '', r['Conjunto de Anúncio'] || '', r['Nome do Anúncio']].join(SEP)
  }
  const porAd = groupRows(atualConv, chaveAd)
  // Anúncios ativos por conjunto (qualquer funil), pra trava de MIN_ADS_CONJUNTO.
  // Conta anúncio com linha na janela e último status ativo.
  const chaveConj = (r) => {
    const id = (r.adset_id || '').toString().trim()
    return id ? `id${SEP}${id}` : ['nm', r['Nome da campanha'] || '', r['Conjunto de Anúncio'] || ''].join(SEP)
  }
  const chaveCamp = (r) => (r.campaign_id || '').toString().trim() || `nm${SEP}${r['Nome da campanha'] || ''}`
  const maisNova = (rs) => rs.reduce((b, r) => (!b || r._d > b._d ? r : b), null)
  const restamNoConj = new Map()
  for (const rs of groupRows(atual, chaveAd).values()) {
    if (isPaused(ultimoStatus(rs, '_d', META_STATUS_AD))) continue
    const c = chaveConj(maisNova(rs))
    restamNoConj.set(c, (restamNoConj.get(c) || 0) + 1)
  }
  // Conjuntos da janela: campanha, status e resultado (pra achar quem recebe a verba)
  const conjs = new Map()
  for (const [c, rs] of groupRows(atual, chaveConj)) {
    const u = maisNova(rs)
    conjs.set(c, {
      nome: u['Conjunto de Anúncio'] || '', camp: chaveCamp(u),
      ativo: !isPaused(u['Status do Conjunto de Anúncio']) && (restamNoConj.get(c) || 0) > 0,
      a: aggMeta(rs), aConv: aggMeta(rs.filter(ehConversao)),
    })
  }
  const desligados = new Set(), destinos = new Set()
  // Custo médio da campanha em 7 dias: gasto ÷ conversões somados dos conjuntos ativos, de mesma métrica.
  const porConjConv = groupRows(atualConv, chaveConj)
  for (const [c, x] of conjs) x.metrica = porConjConv.has(c) ? metricaDe(porConjConv.get(c), metas) : null
  const mediaDaCampanha = (camp, metrica) => {
    const xs = [...conjs].filter(([k, x]) => x.camp === camp && x.metrica === metrica && x.ativo && !desligados.has(k))
    const gasto = xs.reduce((s, [, x]) => s + x.aConv.spend, 0)
    const conv = xs.reduce((s, [, x]) => s + x.aConv.conv, 0)
    return conv >= MIN_CONV_CAMPANHA ? { valor: gasto / conv, conv } : null
  }
  const ativosDaCampanha = (camp) => [...conjs].filter(([k, x]) => x.camp === camp && x.ativo && !desligados.has(k)).length
  // A média que julga os anúncios: a do conjunto quando a campanha tem mais de um ativo (sem 5 conversões no
  // conjunto, vale o teto, e quem decide entre os conjuntos é a regra de passar verba), senão a da campanha.
  const mediaPropria = (cj, metrica) => {
    const o = conjs.get(cj)
    if (!o) return null
    if (ativosDaCampanha(o.camp) < 2) { const m = mediaDaCampanha(o.camp, metrica); return m && { ...m, fonte: 'campanha' } }
    return o.metrica === metrica && o.aConv.conv >= MIN_CONV_CAMPANHA ? { valor: o.aConv.cpl, conv: o.aConv.conv, fonte: 'conjunto' } : null
  }
  // Melhor outro conjunto ativo da mesma campanha; `nota(x)` devolve número (menor =
  // melhor) ou null quando o conjunto não é melhor que o anúncio avaliado.
  const melhorConj = (cj, nota) => {
    const o = conjs.get(cj)
    if (!o) return null
    let best = null
    for (const [c, x] of conjs) {
      if (c === cj || x.camp !== o.camp || !x.ativo || desligados.has(c)) continue
      const v = nota(x)
      if (v != null && (!best || v < best.v)) best = { c, x, v }
    }
    return best
  }
  // Do pior pro menos pior: pausa enquanto o conjunto mantiver MIN_ADS_CONJUNTO ativos.
  // O último anúncio do conjunto: desliga o conjunto junto se houver pra onde levar a
  // verba, senão vira troca de criativo. Exceção (regra do Matheus, 24/12/2026): se ele passou
  // do custo de corte (`porCusto`), o conjunto é desligado mesmo sem destino pra verba.
  // `paraCampanha` = era o único conjunto ativo da campanha (só com aprovação).
  const separarPausaTroca = (itens, notaPara, porCusto = () => false) => {
    const pausar = [], desligarConj = [], trocar = []
    for (const it of itens) {
      const n = restamNoConj.get(it.cj) ?? 1
      if (n - 1 >= MIN_ADS_CONJUNTO) { restamNoConj.set(it.cj, n - 1); pausar.push(it); continue }
      const dest = destinos.has(it.cj) ? null : melhorConj(it.cj, notaPara(it))
      const custo = porCusto(it)
      if (dest || (custo && !destinos.has(it.cj))) {
        const camp = conjs.get(it.cj)?.camp
        const paraCampanha = ![...conjs].some(([c, x]) => c !== it.cj && x.camp === camp && x.ativo && !desligados.has(c))
        desligados.add(it.cj); restamNoConj.set(it.cj, 0)
        if (dest) destinos.add(dest.c)
        desligarConj.push({ ...it, orig: it, porCusto: custo, paraCampanha, dest: dest?.x || null, destId: dest?.c.startsWith('id' + SEP) ? dest.c.slice(3) : null })
      } else trocar.push({ ...it, ativosConj: n, orig: it })
    }
    return { pausar, desligarConj, trocar }
  }
  const trocaChave = (chave, novo) => chave.replace(/^meta:(ad_sem_conv|ad_cpl_alto|ad_ctr_baixo|topo_gancho):/, `meta:${novo}:`)
  // Card de troca: mesmo diagnóstico do card de pausa, ação de subir substituto antes.
  const cardTroca = (base, n, prioridade) => {
    const R = T.regras.adTrocar
    return sugestao({
      ...base,
      chave: trocaChave(base.chave, 'ad_trocar'),
      prioridade,
      titulo: `${pref}${R.titulo({ nome: base.entidade, n })}`,
      acao: R.acao({ n }),
      regra: R.regra,
      contexto: `${base.contexto} ${R.complemento({ n })}`,
      evidencias: [...base.evidencias, { label: R.ev.ativosConj, valor: String(n) }],
      passos: R.passos(),
      tipo: 'Subir Criativo', horas: 1,
    })
  }
  // Card de desligar o conjunto: o anúncio é o último ativo. A verba vai pro melhor
  // conjunto da campanha, quando existe um (`it.dest`).
  const cardDesligarConj = (base, it, prioridade, destRes) => {
    const R = T.regras.conjDesligar
    const o = conjs.get(it.cj)
    const gDia = fmtMoney(o.a.spend / Math.max(1, o.a.dias))
    const dest = it.dest?.nome || null
    return sugestao({
      ...base,
      chave: trocaChave(base.chave, 'conj_desligar'),
      topo: undefined, // aqui a verba vai para outro conjunto: não há troca de vídeo
      prioridade, entidade: it.conj,
      titulo: `${pref}${R.titulo({ conj: it.conj, dest, camp: it.camp, paraCampanha: it.paraCampanha })}`,
      acao: R.acao({ nome: base.entidade, conj: it.conj, dest, camp: it.camp, paraCampanha: it.paraCampanha }),
      regra: R.regra,
      contexto: `${base.contexto} ${R.complemento({ dest, gDia, destRes, paraCampanha: it.paraCampanha })}`,
      evidencias: [
        ...base.evidencias,
        { label: R.ev.gastoDia, valor: gDia },
        ...(dest ? [{ label: R.ev.destino, valor: dest }, { label: R.ev.destinoRes, valor: destRes }] : []),
      ],
      passos: R.passos({ dest, paraCampanha: it.paraCampanha }),
      // Pra quem for executar (pessoa ou agente): o conjunto que recebe a verba.
      destino: dest ? { adsetId: it.destId || null, nome: dest } : undefined,
      // Modo do agente (otimizacoesAgente.js): por custo ele desliga sozinho, menos se a campanha parar.
      porCusto: !!it.porCusto, paraCampanha: !!it.paraCampanha,
      tipo: 'Otimização', horas: 0.5,
    })
  }
  const porAdAnt = groupRows(w.anterior.filter(ehConversao), chaveAd)
  const janelaTxt = T.periodo(fmtDia(w.inicio), fmtDia(w.fim))
  const janelaAntTxt = T.periodo(fmtDia(addDays(w.inicio, -7)), fmtDia(addDays(w.inicio, -1)))
  // Evidência e frase do histórico (anúncio) — vazio se o anúncio não rodou na semana anterior
  // `rg` = régua de custo (reguaDeCusto): média da campanha, meta da calculadora ou média da conta
  const historico = (ant, rg = null, lbl = 'CPL') => {
    const H = T.historico
    if (!ant || ant.spend <= 0) return { frase: '', evid: [{ label: H.naoRodouLabel, valor: H.naoRodou }] }
    const evid = [{ label: H.label(janelaAntTxt), valor: H.valor({ conv: fmtInt(ant.conv), gasto: fmtMoney(ant.spend), lbl, cpl: ant.cpl != null ? fmtMoney(ant.cpl) : null }) }]
    const ref = rg?.valor ?? null
    const bom = ref && ant.cpl != null && ant.cpl <= ref * rg.fator
    const frase = ant.conv > 0
      ? H.converteu({ j: janelaAntTxt, conv: fmtInt(ant.conv), plural: ant.conv > 1, lbl, cpl: fmtMoney(ant.cpl), bom, x: ref ? fmtDec(ant.cpl / ref, 1) : null, refNome: T.regua.nome[rg?.fonte] })
      : H.naoConverteu({ j: janelaAntTxt, gasto: fmtMoney(ant.spend) })
    return { frase, evid, bom }
  }
  const semConv = [], cplAlto = [], ctrBaixo = []
  for (const [k, rs] of porAd) {
    if (isPaused(ultimoStatus(rs, '_d', META_STATUS_AD))) continue
    const a = aggMeta(rs)
    if (a.dias < 3) continue // nunca antes de 72h
    const metrica = metricaDe(rs, metas)
    const meta = metaDe(metas, metrica)
    const rg = reguaDeCusto(meta, mediaReal[metrica], mediaPropria(chaveConj(maisNova(rs)), metrica))
    const gastoMin = rg ? Math.max(GASTO_MINIMO_SEM_RESULTADO, rg.valor * rg.fator) : GASTO_MINIMO_SEM_RESULTADO
    const ultimo = rs.reduce((b, r) => (!b || r._d > b._d ? r : b), null)
    const nome = ultimo['Nome do Anúncio']
    const camp = ultimo['Nome da campanha'] || ''
    const conj = ultimo['Conjunto de Anúncio'] || ''
    const adId = k.startsWith('id' + SEP) ? k.slice(3) : null
    const link = distintos(rs, 'Link do anúncio')[0] || null
    const ids = { adsetId: idDe(rs, 'adset_id'), campaignId: idDe(rs, 'campaign_id') }
    const ant = porAdAnt.has(k) ? aggMeta(porAdAnt.get(k)) : null
    const item = { nome, camp, conj, adId, link, ids, a, ant, metrica, meta, rg, cj: chaveConj(ultimo) }
    const corte = rg ? rg.valor * rg.fator : null
    const gastoCorte = Math.max(GASTO_MINIMO_SEM_RESULTADO, corte || 0) // com o corte em 1×, meta baixa julgaria com gasto de 1 lead
    const rgCtr = reguaDeCusto(meta, mediaReal[metrica])
    if (a.conv === 0 && a.spend >= gastoMin) semConv.push(item)
    else if (corte && a.conv > 0 && a.cpl > corte + 0.005 && a.spend >= gastoCorte) cplAlto.push(item) // meio centavo = arredondamento
    else if (rgCtr && a.spend >= rgCtr.valor && a.ctr != null && a.ctr <= CTR_MIN_ANUNCIO && a.conv === 0) ctrBaixo.push({ ...item, rg: rgCtr })
  }
  // Sem conversão é pior que custo alto, que é pior que CTR baixo: ordem da trava do conjunto.
  semConv.sort((x, y) => y.a.spend - x.a.spend)
  cplAlto.sort((x, y) => y.a.cpl / y.rg.valor - x.a.cpl / x.rg.valor)
  ctrBaixo.sort((x, y) => x.a.ctr - y.a.ctr || y.a.spend - x.a.spend)
  const ehSemConv = new Set(semConv), ehCtrBaixo = new Set(ctrBaixo)
  // Recebe a verba: outro conjunto com conversão, custo menor que o deste anúncio e
  // abaixo do corte da régua (não manda verba pra um conjunto que também está caro)
  const { pausar, desligarConj, trocar } = separarPausaTroca([...semConv, ...cplAlto, ...ctrBaixo], (it) => (x) => {
    const corte = it.rg ? it.rg.valor * it.rg.fator : Infinity
    const melhor = x.aConv.conv > 0 && x.aConv.cpl < corte && (it.a.conv === 0 || x.aConv.cpl < it.a.cpl)
    return melhor ? x.aConv.cpl : null
  }, (it) => !ehCtrBaixo.has(it))
  const cardSemConv = ({ nome, camp, conj, adId, link, ids, a, ant, metrica, rg }) => {
    const h = historico(ant, rg, T.metrica[metrica])
    // Convertia na semana anterior e secou: ainda vale agir, mas não como urgência cega
    const vinhaConvertendo = h.bom
    const R = T.regras.adSemConv
    return {
      chave: `meta:ad_sem_conv:${adId || `${camp}::${conj}::${nome}`}`, canal, prioridade: vinhaConvertendo ? 'alta' : 'urgente', entidade: nome,
      titulo: `${pref}${R.titulo({ nome, gasto: fmtMoney(a.spend) })}`,
      acao: R.acao(),
      caminho: contaCam({ campanha: camp, conjunto: conj, anuncio: nome, adId, link, ...ids }),
      regra: R.regra,
      contexto: R.contexto({ conj, camp, gasto: fmtMoney(a.spend), dias: a.dias, j: janelaTxt, frase: h.frase, nota: ehMediaPropria(rg) ? notaRegua(rg, T.metrica[metrica]) : '' }),
      evidencias: [
        { label: T.ev.janela, valor: janelaTxt },
        { label: T.ev.gasto, valor: fmtMoney(a.spend) },
        { label: T.ev.conversoes, valor: '0' },
        ...evidMedia(rg, T.metrica[metrica]),
        ...h.evid,
        { label: T.ev.ctrLink, valor: fmtPct(a.ctr) },
        { label: R.ev.diasNoAr, valor: String(a.dias) },
      ],
      passos: R.passos(),
      horas: 0.5,
    }
  }
  const cardCplAlto = ({ nome, camp, conj, adId, link, ids, a, ant, metrica, meta, rg }) => {
    const lbl = T.metrica[metrica]
    const h = historico(ant, rg, lbl)
    const R = T.regras[{ conjunto: 'adCplAltoPropria', campanha: 'adCplAltoPropria', media: 'adCplAltoMedia', meta: 'adCplAlto' }[rg.fonte]]
    const x = fmtDec(a.cpl / rg.valor, 2)
    return {
      chave: `meta:ad_cpl_alto:${adId || `${camp}::${conj}::${nome}`}`, canal, prioridade: 'alta', entidade: nome,
      titulo: `${pref}${R.titulo({ nome, lbl, cpl: fmtMoney(a.cpl), meta: fmtMoney(rg.valor), media: fmtMoney(rg.valor), onde: rg.fonte })}`,
      acao: R.acao({ lbl, x, onde: rg.fonte }),
      caminho: contaCam({ campanha: camp, conjunto: conj, anuncio: nome, adId, link, ...ids }),
      regra: R.regra,
      contexto: R.contexto({ conj, camp, lbl, x, j: janelaTxt, frase: h.frase, nota: notaRegua(rg, lbl), onde: rg.fonte }),
      evidencias: [
        { label: T.ev.janela, valor: janelaTxt },
        ...h.evid,
        { label: lbl.charAt(0).toUpperCase() + lbl.slice(1), valor: fmtMoney(a.cpl) },
        ...(meta ? [{ label: T.metricaMeta[metrica], valor: fmtMoney(meta) }] : []),
        ...evidMedia(rg, lbl),
        { label: T.ev.gasto, valor: fmtMoney(a.spend) },
        { label: T.ev.conversoes, valor: fmtInt(a.conv) },
      ],
      passos: R.passos(),
      horas: 0.5,
    }
  }
  const cardCtrBaixo = ({ nome, camp, conj, adId, link, ids, a, ant, metrica, meta, rg }) => {
    const lbl = T.metrica[metrica]
    const h = historico(ant, rg, lbl)
    const R = T.regras.adCtrBaixo
    return {
      chave: `meta:ad_ctr_baixo:${adId || `${camp}::${conj}::${nome}`}`, canal, prioridade: 'alta', entidade: nome,
      titulo: `${pref}${R.titulo({ nome, ctr: fmtPct(a.ctr), gasto: fmtMoney(a.spend) })}`,
      acao: R.acao({ ctr: fmtPct(a.ctr) }),
      caminho: contaCam({ campanha: camp, conjunto: conj, anuncio: nome, adId, link, ...ids }),
      regra: R.regra,
      contexto: R.contexto({ conj, camp, ctr: fmtPct(a.ctr), gasto: fmtMoney(a.spend), dias: a.dias, j: janelaTxt, lbl, ref: fmtMoney(rg.valor), refNome: T.regua.nome[rg.fonte], frase: h.frase, nota: notaRegua(rg, lbl) }),
      evidencias: [
        { label: T.ev.janela, valor: janelaTxt },
        { label: T.ev.ctrLink, valor: fmtPct(a.ctr) },
        { label: T.ev.gasto, valor: fmtMoney(a.spend) },
        ...(meta ? [{ label: T.metricaMeta[metrica], valor: fmtMoney(meta) }] : []),
        ...evidMedia(rg, lbl),
        { label: T.ev.conversoes, valor: fmtInt(a.conv) },
        ...h.evid,
      ],
      passos: R.passos(),
      horas: 0.5,
    }
  }
  const cardDoAnuncio = (it) => {
    const o = it.orig || it
    return ehSemConv.has(o) ? cardSemConv(it) : ehCtrBaixo.has(o) ? cardCtrBaixo(it) : cardCplAlto(it)
  }
  // Só os 5 piores de cada regra viram sugestão
  for (const it of pausar.filter((i) => ehSemConv.has(i)).slice(0, 5)) out.push(sugestao(cardSemConv(it)))
  for (const it of pausar.filter((i) => !ehSemConv.has(i) && !ehCtrBaixo.has(i)).slice(0, 5)) out.push(sugestao(cardCplAlto(it)))
  for (const it of pausar.filter((i) => ehCtrBaixo.has(i)).slice(0, 5)) out.push(sugestao(cardCtrBaixo(it)))
  for (const it of trocar.slice(0, 5)) {
    out.push(cardTroca(cardDoAnuncio(it), it.ativosConj, 'alta'))
  }
  for (const it of desligarConj.slice(0, 5)) {
    const d = it.dest?.aConv
    const destRes = d ? T.regras.conjDesligar.resConv({ lbl: T.metrica[it.metrica], cpl: fmtMoney(d.cpl), conv: fmtInt(d.conv) }) : null
    out.push(cardDesligarConj(cardDoAnuncio(it), it, 'alta', destRes))
  }

  // ─── Remanejar verba entre conjuntos (pedido do Matheus, 21/11/2026) ──────────
  // Conjunto ABO que nos 7 dias custou ≥ 1,5× a média dos conjuntos da própria campanha
  // (ou gastou isso sem nenhum resultado) perde 20% do orçamento diário, que vai pro
  // conjunto que mais performa na mesma campanha. A meta da calculadora NÃO entra (regra
  // do Matheus, 23/12/2026): com a meta folgada, um conjunto 4× mais caro que o vizinho
  // passava batido (Colégio Cordeiro: Oferta R$ 35,44, Genérico R$ 8,23, meta R$ 29,85).
  // Fora: campanha com 1 conjunto ativo ou menos de 5 conversões na janela, CBO (a verba é
  // da campanha) e conjunto que a regra do último anúncio já mandou desligar.
  // Hierarquia (regra do Matheus, 29/12/2026): primeiro o agente procura anúncio para cortar no conjunto; só
  // passa verba quando não há nenhum. Cede também o conjunto acima do teto (calculadora) e da média da campanha.
  const reTag = (tag) => new RegExp(`(^|[^a-z])${tag}([^a-z]|$)`, 'i')
  const comCorte = new Set([...pausar, ...trocar].map((it) => it.cj))
  const remanejar = []
  for (const [c, o] of conjs) {
    if (!o.ativo || desligados.has(c) || comCorte.has(c)) continue
    const rs = porConjConv.get(c)
    if (!rs) continue
    const ult = maisNova(rs)
    if (isPaused(ult['Status da Campanha'])) continue
    const a = aggMeta(rs)
    if (a.dias < 3) continue // nunca antes de 72h
    const nAtivos = ativosDaCampanha(o.camp)
    if (nAtivos < 2) continue
    const metrica = o.metrica
    const rg = mediaDaCampanha(o.camp, metrica)
    if (!rg) continue
    const teto = metaDe(metas, metrica) || mediaReal[metrica] || null
    const corte = Math.min(rg.valor * FATOR_MEDIA_CAMPANHA, Math.max(teto || Infinity, rg.valor))
    if (!(a.spend >= corte && (a.conv === 0 || a.cpl >= corte))) continue
    const camp = ult['Nome da campanha'] || ''
    const adsetId = idDe(rs, 'adset_id'), campaignId = idDe(rs, 'campaign_id')
    const orcConj = orcDe(orcamentos, adsetId)
    // ABO/CBO: do snapshot de status (meta_status); sem ele, só pela marca no nome.
    const tipoOrc = orcConj?.orc || orcDe(orcamentos, campaignId)?.orc
      || (reTag('cbo').test(camp) ? 'CBO' : reTag('abo').test(camp) ? 'ABO' : null)
    if (tipoOrc !== 'ABO') continue
    const dest = melhorConj(c, (x) => (x.metrica === metrica && x.aConv.conv > 0 && x.aConv.cpl < rg.valor ? x.aConv.cpl : null))
    if (!dest) continue
    const destId = dest.c.startsWith('id' + SEP) ? dest.c.slice(3) : null
    remanejar.push({ c, o, a, rs, metrica, rg, corte, camp, adsetId, campaignId, orcConj, dest, destId, nAtivos })
  }
  // Os mais caros primeiro (sem conversão conta como o pior); 5 no máximo, como as outras.
  const peso = (it) => (it.a.conv === 0 ? Infinity : it.a.cpl / it.rg.valor)
  remanejar.sort((x, y) => peso(y) - peso(x) || y.a.spend - x.a.spend)
  for (const { o, a, metrica, rg, corte, camp, adsetId, campaignId, orcConj, dest, destId, nAtivos } of remanejar.slice(0, 5)) {
    const R = T.regras.conjRemanejar
    const lbl = T.metrica[metrica]
    const conj = o.nome, destNome = dest.x.nome
    const diaAtual = orcConj?.orcDia || null
    const valor = diaAtual ? Math.round(diaAtual * 0.2 * 100) / 100 : null
    const diaDest = orcDe(orcamentos, destId)?.orcDia || null
    const d = dest.x.aConv
    const destRes = T.regras.conjDesligar.resConv({ lbl, cpl: fmtMoney(d.cpl), conv: fmtInt(d.conv) })
    const semConv = a.conv === 0
    out.push(sugestao({
      chave: `meta:conj_remanejar:${adsetId || `${camp}::${conj}`}`, canal, prioridade: 'alta', entidade: conj,
      titulo: `${pref}${R.titulo({ conj, dest: destNome })}`,
      acao: R.acao({
        conj, dest: destNome,
        de: diaAtual ? fmtMoney(diaAtual) : null, deNovo: diaAtual ? fmtMoney(diaAtual - valor) : null,
        valor: valor ? fmtMoney(valor) : null,
        para: diaDest ? fmtMoney(diaDest) : null, paraNovo: diaDest && valor ? fmtMoney(diaDest + valor) : null,
      }),
      caminho: contaCam({ campanha: camp, conjunto: conj, campaignId, adsetId }),
      regra: R.regra,
      contexto: R.contexto({
        conj, camp, gasto: fmtMoney(a.spend), j: janelaTxt, semConv, lbl,
        cpl: semConv ? null : fmtMoney(a.cpl), x: semConv ? null : fmtDec(a.cpl / rg.valor, 1),
        media: fmtMoney(rg.valor), n: nAtivos, dest: destNome, destRes,
      }),
      evidencias: [
        { label: T.ev.janela, valor: janelaTxt },
        { label: T.ev.gasto, valor: fmtMoney(a.spend) },
        { label: T.ev.conversoes, valor: fmtInt(a.conv) },
        ...(semConv ? [] : [{ label: lbl.charAt(0).toUpperCase() + lbl.slice(1), valor: fmtMoney(a.cpl) }]),
        { label: R.ev.media, valor: `${fmtMoney(rg.valor)} (${fmtInt(rg.conv)})` },
        { label: R.ev.corte, valor: fmtMoney(corte) },
        { label: R.ev.conjAtivos, valor: String(nAtivos) },
        ...(diaAtual ? [{ label: R.ev.orcAtual, valor: fmtMoney(diaAtual) }, { label: R.ev.orcNovo, valor: fmtMoney(diaAtual - valor) }] : []),
        { label: R.ev.destino, valor: destNome },
        { label: R.ev.destinoRes, valor: destRes },
        ...(diaDest ? [{ label: R.ev.destinoOrc, valor: fmtMoney(diaDest) }] : []),
      ],
      passos: R.passos({ conj, dest: destNome, valor: valor ? fmtMoney(valor) : null }),
      // Pra quem for executar (pessoa ou robô): de onde sai, pra onde vai e quanto.
      remanejar: {
        de: { adsetId, nome: conj, orcDia: diaAtual, novo: diaAtual ? diaAtual - valor : null },
        para: { adsetId: destId, nome: destNome, orcDia: diaDest, novo: diaDest && valor ? diaDest + valor : null },
        valor, pct: 20,
      },
      tipo: 'Otimização', horas: 0.5,
    }))
  }

  // ─── Remanejar verba entre campanhas (pedido do Matheus, 24/12/2026) ──────────
  // A "mesma oferta" não está nos dados: o motor garante etapa, métrica e tipo de resultado, e quem
  // aprova confere a oferta (está nos passos do cartão). Sem o orçamento de agora dos dois lados
  // (snapshot meta_status) ou com orçamento vitalício, não sugere. Uma troca por grupo por vez. Conta
  // sem dado nos últimos 3 dias (parada, ou renomeada no Meta) fica fora: a janela seria antiga.
  const roasDe = (rs) => {
    const g = rs.reduce((s, r) => s + num(r['Valor investido']), 0)
    return g > 0 ? rs.reduce((s, r) => s + num(r['ROAS de vendas']) * num(r['Valor investido']), 0) / g : 0
  }
  // { dia, conjuntos }: em ABO, só os conjuntos que rodaram na janela. O Meta também chama de ativo o
  // conjunto sem anúncio no ar, e verba posta nele não gasta: a lista vai para quem executa.
  const verbaDaCampanha = (camp) => {
    const o = orcDe(orcamentos, camp)
    if (o?.orcDia && o.orc !== 'ABO') return { dia: o.orcDia } // em ABO, a campanha traz a soma dos conjuntos
    const ativos = [...conjs].filter(([k, x]) => x.camp === camp && x.ativo && !desligados.has(k))
      .map(([k]) => (k.startsWith('id' + SEP) ? { id: k.slice(3), dia: orcDe(orcamentos, k.slice(3))?.orcDia } : {}))
    return ativos.length && ativos.every((x) => x.dia) ? { dia: ativos.reduce((s, x) => s + x.dia, 0), conjuntos: ativos.map((x) => x.id) } : null
  }
  const grupos = new Map()
  const grupoDe = (ult, metrica) => [RE_REMARKETING.test(ult['Nome da campanha'] || '') ? 'rmkt' : funilDe(ult), metrica, ult['Tipo de resultado'] || ''].join(SEP)
  const foraDaTroca = CONTAS_VERBA_FIXA.test(atual[0]?.['Nome da conta'] || '') || !(w.fim >= addDays(hojeSP(), -3))
  for (const [camp, rs] of foraDaTroca ? [] : groupRows(atualConv, chaveCamp)) {
    const ult = maisNova(rs), nome = ult['Nome da campanha'] || ''
    if (isPaused(ult['Status da Campanha']) || campanhaDeVaga(nome) || ![...conjs.values()].some((x) => x.camp === camp && x.ativo)) continue
    const a = aggMeta(rs)
    if (a.spend <= 0) continue
    const metrica = metricaDe(rs, metas)
    const k = grupoDe(ult, metrica)
    if (!grupos.has(k)) grupos.set(k, [])
    grupos.get(k).push({ camp, nome, rs, a, metrica, id: idDe(rs, 'campaign_id') })
  }
  for (const g of grupos.values()) {
    const conv = g.reduce((s, x) => s + x.a.conv, 0)
    if (g.length < 2 || conv < MIN_CONV_CAMPANHA) continue
    const media = g.reduce((s, x) => s + x.a.spend, 0) / conv
    const corte = media * FATOR_MEDIA_GRUPO
    const metrica = g[0].metrica
    for (const x of g) x.roas = metrica === 'compra' ? roasDe(x.rs) : null
    const cedem = g.filter((x) => x.a.dias >= 3 && x.a.spend >= media * GASTO_MIN_GRUPO && (x.a.conv === 0 || x.a.cpl >= corte))
      .sort((x, y) => (y.a.cpl ?? Infinity) - (x.a.cpl ?? Infinity) || y.a.spend - x.a.spend)
    const recebem = g.filter((x) => {
      if (x.a.conv < MIN_CONV_CAMPANHA || x.a.cpl >= media) return false
      x.a3 = aggMeta(x.rs.filter((r) => r._d >= addDays(w.fim, -2)))
      return x.a3.cpl != null && x.a3.cpl <= media // segue abaixo da média nos últimos 3 dias
    }).sort((x, y) => x.a.cpl - y.a.cpl)
    let troca = null
    for (const de of cedem) {
      const para = recebem.find((x) => metrica !== 'compra' || x.roas > de.roas)
      de.v = verbaDaCampanha(de.camp)
      if (para) para.v = verbaDaCampanha(para.camp)
      const vDe = de.v?.dia, vPara = para?.v?.dia
      const valor = vDe && vPara ? Math.floor(Math.min(vDe, vPara) * PCT_REMANEJAR_CAMP * 100) / 100 : 0
      if (de.id && para?.id && valor >= 1) { troca = { de, para, vDe, vPara, valor }; break }
    }
    if (!troca) continue
    const { de, para, vDe, vPara, valor } = troca
    const R = T.regras.campRemanejar
    const lbl = T.metrica[metrica], Lbl = lbl.charAt(0).toUpperCase() + lbl.slice(1)
    const semConv = de.a.conv === 0
    const antRows = w.anterior.filter((r) => ehConversao(r) && chaveCamp(r) === de.camp)
    const h = historico(antRows.length ? aggMeta(antRows) : null, null, lbl)
    const comRoas = (txt, x) => (x.roas > 0 ? `${txt}, ROAS ${fmtDec(x.roas, 1)}` : txt)
    const destRes = comRoas(T.regras.conjDesligar.resConv({ lbl, cpl: fmtMoney(para.a.cpl), conv: fmtInt(para.a.conv) }), para)
    out.push(sugestao({
      chave: `meta:camp_remanejar:${de.id}`, canal, prioridade: 'alta', entidade: de.nome,
      titulo: `${pref}${R.titulo({ valor: fmtMoney(valor), de: de.nome, para: para.nome })}`,
      acao: R.acao({
        de: de.nome, para: para.nome, valor: fmtMoney(valor),
        vDe: fmtMoney(vDe), vDeNovo: fmtMoney(vDe - valor), vPara: fmtMoney(vPara), vParaNovo: fmtMoney(vPara + valor),
      }),
      caminho: contaCam({ campanha: de.nome, campaignId: de.id }),
      regra: R.regra,
      contexto: R.contexto({
        de: de.nome, para: para.nome, gasto: fmtMoney(de.a.spend), j: janelaTxt, semConv, lbl, n: g.length,
        cpl: semConv ? null : fmtMoney(de.a.cpl), x: semConv ? null : fmtDec(de.a.cpl / media, 1), media: fmtMoney(media), destRes,
      }),
      evidencias: [
        { label: T.ev.janela, valor: janelaTxt },
        { label: T.ev.gasto, valor: fmtMoney(de.a.spend) },
        { label: T.ev.conversoes, valor: fmtInt(de.a.conv) },
        ...(semConv ? [] : [{ label: Lbl, valor: fmtMoney(de.a.cpl) }]),
        ...(metrica === 'compra' ? [{ label: 'ROAS', valor: fmtDec(de.roas, 1) }] : []),
        { label: R.ev.media, valor: `${fmtMoney(media)} (${fmtInt(conv)})` },
        { label: R.ev.corte, valor: fmtMoney(corte) },
        ...h.evid,
        { label: R.ev.destino, valor: para.nome },
        { label: R.ev.destinoRes, valor: destRes },
        { label: R.ev.destino3d(lbl), valor: fmtMoney(para.a3.cpl) },
        { label: R.ev.verbaDe, valor: `${fmtMoney(vDe)} → ${fmtMoney(vDe - valor)}` },
        { label: R.ev.verbaPara, valor: `${fmtMoney(vPara)} → ${fmtMoney(vPara + valor)}` },
        { label: R.ev.comparadas, valor: g.map((x) => x.nome).join(', ') },
      ],
      passos: R.passos({ de: de.nome, para: para.nome, valor: fmtMoney(valor), lead: metrica === 'lead' }),
      // Pra quem for executar: `valor` (por dia) é o teto aprovado.
      remanejar: {
        de: { campaignId: de.id, nome: de.nome, orcDia: vDe, novo: vDe - valor, conjuntos: de.v.conjuntos },
        para: { campaignId: para.id, nome: para.nome, orcDia: vPara, novo: vPara + valor, conjuntos: para.v.conjuntos },
        valor, pct: PCT_REMANEJAR_CAMP * 100,
      },
      tipo: 'Otimização', horas: 0.5,
    }))
  }

  // Por campanha
  const porCamp = groupRows(atual, (r) => r['Nome da campanha'])
  const porCampAnt = groupRows(w.anterior, (r) => r['Nome da campanha'])
  let temFundo = false, temTopo = false
  const escalaveis = []
  for (const [camp, rs] of porCamp) {
    const a = aggMeta(rs)
    if (a.spend <= 0) continue
    const ultCamp = rs.reduce((b, r) => (!b || r._d > b._d ? r : b), null)
    const funil = funilDe(ultCamp)
    if (funil === 'fundo') temFundo = true
    if (funil === 'topo') temTopo = true
    // Campanha pausada hoje não recebe sugestão de CTR, saturação nem escala.
    const campPausada = isPaused(ultCamp['Status da Campanha'])
    const adsAtivos = new Set(rs.filter((r) => !isPaused(r[META_STATUS_AD])).map((r) => r['Nome do Anúncio'])).size
    const ant = porCampAnt.get(camp) ? aggMeta(porCampAnt.get(camp)) : null

    if (funil !== 'topo' && !campPausada && otimizaConversao(ultCamp) && a.spend >= 50 && a.imps >= 2000 && a.ctr != null && a.ctr < 0.5) {
      const R = T.regras.ctrBaixo
      out.push(sugestao({
        chave: `meta:ctr_baixo:${camp}`, canal, prioridade: 'alta', entidade: camp,
        titulo: `${pref}${R.titulo({ camp, ctr: fmtPct(a.ctr) })}`,
        acao: R.acao(),
        caminho: contaCam({ campanha: camp, campaignId: idDe(rs, 'campaign_id') }),
        regra: R.regra,
        contexto: R.contexto({ imps: fmtInt(a.imps), ctr: fmtPct(a.ctr) }),
        evidencias: [
          { label: T.ev.ctrLink, valor: fmtPct(a.ctr) },
          { label: T.ev.impressoes, valor: fmtInt(a.imps) },
          { label: T.ev.gasto, valor: fmtMoney(a.spend) },
          { label: T.ev.adsAtivos, valor: String(adsAtivos) },
        ],
        passos: R.passos(),
        tipo: 'Subir Criativo', horas: 1,
      }))
    }

    if (funil === 'fundo' && !campPausada && a.freq != null && a.freq >= 3.5 && ant?.ctr != null && a.ctr != null && a.ctr < ant.ctr * 0.9) {
      const R = T.regras.saturacao
      out.push(sugestao({
        chave: `meta:saturacao:${camp}`, canal, prioridade: 'alta', entidade: camp,
        titulo: `${pref}${R.titulo({ camp, freq: fmtDec(a.freq, 1) })}`,
        acao: R.acao(),
        caminho: contaCam({ campanha: camp, campaignId: idDe(rs, 'campaign_id') }),
        regra: R.regra,
        contexto: R.contexto({ freq: fmtDec(a.freq, 1), ctrAnt: fmtPct(ant.ctr), ctr: fmtPct(a.ctr) }),
        evidencias: [
          { label: R.ev.frequencia, valor: fmtDec(a.freq, 2) },
          { label: R.ev.ctrVs, valor: `${fmtPct(a.ctr)} vs ${fmtPct(ant.ctr)}` },
          { label: T.ev.gasto, valor: fmtMoney(a.spend) },
        ],
        passos: R.passos(),
        tipo: 'Subir Criativo', horas: 1,
      }))
    }

    // Escalar: conjunto com custo ≤ 0,8× a meta da métrica dele, volume e estabilidade (3 dias). Só fundo/meio.
    if (!campPausada && (funil === 'fundo' || funil === 'meio')) {
      const porConj = groupRows(rs.filter(ehConversao), (r) => r['Conjunto de Anúncio'])
      for (const [conj, crs] of porConj) {
        const c = aggMeta(crs)
        const mtr = metricaDe(crs, metas), mC = metaDe(metas, mtr), lC = T.metrica[mtr]
        if (!mC || c.conv < 3 || c.cpl == null || c.cpl > mC * 0.8 || c.dias < 3) continue
        const ult3 = aggMeta(crs.filter((r) => r._d >= addDays(w.fim, -2)))
        if (ult3.cpl == null || ult3.cpl > mC) continue
        escalaveis.push({ camp, conj, crs, c, ult3, mC, lC })
      }
    }
  }

  // ─── Pedir criativo, conjunto a conjunto (pedido do Matheus, 29/12/2026) ──────
  // Conjunto de fundo no ar com menos de ALVO_CRIATIVOS ativos (zero também conta) e sem gaveta. A foto de agora
  // vem do snapshot (dash_orcamentos_meta); sem ela não dá para saber da gaveta, então a regra não roda.
  const jaPede = new Set(trocar.map((it) => it.cj)) // o cartão "Trocar o criativo" já pede
  const porConjTodos = groupRows(atual, chaveConj)
  for (const [c, o] of conjs) {
    const rs = porConjTodos.get(c), ult = maisNova(rs), foto = orcDe(orcamentos, idDe(rs, 'adset_id'))
    if (foto?.ads == null || foto.ads >= ALVO_CRIATIVOS || foto.gaveta > 0 || jaPede.has(c)) continue
    if (funilDe(ult) !== 'fundo' || isPaused(ult['Status da Campanha']) || campanhaDeVaga(ult['Nome da campanha']) || o.a.spend < 30) continue
    const camp = ult['Nome da campanha'] || '', conj = o.nome, n = foto.ads, falta = ALVO_CRIATIVOS - n
    const lbl = T.metrica[metricaDe(rs, metas)]
    const ads = [...groupRows(rs, chaveAd)].map(([, ar]) => ({ nome: maisNova(ar)['Nome do Anúncio'].replace(/_TESTADO$/i, ''), a: aggMeta(ar) }))
    const top = ads.filter((x) => x.a.conv > 0).sort((x, y) => x.a.cpl - y.a.cpl)[0]
    const campeao = top && { nome: top.nome, video: !!top.a.temVideo, res: `${lbl} ${fmtMoney(top.a.cpl)}` }
    const usados = ads.sort((x, y) => y.a.spend - x.a.spend).slice(0, 3).map((x) => x.nome)
    const R = T.regras.poucosCriativos
    out.push(sugestao({
      chave: `meta:poucos_criativos:${idDe(rs, 'adset_id')}`, canal, prioridade: n ? 'media' : 'alta', entidade: conj,
      titulo: `${pref}${R.titulo({ conj, n, falta })}`,
      acao: R.acao({ falta, campeao, usados }),
      caminho: contaCam({ campanha: camp, conjunto: conj, campaignId: idDe(rs, 'campaign_id'), adsetId: idDe(rs, 'adset_id') }),
      regra: R.regra,
      contexto: R.contexto({ conj, camp, n }),
      evidencias: [
        { label: T.ev.adsAtivos, valor: String(n) },
        { label: R.ev.gaveta, valor: '0' },
        ...(campeao ? [{ label: R.ev.referencia, valor: `${campeao.nome} (${campeao.res})` }] : []),
        { label: R.ev.gastoConjunto, valor: fmtMoney(o.a.spend) },
      ],
      passos: R.passos({ falta }),
      tipo: 'Subir Criativo', horas: 1,
    }))
  }

  // Quem merece mais verba (acima) só recebe com folga no orçamento do cliente ou tirando de outro (repartirVerba).
  // Dono da verba: o conjunto (ABO) ou a campanha (CBO).
  const donoDaVerba = (adsetId, campaignId) => {
    const oc = orcDe(orcamentos, adsetId), op = orcDe(orcamentos, campaignId)
    if (oc?.orcDia) return { nivel: 'conjunto', id: adsetId, dia: oc.orcDia }
    return op?.orcDia && op.orc !== 'ABO' ? { nivel: 'campanha', id: campaignId, dia: op.orcDia } : null
  }
  const unidades = new Map()
  for (const [k, x] of conjs) {
    const rs = porConjConv.get(k)
    if (!x.ativo || desligados.has(k) || !rs) continue
    const ult = maisNova(rs), camp = ult['Nome da campanha'] || ''
    const u = donoDaVerba(idDe(rs, 'adset_id'), idDe(rs, 'campaign_id'))
    if (!u || isPaused(ult['Status da Campanha'])) continue
    if (!unidades.has(u.id)) unidades.set(u.id, { ...u, nome: u.nivel === 'conjunto' ? x.nome : camp, rs: [], trocavel: !campanhaDeVaga(camp) })
    unidades.get(u.id).rs.push(...rs)
  }
  for (const u of unidades.values()) {
    const metrica = metricaDe(u.rs, metas)
    Object.assign(u, { a: aggMeta(u.rs), grupo: grupoDe(maisNova(u.rs), metrica), roas: metrica === 'compra' ? roasDe(u.rs) : null })
  }
  // O que as trocas acima já mexem hoje: não entra em outra troca, e quem está cedendo não recebe.
  const cedendo = new Set(), presos = new Set([...destinos].map((k) => k.slice(3)))
  for (const { remanejar: m } of out) {
    if (!m) continue
    for (const id of [m.de.adsetId, m.de.campaignId, ...(m.de.conjuntos || [])]) if (id) { cedendo.add(id); presos.add(id) }
    for (const id of [m.para.adsetId, m.para.campaignId, ...(m.para.conjuntos || [])]) if (id) presos.add(id)
  }
  const candidatos = escalaveis.sort((x, y) => x.c.cpl / x.mC - y.c.cpl / y.mC).map((e) => {
    const adsetId = idDe(e.crs, 'adset_id'), campaignId = idDe(e.crs, 'campaign_id')
    const dono = donoDaVerba(adsetId, campaignId), u = dono && unidades.get(dono.id)
    return { ...(u || dono || { id: adsetId || `${e.camp}::${e.conj}`, dia: null }), base: e.c.spend / 7, e, adsetId, campaignId, trocavel: !!u?.trocavel && u.a.cpl != null && u.a.cpl <= e.mC }
  }).filter((c) => !cedendo.has(c.id))
  for (const { c, de, valor, aumento, pace } of repartirVerba({
    candidatos, unidades: [...unidades.values()], verba, presos, podeTrocar: !foraDaTroca,
  })) {
    const { camp, conj, c: a, ult3, mC, lC } = c.e
    const R = T.regras.escalar
    const caminho = contaCam({ campanha: camp, conjunto: conj, campaignId: c.campaignId, adsetId: c.adsetId })
    const evidencias = [
      { label: R.ev.sete(lC), valor: fmtMoney(a.cpl) },
      { label: R.ev.tres(lC), valor: fmtMoney(ult3.cpl) },
      { label: T.ev.conversoes, valor: fmtInt(a.conv) },
      { label: T.ev.gasto, valor: fmtMoney(a.spend) },
    ]
    if (de) {
      out.push(sugestaoTroca({ canal, pref, c, de, valor, aumento, pace, lbl: lC, caminho, evidencias }))
      continue
    }
    out.push(sugestao({
      chave: `meta:escalar:${camp}::${conj}`, canal, prioridade: 'media', entidade: conj,
      titulo: `${pref}${R.titulo({ conj, lbl: lC, cpl: fmtMoney(a.cpl), meta: fmtMoney(mC) })}`,
      acao: R.acao({ de: c.dia ? fmtMoney(c.dia) : null, para: c.dia ? fmtMoney(c.dia * (1 + PCT_AUMENTO)) : null, camp: c.nivel === 'campanha' ? camp : null }),
      caminho, regra: R.regra,
      contexto: `${R.contexto({ camp, lbl: lC, pct: Math.round((1 - a.cpl / mC) * 100), conv: fmtInt(a.conv) })} ${contextoFolga(pace)}`,
      evidencias: [...evidencias, ...evidFolga(pace, aumento)],
      passos: R.passos(),
      pace: semMapa(pace), condicao: 'pace', horas: 0.5,
    }))
  }

  // Custo das campanhas de conversão (fundo + meio) piorou vs semana anterior, uma
  // conta por métrica: somar conversa de WhatsApp com compra num CPL só não diz nada.
  // A chave de lead continua a de antes; MQL e compra ganham sufixo.
  const convAnt = w.anterior.filter(ehConversao)
  for (const metrica of ['lead', 'mql', 'compra']) {
    const daMetrica = (r) => metricaDaLinha(r, metas) === metrica
    const totM = aggMeta(atualConv.filter(daMetrica))
    const totMAnt = aggMeta(convAnt.filter(daMetrica))
    if (!(totM.cpl != null && totMAnt.cpl != null && totMAnt.conv >= 3 && totM.cpl > totMAnt.cpl * 1.3)) continue
    const lbl = T.metrica[metrica]
    const Lbl = lbl.charAt(0).toUpperCase() + lbl.slice(1)
    const R = T.regras.cplPiorou
    out.push(sugestao({
      chave: `meta:cpl_piorou:${conta || 'conta'}${metrica === 'lead' ? '' : `:${metrica}`}`, canal, prioridade: 'alta',
      titulo: `${pref}${R.titulo({ lbl, ant: fmtMoney(totMAnt.cpl), atual: fmtMoney(totM.cpl) })}`,
      acao: R.acao({ lbl }),
      caminho: contaCam(),
      regra: R.regra,
      contexto: R.contexto({ lbl, pct: Math.round((totM.cpl / totMAnt.cpl - 1) * 100) }),
      evidencias: [
        { label: R.ev.atual(lbl, Lbl), valor: fmtMoney(totM.cpl) },
        { label: R.ev.anterior(lbl, Lbl), valor: fmtMoney(totMAnt.cpl) },
        { label: R.ev.conversoes, valor: `${fmtInt(totM.conv)} / ${fmtInt(totMAnt.conv)}` },
        { label: R.ev.gasto, valor: `${fmtMoney(totM.spend)} / ${fmtMoney(totMAnt.spend)}` },
      ],
      passos: R.passos({ lbl }),
      tipo: 'Relatório', horas: 1,
    }))
  }

  // ─── Topo de funil: avaliado por vídeo (gancho, retenção, tempo médio) ──────
  // Protocolo: taxa de gancho acima de 30%, tempo médio bom acima de 10 s,
  // renovar criativos a cada 7 dias mantendo os melhores. Visitas ao perfil e
  // seguidores não chegam ao dash, então ficam de fora aqui.
  const porAdTopo = groupRows(atual.filter((r) => funilDe(r) === 'topo'), chaveAd)
  const ganchoBaixo = []
  for (const [k, rs] of porAdTopo) {
    if (isPaused(ultimoStatus(rs, '_d', META_STATUS_AD))) continue
    const a = aggMeta(rs)
    if (a.dias < 3 || a.spend < GASTO_MINIMO_SEM_RESULTADO || a.imps < 2000 || !a.temVideo || a.gancho == null) continue
    if (a.gancho < 30) {
      const ultimo = rs.reduce((b, r) => (!b || r._d > b._d ? r : b), null)
      ganchoBaixo.push({
        nome: ultimo['Nome do Anúncio'], camp: ultimo['Nome da campanha'] || '', conj: ultimo['Conjunto de Anúncio'] || '',
        adId: k.startsWith('id' + SEP) ? k.slice(3) : null, link: distintos(rs, 'Link do anúncio')[0] || null, a,
        adsetId: idDe(rs, 'adset_id'), campaignId: idDe(rs, 'campaign_id'), cj: chaveConj(ultimo),
      })
    }
  }
  // Mesma trava do conjunto: o vídeo só é pausado se sobrarem MIN_ADS_CONJUNTO ativos
  // Recebe a verba: outro conjunto com taxa de gancho dentro do mínimo de 30%
  const topo = separarPausaTroca(ganchoBaixo.sort((x, y) => x.a.gancho - y.a.gancho),
    () => (x) => (x.a.gancho != null && x.a.gancho >= 30 ? -x.a.gancho : null))
  const cardTopo = ({ nome, camp, conj, adId, link, adsetId, campaignId, a }) => {
    const R = T.regras.topoGancho
    return {
      chave: `meta:topo_gancho:${adId || `${camp}::${conj}::${nome}`}`, canal, prioridade: 'media', entidade: nome,
      titulo: `${pref}${R.titulo({ nome, gancho: fmtPct(a.gancho, 0) })}`,
      acao: R.acao(),
      caminho: contaCam({ campanha: camp, conjunto: conj, anuncio: nome, adId, link, adsetId, campaignId }),
      regra: R.regra,
      contexto: R.contexto({ imps: fmtInt(a.imps), dias: a.dias, gancho: fmtPct(a.gancho, 0) }),
      evidencias: [
        { label: R.ev.gancho, valor: fmtPct(a.gancho, 1) },
        { label: R.ev.ret25, valor: a.ret25 != null ? fmtPct(a.ret25, 1) : '—' },
        { label: R.ev.thruplay, valor: a.thruplay != null ? fmtPct(a.thruplay, 1) : '—' },
        { label: R.ev.tempoMedio, valor: a.tempoMedio != null ? fmtDec(a.tempoMedio, 1) + ' s' : '—' },
        { label: T.ev.gasto, valor: fmtMoney(a.spend) },
      ],
      passos: R.passos(),
      topo: true, // o agente procura no Instagram do cliente um Reel para o lugar (topoSubstituto.js)
      tipo: 'Subir Criativo', horas: 1,
    }
  }
  for (const it of topo.pausar.slice(0, 5)) out.push(sugestao(cardTopo(it)))
  for (const it of topo.trocar.slice(0, 5)) out.push(cardTroca(cardTopo(it), it.ativosConj, 'media'))
  for (const it of topo.desligarConj.slice(0, 5)) {
    const destRes = T.regras.conjDesligar.resGancho({ gancho: fmtPct(it.dest.a.gancho, 0) })
    out.push(cardDesligarConj(cardTopo(it), it, 'media', destRes))
  }

  // Estrutura do playbook por faixa de verba
  if (tot.spend > 0) {
    const verbaMensal = tot.spend / Math.max(1, tot.dias) * 30
    if (!temFundo) {
      const R = T.regras.semFundo
      out.push(sugestao({
        chave: `meta:sem_fundo:${conta || 'conta'}`, canal, prioridade: 'alta',
        titulo: `${pref}${R.titulo()}`,
      acao: R.acao(),
      caminho: contaCam(),
        regra: R.regra,
        contexto: R.contexto({ verba: fmtMoney(verbaMensal) }),
        evidencias: [
          { label: R.ev.campanhas, valor: [...porCamp.keys()].slice(0, 4).join(', ') || '—' },
          { label: T.ev.verbaMensal, valor: fmtMoney(verbaMensal) },
        ],
        passos: R.passos(),
        tipo: 'Criar Campanha', horas: 2,
      }))
    }
    if (temFundo && !temTopo && verbaMensal >= 2000) {
      const R = T.regras.semTopo
      out.push(sugestao({
        chave: `meta:sem_topo:${conta || 'conta'}`, canal, prioridade: 'media',
        titulo: `${pref}${R.titulo({ verba: fmtMoney(verbaMensal) })}`,
      acao: R.acao(),
      caminho: contaCam(),
        regra: R.regra,
        contexto: R.contexto({ verba: fmtMoney(verbaMensal) }),
        evidencias: [
          { label: T.ev.verbaMensal, valor: fmtMoney(verbaMensal) },
          { label: R.ev.campanhas, valor: [...porCamp.keys()].slice(0, 4).join(', ') },
        ],
        passos: R.passos(),
        tipo: 'Criar Campanha', horas: 2,
      }))
    }
  }

  return out
}

// ─── Google Ads ──────────────────────────────────────────────────────────────
function regrasGoogle(rowsGoogle, metaCpl, conta, verba = undefined, ecommerce = false) {
  const out = []
  if (!rowsGoogle.length) return out
  const w = janelas(rowsGoogle, 'Data', 7)
  const atual = w.atual
  const tot = aggGoogle(atual)
  const canal = 'google'
  const pref = conta ? `[${conta}] ` : ''
  // Régua de custo do Google: meta da calculadora ou CPL médio real da conta em 14 dias
  const tot14 = aggGoogle([...atual, ...w.anterior])
  const rg = reguaDoGoogle(metaCpl, tot14.conv >= MIN_CONV_MEDIA ? tot14.cpl : null)
  const gastoMin = rg ? Math.max(GASTO_MINIMO_SEM_RESULTADO, rg.valor * GOOGLE_FATOR_CORTE) : GASTO_MINIMO_SEM_RESULTADO
  const corte = rg ? rg.valor * rg.fator : null

  const customerId = idDe(atual, 'customer_id')
  const contaCam = (extra = {}) => caminhoDe(canal, { customerId, ...extra })
  const porCamp = groupRows(atual, (r) => r['Campanha'])
  const escalaveis = []
  for (const [camp, rs] of porCamp) {
    const a = aggGoogle(rs)
    if (a.spend <= 0) continue
    if (a.conv === 0 && a.spend >= gastoMin && a.dias >= 3) {
      const R = T.regras.gCampSemConv
      out.push(sugestao({
        chave: `google:camp_sem_conv:${camp}`, canal, prioridade: 'alta', entidade: camp,
        titulo: `${pref}${R.titulo({ camp, gasto: fmtMoney(a.spend) })}`,
        acao: R.acao(),
        caminho: contaCam({ campanha: camp, campaignId: idDe(rs, 'campaign_id') }),
        regra: R.regra,
        contexto: R.contexto({ gasto: fmtMoney(a.spend), dias: a.dias }),
        evidencias: [
          { label: T.ev.gasto, valor: fmtMoney(a.spend) },
          { label: T.ev.cliques, valor: fmtInt(a.clicks) },
          { label: T.ev.ctr, valor: fmtPct(a.ctr) },
        ],
        passos: R.passos(),
        horas: 1,
      }))
    } else if (corte && a.conv > 0 && a.cpl >= corte && a.spend >= corte) {
      const porMedia = rg.fonte === 'media'
      const R = porMedia ? T.regras.gCampCplAltoMedia : T.regras.gCampCplAlto
      const nota = porMedia ? T.regua.nota({ lbl: 'CPL', media: fmtMoney(rg.media), meta: rg.meta ? fmtMoney(rg.meta) : null }) : ''
      out.push(sugestao({
        chave: `google:camp_cpl_alto:${camp}`, canal, prioridade: 'alta', entidade: camp,
        titulo: `${pref}${R.titulo({ camp, cpl: fmtMoney(a.cpl), meta: fmtMoney(rg.valor), media: fmtMoney(rg.valor) })}`,
        acao: R.acao(),
        caminho: contaCam({ campanha: camp, campaignId: idDe(rs, 'campaign_id') }),
        regra: R.regra,
        contexto: R.contexto({ x: fmtDec(a.cpl / rg.valor, 1), conv: fmtInt(a.conv), nota }),
        evidencias: [
          { label: T.ev.cpl, valor: fmtMoney(a.cpl) },
          ...(metaCpl ? [{ label: T.ev.metaCpl, valor: fmtMoney(metaCpl) }] : []),
          ...(rg.media != null ? [{ label: T.regua.mediaLabel('CPL'), valor: fmtMoney(rg.media) }] : []),
          { label: T.ev.gasto, valor: fmtMoney(a.spend) },
          { label: T.ev.taxaConversao, valor: fmtPct(a.convRate, 1) },
        ],
        passos: R.passos(),
        horas: 1,
      }))
    }
    if (a.conv > 0 && a.perdaOrcamento != null && a.perdaOrcamento >= 30 && (!rg || a.cpl <= rg.valor)) escalaveis.push({ camp, rs, a })
    if (a.imps >= 500 && a.ctr != null && a.ctr < 2) {
      const R = T.regras.gCtrBaixo
      out.push(sugestao({
        chave: `google:ctr_baixo:${camp}`, canal, prioridade: 'media', entidade: camp,
        titulo: `${pref}${R.titulo({ camp, ctr: fmtPct(a.ctr) })}`,
        acao: R.acao(),
        caminho: contaCam({ campanha: camp, campaignId: idDe(rs, 'campaign_id') }),
        regra: R.regra,
        contexto: R.contexto({ imps: fmtInt(a.imps), ctr: fmtPct(a.ctr) }),
        evidencias: [
          { label: T.ev.ctr, valor: fmtPct(a.ctr) },
          { label: T.ev.impressoes, valor: fmtInt(a.imps) },
          { label: T.ev.cliques, valor: fmtInt(a.clicks) },
        ],
        passos: R.passos(),
        horas: 1,
      }))
    }
  }

  // Campanha dentro da meta que perde impressão por orçamento: só recebe com folga no orçamento do cliente ou
  // tirando de outra campanha da conta (repartirVerba). O coletor grava a verba de hoje na linha mais nova.
  const porOrcamento = new Map()
  const unidades = [...porCamp].map(([camp, rs]) => {
    const u = rs.reduce((b, r) => (!b || r._d > b._d ? r : b), null)
    const orcId = u['ID do orçamento'] || ''
    if (orcId) porOrcamento.set(orcId, (porOrcamento.get(orcId) || 0) + 1)
    return {
      nivel: 'campanha', camp, nome: camp, id: idDe(rs, 'campaign_id'), orcId, a: aggGoogle(rs), roas: null, grupo: RE_REMARKETING.test(camp) ? 'rmkt' : classifyFunnel(camp),
      dia: num(u['Orçamento diário']) || null, ativa: !!u['Veiculação da campanha'] && !isPaused(u['Veiculação da campanha']),
    }
  })
  // Fora da troca: orçamento compartilhado, campanha de marca (sempre barata) e de vaga, e a que a regra de CPL alto já corta.
  const cortadas = new Set(out.filter((s) => s.chave.startsWith('google:camp_cpl_alto:')).map((s) => s.entidade))
  for (const u of unidades) u.trocavel = !!u.id && u.ativa && !(porOrcamento.get(u.orcId) > 1) && !RE_MARCA_GOOGLE.test(u.camp) && !campanhaDeVaga(u.camp) && !cortadas.has(u.camp)
  const candidatos = escalaveis.sort((x, y) => x.a.cpl - y.a.cpl).map((e) => {
    const u = unidades.find((x) => x.camp === e.camp)
    return { ...u, id: u.id || e.camp, base: e.a.spend / 7, e }
  })
  const podeTrocar = !CONTAS_VERBA_FIXA.test(atual[0]?.['Nome da conta'] || '') && w.fim >= addDays(hojeSP(), -3)
  for (const { c, de, valor, aumento, pace } of repartirVerba({ candidatos, unidades, verba, presos: [], podeTrocar })) {
    const { camp, rs, a } = c.e
    const R = T.regras.gPerdaOrcamento
    const caminho = contaCam({ campanha: camp, campaignId: idDe(rs, 'campaign_id') })
    const evidencias = [
      { label: R.ev.perda, valor: fmtPct(a.perdaOrcamento, 0) },
      { label: T.ev.cpl, valor: fmtMoney(a.cpl) },
      { label: T.ev.conversoes, valor: fmtInt(a.conv) },
    ]
    if (de) {
      out.push(sugestaoTroca({ canal, pref, c, de, valor, aumento, pace, lbl: 'CPL', caminho, evidencias }))
      continue
    }
    out.push(sugestao({
      chave: `google:perda_orcamento:${camp}`, canal, prioridade: 'media', entidade: camp,
      titulo: `${pref}${R.titulo({ camp, perda: fmtPct(a.perdaOrcamento, 0) })}`,
      acao: R.acao({ de: c.dia ? fmtMoney(c.dia) : null, para: c.dia ? fmtMoney(c.dia * (1 + PCT_AUMENTO)) : null }),
      caminho, regra: R.regra,
      contexto: `${R.contexto({ perda: fmtPct(a.perdaOrcamento, 0), cpl: fmtMoney(a.cpl) })} ${contextoFolga(pace)}`,
      evidencias: [...evidencias, ...evidFolga(pace, aumento)],
      passos: R.passos(),
      pace: semMapa(pace), condicao: 'pace', horas: 0.5,
    }))
  }

  if (!ecommerce && tot.clicks >= 100 && tot.convRate != null && tot.convRate < 5) {
    const R = T.regras.gConvRate
    out.push(sugestao({
      chave: `google:conv_rate:${conta || 'conta'}`, canal, prioridade: 'media',
      titulo: `${pref}${R.titulo({ taxa: fmtPct(tot.convRate, 1) })}`,
      acao: R.acao(),
      caminho: contaCam(),
      regra: R.regra,
      contexto: R.contexto({ cliques: fmtInt(tot.clicks), conv: fmtInt(tot.conv) }),
      evidencias: [
        { label: T.ev.taxaConversao, valor: fmtPct(tot.convRate, 1) },
        { label: T.ev.cliques, valor: fmtInt(tot.clicks) },
        { label: T.ev.conversoes, valor: fmtInt(tot.conv) },
      ],
      passos: R.passos(),
      tipo: 'Copy de Landing Page', horas: 2,
    }))
  }

  return out
}

/**
 * Gera as sugestões de otimização do projeto.
 * @param {object} p
 * @param {Array}  p.meta        linhas do canal Meta (já filtradas pras contas do projeto)
 * @param {Array}  p.google      linhas do canal Google
 * @param {number|null} p.metaCpl  meta de CPL da conta (R$), legado: usado quando não vem `metas`
 * @param {object} [p.metas]     { cpl, cac, mql, formularioMql } (ver metasDaConta)
 * @param {string} [p.conta]     nome da conta (prefixo do título quando há várias)
 * @param {Map|object} [p.orcamentos]  orçamento de agora por ID de campanha/conjunto
 *                               (orcamentosDoStatus); sem ele, ABO/CBO sai do nome
 * @param {object} [p.verba]     { meta, google }, campanha → bolsaDaCampanha; sem ele, nada de aumentar verba
 */
export function gerarSugestoes({ meta = [], google = [], metaCpl = null, metas = null, conta = null, orcamentos = null, verba = null }) {
  usarIdioma()
  const m = metas || { cpl: metaCpl }
  const todas = [...regrasMeta(meta, m, conta, orcamentos, verba?.meta), ...regrasGoogle(google, metaDe(m, 'lead'), conta, verba?.google, m.ecommerce)]
  return todas.sort((a, b) => PRIORIDADE_ORDEM[a.prioridade] - PRIORIDADE_ORDEM[b.prioridade])
}

// Contas compartilhadas com o nosso usuário, mas que a Revenue Lab não opera: ficam fora de
// toda análise de otimização (Central, hub do cliente e painel do dashboard).
// Compara pelo nome normalizado, igual no Meta e no Google.
const CONTAS_FORA_DA_ANALISE = ['sempre chevrolet']
export function contaForaDaAnalise(nome) {
  const n = String(nome || '').trim().toLowerCase().replace(/\s+/g, ' ')
  return CONTAS_FORA_DA_ANALISE.includes(n)
}

/**
 * Gera por conta vinculada (quando o projeto tem mais de uma conta) e junta.
 * @param {object} p
 * @param {Array} p.meta
 * @param {Array} p.google
 * @param {object} p.accounts   mapa nome da conta → { cplTarget: {value}, cacTarget, mqlTarget, metricaFormulario }
 * @param {Array} [p.metaStatus] linhas do snapshot `meta_status` (orçamento ABO/CBO de agora)
 * @param {object|null} [p.pace] pace do projeto (pacesDaRpc); null = sem orçamento cadastrado, undefined = não carregou
 */
export function gerarSugestoesProjeto({ meta = [], google = [], accounts = {}, metaStatus = null, pace = undefined }) {
  const orcamentos = metaStatus ? orcamentosDoStatus(metaStatus) : null
  const contas = new Set([...meta.map((r) => r['Nome da conta']), ...google.map((r) => r['Nome da conta'])].filter(Boolean))
  const varias = contas.size > 1
  const out = []
  for (const conta of contas) {
    // Conta oculta no dashboard (cliente que saiu ou que não operamos mais, pedido do Matheus em
    // 24/11/2026) também fica fora. `varias` já foi contado com ela: as chaves das outras não mudam.
    if (contaForaDaAnalise(conta) || accounts[conta]?.hidden) continue
    out.push(...gerarSugestoesConta({
      meta: meta.filter((r) => r['Nome da conta'] === conta),
      google: google.filter((r) => r['Nome da conta'] === conta),
      metas: metasDaConta(accounts[conta]),
      conta, varias, orcamentos, pace,
    }))
  }
  return out.sort((a, b) => PRIORIDADE_ORDEM[a.prioridade] - PRIORIDADE_ORDEM[b.prioridade])
}

/**
 * Sugestões de UMA conta, com `conta` e `chave` no mesmo formato do projeto.
 * A chave leva o prefixo `conta|` quando o projeto tem mais de uma conta
 * (`varias`), e é por ela que a decisão em `projeto_sugestoes` casa com a
 * sugestão: quem monta a lista de uma conta só (o dashboard) precisa informar
 * `varias` como a Central de Otimizações calcularia, senão a mesma sugestão
 * apareceria pendente num lugar e decidida no outro.
 */
export function gerarSugestoesConta({ meta = [], google = [], metaCpl = null, metas = null, conta, varias = false, orcamentos = null, pace = undefined }) {
  if (contaForaDaAnalise(conta)) return []
  const doCanal = (canal) => (camp) => bolsaDaCampanha(pace, canal, String(conta || '').trim(), camp)
  return gerarSugestoes({
    meta, google,
    metas: metas || { cpl: metaCpl },
    conta: varias ? conta : null, orcamentos,
    verba: pace === undefined ? null : { meta: doCanal('meta'), google: doCanal('google') },
  }).map((s) => ({ ...s, conta, chave: varias ? `${conta}|${s.chave}` : s.chave }))
}

// Decide se uma sugestão calculada agora ainda está pendente dado o registro
// de decisão: sem registro, ou adiada (`descartada`) com a validade vencida.
// Remanejar verba é recorrente (a janela anda e o conjunto pode seguir caro): a decisão
// vale DIAS_REABRE_REMANEJAR dias. Não reabre o que uma PESSOA recusou (created_by; o
// agente grava null, e a reprovação na aba Aprovar grava aprovada_em) nem o que ainda está na fila.
// Entre campanhas a execução pode vir dias depois da sugestão: o prazo conta do último passo.
const RE_REMANEJAR = /(^|\|)(meta:(conj|camp)_remanejar|(meta|google):trocar_verba):/
export function pendente(st, hoje) {
  if (!st) return true
  if (RE_REMANEJAR.test(st.chave || '') && st.decidida_em && (st.status === 'aceita' || st.status === 'recusada')) {
    if (st.status === 'recusada' && (st.created_by || st.aprovada_em > st.decidida_em)) return false
    if (st.execucao_status === 'pendente') return false
    const ultimo = [st.decidida_em, st.aprovada_em, st.executada_em].filter(Boolean).map(String).sort().pop()
    return addDays(ultimo.slice(0, 10), DIAS_REABRE_REMANEJAR) <= hoje
  }
  if (st.status === 'aceita' || st.status === 'recusada') return false
  return !!(st.valida_ate && st.valida_ate < hoje)
}

// ── Título do cartão em 3 linhas: Conta / O que fazer / Local ──────────────────
// A conta vem do campo `conta` ou, quando o projeto tem uma só, do prefixo "[Conta] " do título.
export function tituloConta(s) {
  return s.conta || s.titulo?.match(/^\[(.+?)\]\s/)?.[1] || '-'
}
export function tituloSemConta(s) {
  return (s.titulo || '').replace(/^\[.+?\]\s/, '')
}
// Nível mais específico que a regra conhece: anúncio > conjunto > campanha (rótulo + nome).
export function tituloLocal(s) {
  const c = s.caminho
  if (!c) return ''
  const L = TEXTOS[idiomaPlaybook()].local
  if (c.anuncio) return L.anuncio(c.anuncio)
  if (c.conjunto) return L.conjunto(c.conjunto)
  if (c.campanha) return L.campanha(c.campanha)
  return ''
}
