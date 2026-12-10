// ─────────────────────────────────────────────────────────────────────────────
// Dashboard de Tráfego — funções puras de dados.
//
// Portado do index.html standalone (projeto dashboard-trafego). Toda a lógica
// que antes lia variáveis globais mutáveis (clientMapping, cplTargets,
// acCompanyList, squads) foi reescrita para receber esses dados como
// PARÂMETROS, mantendo as funções puras e desacopladas do estado React.
// ─────────────────────────────────────────────────────────────────────────────

// ─── Fontes (planilhas Google publicadas como CSV) ───────────────────────────
export const SHEETS = {
  meta:   'https://docs.google.com/spreadsheets/d/1XRK8rrCj8-szehrY_i_dcR7UkB7KTb1jc5gy3rKVfxg/gviz/tq?tqx=out:csv&gid=258011907',
  google: 'https://docs.google.com/spreadsheets/d/1IT_NXwknJM5wB4b0MyRBLCrz1XRCDXpa6A3sfIG2lp8/gviz/tq?tqx=out:csv&gid=1448343005',
}

// ─── Config de colunas por canal ─────────────────────────────────────────────
export const CFG = {
  meta:   { accountKey: 'Nome da conta', dateKey: 'Dia',  spendKey: 'Valor investido', convKeys: ['Número de conversas iniciadas no Whatsapp', 'Leads', 'Número de vendas'] },
  google: { accountKey: 'Nome da conta', dateKey: 'Data', spendKey: 'Gasto',           convKeys: ['Conversões'] },
}

// Range de combining diacritical marks — usado para remover acentos.
const COMBINING = /[̀-ͯ]/g

// ─── Idioma (pt/en) ──────────────────────────────────────────────────────────
// Este arquivo é usado pelo app e pelo viewer estático (public/dash-teste/vendor/), então
// não importa nada: lê o idioma na hora, do mesmo `rl_lang` do localStorage que o app grava
// (sem ele, o `lang` do <html>, que o viewer põe no link público). Só textos e formatação de
// exibição mudam; valores comparados (status 'CRÍTICO', culprit, colunas do CSV) não.
export function idiomaDash() {
  try {
    const salvo = globalThis.localStorage?.getItem('rl_lang')
    if (salvo === 'en' || salvo === 'pt') return salvo
    return /^en/i.test(globalThis.document?.documentElement?.lang || '') ? 'en' : 'pt'
  } catch { return 'pt' }
}
const localeDash = () => (idiomaDash() === 'en' ? 'en-US' : 'pt-BR')
// Número com casas fixas no separador decimal do idioma (vírgula em pt, ponto em en).
const decDash = (n, casas) => (idiomaDash() === 'en' ? n.toFixed(casas) : n.toFixed(casas).replace('.', ','))

const TEXTOS_DASH = {
  pt: {
    status: { 'CRÍTICO': 'CRÍTICO', QUEDA: 'QUEDA', 'ESTÁVEL': 'ESTÁVEL', MELHORA: 'MELHORA' },
    ativo: 'ATIVO',
    pausado: 'PAUSADO',
    passoCtr: (c, ctr, alvo) => `Precisamos testar mais criativos na campanha "${c}" — CTR está em ${ctr}% (alvo ≥ ${alvo}%).`,
    passoConv: (c, taxa, alvo) => `Precisamos testar a landing page da campanha "${c}" — taxa de conversão está em ${taxa}% (alvo ≥ ${alvo}%).`,
    passoOk: 'Performance dentro do esperado — manter cadência e seguir monitorando.',
    semVariacao: 'sem variação (ambos zero)',
    deZero: '+100% (de 0)',
    semConversoes: 'sem conversões',
    semConversoesAmbos: 'sem conversões em ambos',
    deSemConv: (v) => `de sem conversões para ${v}`,
    paraSemConv: (v) => `de ${v} para sem conversões`,
    mensagem: ({ canal, atual, anterior, gasto, conv, cpl, convComp, gastoComp, cplComp, proximos }) => `Bom dia! Segue os dados dos últimos 7 dias de ${canal} (${atual}):

• Valor investido: ${gasto}
• Conversões: ${conv}
• Custo por conversão: ${cpl}

Comparação com os 7 dias anteriores (${anterior}):
   • Conversões: ${convComp}
   • Investimento: ${gastoComp}
   • Custo por conversão: ${cplComp}

Próximos passos:
${proximos}`,
  },
  en: {
    status: { 'CRÍTICO': 'CRITICAL', QUEDA: 'DECLINING', 'ESTÁVEL': 'STABLE', MELHORA: 'IMPROVING' },
    ativo: 'ACTIVE',
    pausado: 'PAUSED',
    passoCtr: (c, ctr, alvo) => `We need to test more creatives in the "${c}" campaign — CTR is at ${ctr}% (target ≥ ${alvo}%).`,
    passoConv: (c, taxa, alvo) => `We need to test the landing page for the "${c}" campaign — conversion rate is at ${taxa}% (target ≥ ${alvo}%).`,
    passoOk: 'Performance is on track — keep the current cadence and keep monitoring.',
    semVariacao: 'no change (both zero)',
    deZero: '+100% (from 0)',
    semConversoes: 'no conversions',
    semConversoesAmbos: 'no conversions in either period',
    deSemConv: (v) => `from no conversions to ${v}`,
    paraSemConv: (v) => `from ${v} to no conversions`,
    mensagem: ({ canal, atual, anterior, gasto, conv, cpl, convComp, gastoComp, cplComp, proximos }) => `Good morning! Here are your ${canal} results for the last 7 days (${atual}):

• Amount spent: ${gasto}
• Conversions: ${conv}
• Cost per conversion: ${cpl}

Compared with the previous 7 days (${anterior}):
   • Conversions: ${convComp}
   • Spend: ${gastoComp}
   • Cost per conversion: ${cplComp}

Next steps:
${proximos}`,
  },
}
const txDash = () => TEXTOS_DASH[idiomaDash()]

// ─── Normalização de strings (fuzzy match) ───────────────────────────────────
export function normStr(s) {
  return (s || '').toLowerCase().trim()
    .normalize('NFD').replace(COMBINING, '')
    .replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ')
}

// ─── CSV ──────────────────────────────────────────────────────────────────────
function splitLine(line) {
  const res = []; let cur = ''; let q = false
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') { q = !q }
    else if (line[i] === ',' && !q) { res.push(cur); cur = '' }
    else cur += line[i]
  }
  res.push(cur); return res
}

export function parseCSV(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim())
  if (!lines.length) return []
  const headers = splitLine(lines[0]).map(h => h.trim().replace(/^"|"$/g, ''))
  return lines.slice(1).map(line => {
    const vals = splitLine(line); const row = {}
    headers.forEach((h, i) => { row[h] = (vals[i] || '').trim().replace(/^"|"$/g, '') })
    return row
  }).filter(r => Object.values(r).some(v => v))
}

// ─── Parsers / formatadores ───────────────────────────────────────────────────
export function num(s) {
  if (!s || s === '-' || s === '') return 0
  s = s.replace(/R\$\s*/g, '').replace(/%/g, '').trim()
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.')
  else if (s.includes(',')) s = s.replace(',', '.')
  return parseFloat(s) || 0
}

// ─── Impressões do Google ────────────────────────────────────────────────────
// "Impressões na parte superior" NÃO é contagem de impressão: é a TAXA de
// impressões no topo, e vem com "%" (ex.: "100,00%"). Usá-la como impressão
// fazia o CTR do canal sair errado (8 cliques sobre "100,00%" viravam 8,00% em
// vez dos 1,20% reais) e, em conta com várias linhas no dia, somava percentuais.
// Ordem: (1) a contagem real; (2) linhas do layout antigo (maio–ago/2026), que
// não têm a coluna "Impressões", reconstroem por cliques ÷ CTR; (3) só aceita
// "parte superior" se vier SEM "%", para não voltar a confundir taxa com volume.
export function googleImpr(r) {
  const direct = num(r['Impressões'])
  if (direct) return direct
  const ctr = num(r['CTR']), clicks = num(r['CLiques']) || num(r['Cliques'])
  if (ctr > 0 && clicks > 0) return Math.round(clicks / (ctr / 100))
  const top = r['Impressões na parte superior']
  return top && !String(top).includes('%') ? num(top) : 0
}

export function fmtDate(s) {
  if (!s) return null
  s = s.trim().replace(/^"|"$/g, '')
  if (!s || s === '-') return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const sl = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (sl) { const [, d, m, y] = sl; return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` }
  const gv = s.match(/^Date\((\d+),(\d+),(\d+)\)$/)
  if (gv) { const [, y, m, d] = gv; return `${y}-${(+m + 1).toString().padStart(2, '0')}-${(+d).toString().padStart(2, '0')}` }
  if (/^\d{4}\/\d{2}\/\d{2}$/.test(s)) return s.replace(/\//g, '-')
  return null
}

export function addDays(iso, n) {
  if (!iso) return null
  const d = new Date(iso + 'T12:00:00Z')
  if (isNaN(d.getTime())) return null
  d.setDate(d.getDate() + n); return d.toISOString().split('T')[0]
}

export function diffDays(a, b) {
  return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000)
}

// Dia e mês para exibir: dd/mm em pt, mm/dd em en.
export function fmtBR(iso) { if (!iso) return ''; const [, m, d] = iso.split('-'); return idiomaDash() === 'en' ? `${m}/${d}` : `${d}/${m}` }
// Padrão BR completo: ponto de milhar e vírgula decimal ("R$ 73.504,80"). Sem o
// separador de milhar, valor de conta grande virava um bloco de dígitos difícil
// de ler ("R$ 73504,80") e enganava a comparação rápida entre linhas.
export function fmtMoney(n) {
  return n == null ? '—'
    : 'R$ ' + n.toLocaleString(localeDash(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
export function fmtPct(n) { if (n == null) return '—'; return (n >= 0 ? '+' : '') + n.toFixed(1) + '%' }
export function fmtNum(n) { return n != null ? Math.round(n).toLocaleString(localeDash()) : '0' }
export function inRange(d, s, e) { return d && s && e && d >= s && d <= e }
export function localDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ─── Períodos (período atual vs. anterior + janelas de tendência) ─────────────
export function maxDate(rows, dateKey) {
  const dates = [...new Set(rows.map(r => fmtDate(r[dateKey])).filter(d => d && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort()
  return dates.length ? dates[dates.length - 1] : null
}

export function buildPeriod(p1s, p1e) {
  if (!p1s || !p1e) return null
  const span = diffDays(p1s, p1e)
  const p2e = addDays(p1s, -1)
  const p2s = addDays(p2e, -span)
  const t1 = [addDays(p1e, -2), addDays(p1e, -1), p1e]
  const t0 = [addDays(p1e, -5), addDays(p1e, -4), addDays(p1e, -3)]
  return {
    p1s, p1e, p2s, p2e, t1, t0, span,
    label1: `${fmtBR(p1s)} – ${fmtBR(p1e)}`,
    label2: `${fmtBR(p2s)} – ${fmtBR(p2e)}`,
  }
}

// Âncora dos presets relativos (Hoje, Ontem, Últimos N dias, Esta semana, Este
// mês...): o dia de HOJE no calendário, como no gerenciador do Meta. Antes era o
// último dia COM DADOS das linhas recebidas, e uma conta parada (ex.: RGM sem
// gasto desde 10/11) fazia "Últimos 7 dias" virar 04 a 10/11 em pleno dia 16.
// Só devolve null quando não há nenhuma linha (o seletor mostra "sem dados").
export function anchorDay(rows, dateKey) {
  return maxDate(rows, dateKey) ? localDateStr(new Date()) : null
}

export function periodFromDays(rows, dateKey, days) {
  const today = anchorDay(rows, dateKey); if (!today) return null
  // Termina no último dia FECHADO: "hoje" fica de fora da janela (os dados do
  // dia corrente ainda estão incompletos). Ex.: preset "7 dias" = ontem e os 6
  // dias anteriores, mesmo que a conta não tenha dado nesses dias.
  const end = addDays(today, -1)
  return buildPeriod(addDays(end, -(days - 1)), end)
}

// Primeiro e último dia COM DADOS, numa passada só (o preset "Máximo" e a ajuda
// do viewer precisam dos dois; maxDate sozinho não serve).
export function dateRange(rows, dateKey) {
  let min = null, max = null
  for (const r of rows) {
    const d = fmtDate(r[dateKey]); if (!d) continue
    if (!min || d < min) min = d
    if (!max || d > max) max = d
  }
  return min ? { min, max } : null
}

// Domingo a sábado da semana de `iso`, com deslocamento de `offset` semanas
// (offset=-1 → semana anterior). A semana começa no domingo, como no calendário
// do seletor e no gerenciador de anúncios.
export function weekBounds(iso, offset = 0) {
  const dow = new Date(iso + 'T12:00:00Z').getUTCDay()
  const start = addDays(iso, -dow + offset * 7)
  return { start, end: addDays(start, 6) }
}

// Primeiro/último dia do mês de `iso`, com deslocamento de `offset` meses
// (offset=-1 → mês anterior). Usado pelos presets "Este mês"/"Mês passado".
export function monthBounds(iso, offset) {
  const d = new Date(iso + 'T12:00:00Z')
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + offset
  const f = dt => dt.toISOString().split('T')[0]
  return { start: f(new Date(Date.UTC(y, m, 1))), end: f(new Date(Date.UTC(y, m + 1, 0))) }
}

// Período do filtro principal (presets today/yesterday/N dias/mês/custom).
// Compartilhado entre a página do dashboard e o board scoped da seção Resultados.
export function computeMainPeriod(channelRows, channel, days, from, to) {
  const dateKey = CFG[channel].dateKey
  if (days === 'today') { const m = anchorDay(channelRows, dateKey); return m ? buildPeriod(m, m) : null }
  if (days === 'yesterday') { const m = anchorDay(channelRows, dateKey); if (!m) return null; const y = addDays(m, -1); return buildPeriod(y, y) }
  if (days === 'today_yesterday') { const m = anchorDay(channelRows, dateKey); return m ? buildPeriod(addDays(m, -1), m) : null }
  if (days === 'this_week' || days === 'last_week') {
    // Semana em curso: do domingo até hoje (incluído,
    // parcial). Semana passada: domingo a sábado fechados.
    const max = anchorDay(channelRows, dateKey); if (!max) return null
    const { start, end } = weekBounds(max, days === 'this_week' ? 0 : -1)
    return buildPeriod(start, days === 'this_week' ? max : end)
  }
  if (days === 'max') {
    // Todo o histórico carregado. O comparativo sai vazio (não há período
    // anterior), então as variações aparecem como "novo".
    const r = dateRange(channelRows, dateKey)
    return r ? buildPeriod(r.min, r.max) : null
  }
  if (days === 'this_month' || days === 'last_month') {
    // "Este mês" é o acumulado do mês em curso: vai do dia 1 até hoje (sem olhar se a conta tem
    // dado nele), parcial como todo acumulado do dia corrente. Antes
    // parava em ontem, e o mês nunca mostrava o que já tinha acontecido hoje.
    // "Mês passado" ancora no mesmo dia: no dia 1, ancorar em ontem jogava a
    // conta para dois meses atrás.
    const max = anchorDay(channelRows, dateKey); if (!max) return null
    const { start, end } = monthBounds(max, days === 'this_month' ? 0 : -1)
    return buildPeriod(start, days === 'this_month' ? max : end)
  }
  if (days === 0) return (from && to) ? buildPeriod(from, to) : null
  return periodFromDays(channelRows, dateKey, days)
}

// ─── Status / classificação ───────────────────────────────────────────────────
export function getStatus(varConv, varCpl, conv1) {
  if (conv1 === 0) return 'CRÍTICO'
  // Classificação só pelo número de conversões (CPL ignorado de propósito).
  if (varConv <= -20) return 'QUEDA'
  if (varConv >= 20) return 'MELHORA'
  return 'ESTÁVEL'
}
// Rótulo exibido do status da conta (o valor de getStatus continua em português).
export function rotuloStatusConta(s) { return txDash().status[s] || s }
export function pillCls(s) { return s === 'MELHORA' ? 'pill-green' : s === 'ESTÁVEL' ? 'pill-yellow' : 'pill-red' }
export function pillIco(s) { return s === 'MELHORA' ? '🟢' : s === 'ESTÁVEL' ? '🟡' : '🔴' }
export function varCls(n, inv) { if (n == null) return 'fl'; const g = inv ? n < -5 : n > 5, b = inv ? n > 5 : n < -5; return g ? 'up' : b ? 'dn' : 'fl' }

// Classifica campanha Meta por etapa de funil pela convenção de nomenclatura.
export function classifyFunnel(campaignName) {
  const norm = (campaignName || '').toUpperCase().normalize('NFD').replace(COMBINING, '')
  if (/(^|[^A-Z])(MEIO|MOF)([^A-Z]|$)/.test(norm)) return 'meio'
  if (/(^|[^A-Z])(FUNDO|BOFU|BOF)([^A-Z]|$)/.test(norm)) return 'fundo'
  if (/(^|[^A-Z])(TOPO|TOFU|TOF|RECONHECIMENTO|BRANDING)([^A-Z]|$)/.test(norm)) return 'topo'
  return 'outro'
}

// ─── Estatísticas por cliente (núcleo do dashboard) ───────────────────────────
// Agrega linhas por conta, compara período atual (p1) vs. anterior (p2),
// calcula CPL, variações e tendência de 3 dias, e ordena por gravidade.
export function buildStats(rows, cfg, p) {
  if (!p) return []
  const { accountKey, dateKey, spendKey, convKeys } = cfg
  // Cliques e impressões entram para o CTR e a taxa de conversão de cada conta
  // na lista. O canal sai do próprio cfg, para não mexer na assinatura de
  // buildStats, que é chamada em seis lugares entre o viewer e o app React.
  const isMeta = cfg.spendKey === CFG.meta.spendKey
  const yesterdayDay = addDays(localDateStr(new Date()), -1)
  const clicksOf = r => isMeta ? num(r['Número de cliques no link']) : (num(r['CLiques']) || num(r['Cliques']))
  const imprOf = r => isMeta ? num(r['Impressões']) : googleImpr(r)
  const byClient = {}
  rows.forEach(r => {
    const name = r[accountKey]?.trim(); const date = fmtDate(r[dateKey])
    if (!name || !date) return
    if (!byClient[name]) byClient[name] = []
    // `convKeysDe(conta)` troca a conversão de uma conta (e-commerce conta só compras);
    // sem ele, ou com null, valem as `convKeys` do canal.
    const ks = (cfg.convKeysDe && cfg.convKeysDe(name)) || convKeys
    const conv = ks.reduce((a, k) => a + num(r[k]), 0)
    byClient[name].push({ date, spend: num(r[spendKey]), conv,
      convBase: ks === convKeys ? conv : convKeys.reduce((a, k) => a + num(r[k]), 0),
      valor: cfg.valorKey ? num(r[cfg.valorKey]) : 0, clicks: clicksOf(r), impr: imprOf(r) })
  })

  const ORDER = { 'CRÍTICO': 0, 'QUEDA': 1, 'ESTÁVEL': 2, 'MELHORA': 3 }
  return Object.entries(byClient).map(([name, clientRows]) => {
    const p1r = clientRows.filter(r => inRange(r.date, p.p1s, p.p1e))
    const p2r = clientRows.filter(r => inRange(r.date, p.p2s, p.p2e))
    // Soma do DIA inteiro. Havia um `.find()` aqui, que devolvia a primeira
    // linha daquela data: como existe uma linha por anúncio (ou por campanha,
    // no rollup) por dia, a tendência de 3 dias e o mini gráfico mostravam o
    // número de UM anúncio no lugar do total da conta. O buildScaleCandidates
    // logo abaixo sempre somou, então as duas visões se contradiziam.
    const byDay = {}
    clientRows.forEach(r => {
      const b = byDay[r.date] || (byDay[r.date] = { spend: 0, conv: 0 })
      b.spend += r.spend; b.conv += r.conv
    })
    const day = d => byDay[d] || { spend: 0, conv: 0 }
    // "Conversões ontem": dia de calendário anterior a hoje, de propósito FORA
    // do período selecionado (é um termômetro do último dia fechado, não muda
    // quando se troca de 7 para 30 dias). null = a conta não tem linha nesse
    // dia; quem exibe decide entre "0" e "—" olhando se o canal já trouxe o dia.
    const convYest = byDay[yesterdayDay] ? byDay[yesterdayDay].conv : null

    const conv1 = p1r.reduce((a, r) => a + r.conv, 0)
    const conv2 = p2r.reduce((a, r) => a + r.conv, 0)
    const spend1 = p1r.reduce((a, r) => a + r.spend, 0)
    const spend2 = p2r.reduce((a, r) => a + r.spend, 0)
    // Valor das compras (só quando o cfg traz `valorKey`; ver convKeysDe).
    const valor1 = p1r.reduce((a, r) => a + r.valor, 0)
    const valor2 = p2r.reduce((a, r) => a + r.valor, 0)
    // Conversões pelas convKeys do canal, para comparar quando a conta usa outras.
    const convBase1 = p1r.reduce((a, r) => a + r.convBase, 0)
    const cpl1 = conv1 > 0 ? spend1 / conv1 : null
    const cpl2 = conv2 > 0 ? spend2 / conv2 : null
    const varConv = conv2 > 0 ? ((conv1 - conv2) / conv2) * 100 : (conv1 > 0 ? 100 : 0)
    const varCpl = (cpl1 && cpl2) ? ((cpl1 - cpl2) / cpl2) * 100 : null
    const varSpend = spend2 > 0 ? ((spend1 - spend2) / spend2) * 100 : 0

    // CTR e taxa de conversão são RAZÕES: recalculadas sobre as somas do período
    // (cliques ÷ impressões, conversões ÷ cliques), nunca a média das linhas.
    // Em pontos percentuais já, para a tabela não precisar converter.
    const clicks1 = p1r.reduce((a, r) => a + r.clicks, 0)
    const clicks2 = p2r.reduce((a, r) => a + r.clicks, 0)
    const impr1 = p1r.reduce((a, r) => a + r.impr, 0)
    const impr2 = p2r.reduce((a, r) => a + r.impr, 0)
    const ctr1 = impr1 > 0 ? (clicks1 / impr1) * 100 : null
    const ctr2 = impr2 > 0 ? (clicks2 / impr2) * 100 : null
    const cr1 = clicks1 > 0 ? (conv1 / clicks1) * 100 : null
    const cr2 = clicks2 > 0 ? (conv2 / clicks2) * 100 : null
    const varCtr = (ctr1 != null && ctr2) ? ((ctr1 - ctr2) / ctr2) * 100 : null
    const varCr = (cr1 != null && cr2) ? ((cr1 - cr2) / cr2) * 100 : null

    const t1vals = p.t1.map(d => day(d).conv)
    const t0vals = p.t0.map(d => day(d).conv)
    const t1sum = t1vals.reduce((a, v) => a + v, 0)
    const t0sum = t0vals.reduce((a, v) => a + v, 0)
    const trendPct = t0sum > 0 ? ((t1sum - t0sum) / t0sum) * 100 : (t1sum > 0 ? 100 : 0)
    const declining3d = (t1vals[2] < t1vals[1] && t1vals[1] < t1vals[0]) || trendPct <= -25
    const trendDir = trendPct > 20 ? 'up' : trendPct < -20 ? 'dn' : 'fl'

    const chartDates = []
    for (let i = p.span; i >= 0; i--) chartDates.push(addDays(p.p1e, -i))
    const sampled = chartDates.length <= 30 ? chartDates
      : chartDates.filter((_, i) => i % Math.ceil(chartDates.length / 30) === 0 || i === chartDates.length - 1)
    const chartConv = sampled.map(d => day(d).conv)

    const status = getStatus(varConv, varCpl, conv1)
    return {
      name, conv1, conv2, spend1, spend2, valor1, valor2, convBase1, cpl1, cpl2, varConv, varCpl, varSpend,
      clicks1, clicks2, impr1, impr2, ctr1, ctr2, varCtr, cr1, cr2, varCr, convYest,
      t1vals, trendDir, declining3d, status, chartConv, chartDates: sampled,
    }
  }).sort((a, b) => ORDER[a.status] - ORDER[b.status])
}

// ─── Agrupamento genérico (drill-down de campanhas/conjuntos/anúncios) ────────
// keyFn extrai a chave de agrupamento; metrics é um mapa { nome: fn(row)→number }.
// Retorna array de grupos { key, ...somas, _rows } ordenado por conv desc.
export function groupBy(rows, keyFn, metrics) {
  const g = {}
  rows.forEach(r => {
    const k = keyFn(r); if (!k) return
    if (!g[k]) g[k] = { key: k, ...Object.fromEntries(Object.keys(metrics).map(m => [m, 0])), _rows: [] }
    g[k]._rows.push(r)
    Object.entries(metrics).forEach(([m, fn]) => { g[k][m] += fn(r) })
  })
  return Object.values(g).sort((a, b) => b.conv - a.conv)
}

// Classifica o status textual de uma campanha/anúncio em { cls, label }.
// Os valores vêm em inglês da API (effective_status). Traduzidos para o mesmo
// vocabulário do Gerenciador de Anúncios, incluindo quem herdou a pausa do pai.
const STATUS_PT = {
  ACTIVE: ['st-active', 'ATIVO'],
  ENABLED: ['st-active', 'ATIVO'],
  PAUSED: ['st-paused', 'PAUSADO'],
  ADSET_PAUSED: ['st-paused', 'PAUSADO (conjunto)'],
  CAMPAIGN_PAUSED: ['st-paused', 'PAUSADO (campanha)'],
  ARCHIVED: ['st-paused', 'ARQUIVADO'],
  DELETED: ['st-paused', 'EXCLUÍDO'],
  REMOVED: ['st-paused', 'REMOVIDO'],
  WITH_ISSUES: ['st-other', 'COM PROBLEMA'],
  DISAPPROVED: ['st-other', 'REPROVADO'],
  PENDING_REVIEW: ['st-other', 'EM ANÁLISE'],
  PREAPPROVED: ['st-other', 'PRÉ-APROVADO'],
  PENDING_BILLING_INFO: ['st-other', 'SEM FORMA DE PAGAMENTO'],
  IN_PROCESS: ['st-other', 'EM PROCESSAMENTO'],
  // Derivados do agendamento (o botão está ligado, mas nada roda) — é o que a
  // coluna Veiculação do Gerenciador mostra como "Concluída"/"Não veiculando".
  ENCERRADO: ['st-paused', 'ENCERRADO'],
  PROGRAMADO: ['st-other', 'PROGRAMADO'],
  'SEM ENTREGA': ['st-other', 'SEM ENTREGA'],
}
// Os mesmos rótulos em inglês (idioma "en").
const STATUS_EN = {
  ACTIVE: 'ACTIVE',
  ENABLED: 'ACTIVE',
  PAUSED: 'PAUSED',
  ADSET_PAUSED: 'PAUSED (ad set)',
  CAMPAIGN_PAUSED: 'PAUSED (campaign)',
  ARCHIVED: 'ARCHIVED',
  DELETED: 'DELETED',
  REMOVED: 'REMOVED',
  WITH_ISSUES: 'WITH ISSUES',
  DISAPPROVED: 'DISAPPROVED',
  PENDING_REVIEW: 'IN REVIEW',
  PREAPPROVED: 'PRE-APPROVED',
  PENDING_BILLING_INFO: 'NO PAYMENT METHOD',
  IN_PROCESS: 'PROCESSING',
  ENCERRADO: 'COMPLETED',
  PROGRAMADO: 'SCHEDULED',
  'SEM ENTREGA': 'NOT DELIVERING',
}
export function statusTagInfo(s) {
  if (!s) return null
  const hit = STATUS_PT[s.trim().toUpperCase()]
  if (hit) return { cls: hit[0], label: idiomaDash() === 'en' ? (STATUS_EN[s.trim().toUpperCase()] || hit[1]) : hit[1] }
  const lower = s.toLowerCase()
  if (lower.includes('ativ') || lower === 'active' || lower === 'enabled') return { cls: 'st-active', label: txDash().ativo }
  if (lower.includes('paus') || lower === 'paused') return { cls: 'st-paused', label: txDash().pausado }
  return { cls: 'st-other', label: s }
}

// ─── Mensagem semanal (texto pronto para enviar ao cliente) ───────────────────
// Recomendações por campanha: CTR baixo → testar criativos; conversão baixa →
// testar landing page. Prioriza fundo > meio > topo (Meta) e gasto desc.
export function buildClientFacingSteps(rows, channel) {
  const isMeta = channel === 'meta'
  const campKey = isMeta ? 'Nome da campanha' : 'Campanha'
  const groups = groupBy(rows, r => r[campKey], {
    spend: r => isMeta ? num(r['Valor investido']) : num(r['Gasto']),
    conv: r => isMeta
      ? num(r['Número de conversas iniciadas no Whatsapp']) + num(r['Leads']) + num(r['Número de vendas'])
      : num(r['Conversões']),
    clicks: r => isMeta ? num(r['Número de cliques no link']) : (num(r['CLiques']) || num(r['Cliques'])),
    impressions: r => isMeta ? num(r['Impressões']) : googleImpr(r),
  })

  const ctrThreshold = isMeta ? 1 : 5
  const convThreshold = isMeta ? 10 : 5
  const minSpend = 50
  const minClicks = 30
  const stagePri = { fundo: 0, meio: 1, topo: 2, outro: 3 }

  const lowCtr = []
  const lowConv = []
  groups.forEach(g => {
    if (g.spend < minSpend) return
    const stage = isMeta ? classifyFunnel(g.key) : 'outro'
    const ctr = g.impressions > 0 ? (g.clicks / g.impressions) * 100 : null
    const convRate = g.clicks > 0 ? (g.conv / g.clicks) * 100 : null
    if (ctr != null && ctr < ctrThreshold) lowCtr.push({ key: g.key, ctr, spend: g.spend, stage })
    if (convRate != null && g.clicks >= minClicks && convRate < convThreshold) lowConv.push({ key: g.key, convRate, clicks: g.clicks, stage })
  })
  const sortByStage = (a, b) => (stagePri[a.stage] - stagePri[b.stage]) || (b.spend - a.spend)
  lowCtr.sort(sortByStage)
  lowConv.sort(sortByStage)

  const steps = []
  const T = txDash()
  lowCtr.slice(0, 3).forEach(c => steps.push(T.passoCtr(c.key, decDash(c.ctr, 2), ctrThreshold)))
  lowConv.slice(0, 3).forEach(c => steps.push(T.passoConv(c.key, decDash(c.convRate, 1), convThreshold)))
  if (!steps.length) steps.push(T.passoOk)
  return steps
}

// Gera a mensagem semanal completa. channelRows = RAW[channel]. Retorna
// { msg, periodLabel } ou null se não houver dados suficientes.
export function buildWeeklyMessage(channelRows, channel, client) {
  if (!channelRows?.length) return null
  const cfg = CFG[channel]
  const clientRows = channelRows.filter(r => r[cfg.accountKey]?.trim() === client)
  if (!clientRows.length) return null
  const maxD = maxDate(clientRows, cfg.dateKey)
  if (!maxD) return null
  const p1s = addDays(maxD, -6), p1e = maxD
  const p2s = addDays(maxD, -13), p2e = addDays(maxD, -7)

  const sumPeriod = (s, e) => {
    let spend = 0, conv = 0
    clientRows.forEach(r => {
      const d = fmtDate(r[cfg.dateKey])
      if (!inRange(d, s, e)) return
      if (channel === 'meta') {
        spend += num(r['Valor investido'])
        conv += num(r['Número de conversas iniciadas no Whatsapp']) + num(r['Leads']) + num(r['Número de vendas'])
      } else {
        spend += num(r['Gasto'])
        conv += num(r['Conversões'])
      }
    })
    return { spend, conv }
  }
  const cur = sumPeriod(p1s, p1e)
  const prv = sumPeriod(p2s, p2e)

  const T = txDash()
  const fmtPctDiff = (c, p) => {
    if (p === 0 && c === 0) return T.semVariacao
    if (p === 0) return c > 0 ? T.deZero : '—'
    const pct = ((c - p) / p) * 100
    return `${pct >= 0 ? '+' : ''}${decDash(pct, 1)}%`
  }
  const curCpl = cur.conv > 0 ? cur.spend / cur.conv : null
  const prvCpl = prv.conv > 0 ? prv.spend / prv.conv : null
  const fmtCpl = v => v == null ? T.semConversoes : fmtMoney(v)
  const fmtCplDiff = (c, p) => {
    if (c == null && p == null) return T.semConversoesAmbos
    if (p == null) return T.deSemConv(fmtMoney(c))
    if (c == null) return T.paraSemConv(fmtMoney(p))
    return `${fmtMoney(p)} → ${fmtMoney(c)} (${fmtPctDiff(c, p)})`
  }

  const lastWeekRows = clientRows.filter(r => inRange(fmtDate(r[cfg.dateKey]), p1s, p1e))
  const proximos = buildClientFacingSteps(lastWeekRows, channel).map(s => `• ${s}`).join('\n')
  const canalLabel = channel === 'meta' ? 'Meta Ads' : 'Google Ads'

  const msg = T.mensagem({
    canal: canalLabel,
    atual: `${fmtBR(p1s)} – ${fmtBR(p1e)}`,
    anterior: `${fmtBR(p2s)} – ${fmtBR(p2e)}`,
    gasto: fmtMoney(cur.spend),
    conv: fmtNum(cur.conv),
    cpl: fmtCpl(curCpl),
    convComp: `${fmtNum(prv.conv)} → ${fmtNum(cur.conv)} (${fmtPctDiff(cur.conv, prv.conv)})`,
    gastoComp: `${fmtMoney(prv.spend)} → ${fmtMoney(cur.spend)} (${fmtPctDiff(cur.spend, prv.spend)})`,
    cplComp: fmtCplDiff(curCpl, prvCpl),
    proximos,
  })

  return { msg, periodLabel: `${fmtBR(p1s)} – ${fmtBR(p1e)}` }
}

// ─── Diagnóstico de queda (por que o resultado caiu?) ─────────────────────────
// Para cada conta em QUEDA de conversão (período atual < anterior), decide se a
// queda veio da VERBA (investimento caiu mais, em %, que a conversão → eficiência
// manteve/melhorou) ou da PERFORMANCE (conversão caiu mais que a verba justifica).
// No caso de performance, aponta o culpado principal entre CTR e Taxa de conversão,
// já que conversões ≈ (investimento ÷ CPM) × CTR × taxa de conversão.
// `cfg` = mesma config de buildStats (o viewer passa a versão com convKeys próprios).
//
// Retorna [{ name, conv1/2, spend1/2, ctr1/2, cr1/2, cpl1/2,
//            varConv, varSpend, varCtr, varCr, varCpl, bucket, culprit }],
// ordenado da maior para a menor queda de conversão.
//   bucket: 'verba' | 'performance'
//   culprit (só em performance): 'CTR' | 'Taxa de conversão'
export function buildDeclineDiagnosis(rows, cfg, p, isMeta) {
  if (!p) return []
  const { accountKey, dateKey, spendKey, convKeys } = cfg
  const metricsOf = (r) => ({
    spend: num(r[spendKey]),
    conv: convKeys.reduce((a, k) => a + num(r[k]), 0),
    clicks: isMeta ? num(r['Número de cliques no link']) : (num(r['CLiques']) || num(r['Cliques'])),
    impr: isMeta ? num(r['Impressões']) : googleImpr(r),
  })

  const byClient = {}
  rows.forEach(r => {
    const name = r[accountKey]?.trim(); const date = fmtDate(r[dateKey])
    if (!name || !date) return
    const inP1 = inRange(date, p.p1s, p.p1e)
    const inP2 = inRange(date, p.p2s, p.p2e)
    if (!inP1 && !inP2) return
    if (!byClient[name]) byClient[name] = { p1: { spend: 0, conv: 0, clicks: 0, impr: 0 }, p2: { spend: 0, conv: 0, clicks: 0, impr: 0 } }
    const m = metricsOf(r)
    const t = inP1 ? byClient[name].p1 : byClient[name].p2
    t.spend += m.spend; t.conv += m.conv; t.clicks += m.clicks; t.impr += m.impr
  })

  const pctChange = (a, b) => (b > 0 ? ((a - b) / b) * 100 : (a > 0 ? 100 : 0))
  const out = []
  Object.entries(byClient).forEach(([name, { p1, p2 }]) => {
    // Só contas com baseline de conversão E queda real de conversão.
    if (!(p2.conv > 0) || !(p1.conv < p2.conv)) return
    const ctr1 = p1.impr > 0 ? p1.clicks / p1.impr : 0
    const ctr2 = p2.impr > 0 ? p2.clicks / p2.impr : 0
    const cr1 = p1.clicks > 0 ? p1.conv / p1.clicks : 0
    const cr2 = p2.clicks > 0 ? p2.conv / p2.clicks : 0
    const cpl1 = p1.conv > 0 ? p1.spend / p1.conv : null
    const cpl2 = p2.conv > 0 ? p2.spend / p2.conv : null
    const varConv = pctChange(p1.conv, p2.conv)
    const varSpend = pctChange(p1.spend, p2.spend)
    const varCtr = pctChange(ctr1, ctr2)
    const varCr = pctChange(cr1, cr2)
    const varCpl = (cpl1 != null && cpl2 != null && cpl2 > 0) ? ((cpl1 - cpl2) / cpl2) * 100 : null

    // Queda por VERBA: investimento caiu e a conversão caiu MENOS (em módulo) que ele.
    let bucket, culprit = null
    if (varSpend < 0 && Math.abs(varConv) < Math.abs(varSpend)) {
      bucket = 'verba'
    } else {
      bucket = 'performance'
      // Culpado = a alavanca que mais caiu entre CTR e taxa de conversão.
      culprit = varCr < varCtr ? 'Taxa de conversão' : 'CTR'
    }
    out.push({
      name, conv1: p1.conv, conv2: p2.conv, spend1: p1.spend, spend2: p2.spend,
      ctr1, ctr2, cr1, cr2, cpl1, cpl2,
      varConv, varSpend, varCtr, varCr, varCpl, bucket, culprit,
    })
  })
  return out.sort((a, b) => a.varConv - b.varConv)
}

// ─── Candidatas a escala (contas que podem receber mais investimento) ─────────
// Espelho do diagnóstico de queda: seleciona contas onde as CONVERSÕES estão
// SUBINDO e o CPL está CAINDO (mais eficiente enquanto cresce = espaço p/ escalar).
// Exige ≥3 conversões no período atual (filtra ruído de contas minúsculas).
//
// Retorna [{ name, conv1/2, spend1/2, cpl1/2, varConv, varSpend, varCpl,
//            trendPct, declining3d, trendDir, tier }], ordenado pelo "score"
// de escala (crescimento de conversão + queda de CPL) desc.
//   tier: 'agora'     — sinal forte (conv ≥ +20%, CPL ≤ −10%, tendência 3d ok)
//         'potencial' — melhorando, mas sinal mais fraco ou tendência instável
export function buildScaleCandidates(rows, cfg, p) {
  if (!p) return []
  const { accountKey, dateKey, spendKey, convKeys } = cfg
  const metricsOf = (r) => ({
    spend: num(r[spendKey]),
    conv: convKeys.reduce((a, k) => a + num(r[k]), 0),
  })

  const byClient = {}
  rows.forEach(r => {
    const name = r[accountKey]?.trim(); const date = fmtDate(r[dateKey])
    if (!name || !date) return
    const inP1 = inRange(date, p.p1s, p.p1e)
    const inP2 = inRange(date, p.p2s, p.p2e)
    if (!inP1 && !inP2) return
    if (!byClient[name]) byClient[name] = { p1: { spend: 0, conv: 0 }, p2: { spend: 0, conv: 0 }, convByDay: {} }
    const m = metricsOf(r)
    const t = inP1 ? byClient[name].p1 : byClient[name].p2
    t.spend += m.spend; t.conv += m.conv
    if (inP1) byClient[name].convByDay[date] = (byClient[name].convByDay[date] || 0) + m.conv
  })

  const out = []
  Object.entries(byClient).forEach(([name, { p1, p2, convByDay }]) => {
    // Conversões subindo (com baseline) + CPL caindo (com gasto nos 2 períodos).
    if (!(p2.conv > 0) || !(p1.conv > p2.conv)) return
    if (p1.conv < 3) return // ruído: menos de 3 conversões no período atual
    if (!(p1.spend > 0) || !(p2.spend > 0)) return
    const cpl1 = p1.spend / p1.conv
    const cpl2 = p2.spend / p2.conv
    if (!(cpl1 < cpl2)) return
    const varConv = ((p1.conv - p2.conv) / p2.conv) * 100
    const varSpend = p2.spend > 0 ? ((p1.spend - p2.spend) / p2.spend) * 100 : 0
    const varCpl = ((cpl1 - cpl2) / cpl2) * 100

    // Tendência 3d (mesma régua do buildStats): últimos 3 dias vs. 3 anteriores.
    const day = d => convByDay[d] || 0
    const t1vals = p.t1.map(day)
    const t0sum = p.t0.reduce((a, d) => a + day(d), 0)
    const t1sum = t1vals.reduce((a, v) => a + v, 0)
    const trendPct = t0sum > 0 ? ((t1sum - t0sum) / t0sum) * 100 : (t1sum > 0 ? 100 : 0)
    const declining3d = (t1vals[2] < t1vals[1] && t1vals[1] < t1vals[0]) || trendPct <= -25
    const trendDir = trendPct > 20 ? 'up' : trendPct < -20 ? 'dn' : 'fl'

    const tier = (varConv >= 20 && varCpl <= -10 && !declining3d) ? 'agora' : 'potencial'
    out.push({
      name, conv1: p1.conv, conv2: p2.conv, spend1: p1.spend, spend2: p2.spend,
      cpl1, cpl2, varConv, varSpend, varCpl, trendPct, declining3d, trendDir, tier,
    })
  })
  // Score de escala: crescimento de conversão somado à queda de CPL (ambos ajudam).
  return out.sort((a, b) => (b.varConv - b.varCpl) - (a.varConv - a.varCpl))
}
