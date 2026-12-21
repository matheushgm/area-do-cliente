// Funções utilitárias puras compartilhadas entre páginas e componentes
import { t, localeAtual } from '../i18n'

export function initials(name = '') {
  return name.split(' ').slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('')
}

// Iniciais no padrão do ClickUp: primeiro + último nome ("Ana Souza" → "AS").
export function iniciais(nome) {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean)
  if (!partes.length) return '?'
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase()
}

// Moeda (BRL por padrão) no formato do idioma atual; `decimals` = casas decimais (0 por padrão). Vazio/NaN/∞ → '—'.
// `currency` aceita qualquer código ISO ('USD' sai como "US$ 1.234" em pt).
export function fmtCurrency(n, decimals = 0, currency = 'BRL') {
  const v = Number(n)
  if (n == null || n === '' || isNaN(v) || !isFinite(v)) return '—'
  return v.toLocaleString(localeAtual(), {
    style: 'currency', currency, minimumFractionDigits: decimals, maximumFractionDigits: decimals,
  })
}

// Projetos cujos valores (por enquanto, só a Calculadora de ROI) são em dólar.
// Vitae Medical Concierge: cliente canadense, ticket e fee em US$.
const USD_PROJECT_IDS = new Set([
  '8474c159-a059-4a10-84ae-59e0f902f83b', // Vitae Medical Concierge
])

// Moeda do projeto: 'USD' para os projetos acima, 'BRL' para o resto.
export function projectCurrency(project) {
  return project?.id && USD_PROJECT_IDS.has(project.id) ? 'USD' : 'BRL'
}

// Símbolo curto para prefixo de input ("R$", "US$").
export function currencySymbol(currency = 'BRL') {
  return currency === 'USD' ? 'US$' : 'R$'
}

// Inteiro no formato do idioma atual ("12.345" / "12,345"); ∞ vira "∞".
export function fmtNum(n) {
  if (n == null || isNaN(n)) return '—'
  if (!isFinite(n)) return '∞'
  return n.toLocaleString(localeAtual(), { maximumFractionDigits: 0 })
}

// Data curta no idioma atual ("14 de set. de 2026" / "Sep 14, 2026"). Aceita ISO completo ou yyyy-mm-dd
// (interpretado como data local, senão o fuso joga para o dia anterior).
// `time` inclui hora:minuto; `year: false` omite o ano. Vazio/inválido → ''.
export function fmtDate(iso, { time = false, year = true } = {}) {
  if (!iso) return ''
  const d = new Date(typeof iso === 'string' && iso.length === 10 ? iso + 'T00:00:00' : iso)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleDateString(localeAtual(), {
    day: '2-digit', month: 'short',
    ...(year ? { year: 'numeric' } : {}),
    ...(time ? { hour: '2-digit', minute: '2-digit' } : {}),
  })
}

// Hoje em yyyy-mm-dd no fuso local.
export function todayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Escapa texto para interpolar em HTML (PDFs, templates).
export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Dispara o "salvar como" do navegador para um Blob.
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Baixa um arquivo remoto com o nome dado; se o fetch falhar (CORS), abre numa aba.
export async function downloadUrl(url, filename) {
  try {
    downloadBlob(await (await fetch(url)).blob(), filename)
  } catch {
    window.open(url, '_blank')
  }
}

// Slug seguro pra nome de arquivo (acentos viram ascii, espaços viram -).
export function slugify(str) {
  return String(str || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60) || 'criativo'
}

// Duração (em meses) do Programa de Aceleração — editável por projeto
// (contractDurationMonths); 3 é o fallback histórico para contratos sem
// esse campo preenchido.
export function accelerationMonths(project) {
  return Number(project?.contractDurationMonths) || 3
}

// MRR normalizado: programas (contractModel === 'aceleracao') são contratos
// fechados divididos pela duração do programa (3, 6, 12... meses, ver
// accelerationMonths); assessoria mensal já é cobrança recorrente e mantém
// o contractValue cheio.
export function mrrValue(p) {
  const v = Number(p?.contractValue) || 0
  return p?.contractModel === 'aceleracao' ? v / accelerationMonths(p) : v
}

// Parse de date string yyyy-mm-dd ou ISO timestamp.
function _parseDateMillis(iso) {
  if (!iso) return NaN
  const s = typeof iso === 'string' && iso.length === 10 ? iso + 'T00:00:00' : iso
  const t = new Date(s).getTime()
  return isNaN(t) ? NaN : t
}

// Resolve a data de início do ciclo: contractDate se preenchida,
// senão createdAt como fallback. Retorna { startTime, source } onde
// source é 'contract' | 'created' | null.
function _resolveStart(project) {
  if (!project) return { startTime: NaN, source: null }
  const fromContract = _parseDateMillis(project.contractDate)
  if (!isNaN(fromContract)) return { startTime: fromContract, source: 'contract' }
  const fromCreated = _parseDateMillis(project.createdAt)
  if (!isNaN(fromCreated)) return { startTime: fromCreated, source: 'created' }
  return { startTime: NaN, source: null }
}

// Resolve as duas pontas da janela do contrato (startTime + endTime).
function _resolveWindow(project) {
  const { startTime, source } = _resolveStart(project)
  if (isNaN(startTime)) return { startTime: NaN, endTime: NaN, source: null, isChurned: false }
  const isChurned = project?.momento === 'churn' && !!project?.churnDate
  const endTime = isChurned ? _parseDateMillis(project.churnDate) : Date.now()
  if (isNaN(endTime) || endTime < startTime) return { startTime: NaN, endTime: NaN, source, isChurned }
  return { startTime, endTime, source, isChurned }
}

// Detalhamento do LTV — informa o tipo de cobrança, número de parcelas
// pagas, valor de cada parcela e o LTV total. Usado pela UI para mostrar
// a fórmula correta ("2 cobranças × R$ X" / "Pagamento à vista" / etc).
export function ltvBreakdown(project) {
  if (!project) return null
  const totalContract = Number(project.contractValue) || 0
  if (totalContract <= 0) return null

  const { startTime, endTime, source, isChurned } = _resolveWindow(project)
  if (isNaN(startTime)) return null

  const isAceleracao   = project.contractModel === 'aceleracao'
  const isUnico        = project.contractPaymentType === 'unico'
  const days           = (endTime - startTime) / 86400000

  // ── Programa de Aceleração + Valor Único: cliente paga integral no início.
  if (isAceleracao && isUnico) {
    return {
      kind: 'unico',
      source,
      isChurned,
      ltv: totalContract,
      installmentValue: totalContract,
      cobrancas: 1,
      installments: 1,
      label: t('constantes.ltv.integral'),
      explainFormula: t('constantes.ltv.umPagamento'),
    }
  }

  // Modelo mensal de cobrança: uma por mês (30,4375 dias, a mesma régua de activeMonths; com
  // 30 um contrato de 1 ano dava 13 cobranças). Mês 1 cobrado no dia 0 (assinatura).
  const cobrancasNominais = Math.max(1, Math.floor(days / 30.4375) + 1)

  // ── Programa de Aceleração + Parcelado (duração editável, fallback 3x).
  if (isAceleracao) {
    const cap              = accelerationMonths(project)
    const cobrancas        = Math.min(cobrancasNominais, cap)
    const installmentValue = totalContract / cap
    return {
      kind: 'aceleracao_parcelado',
      source,
      isChurned,
      ltv: cobrancas * installmentValue,
      installmentValue,
      cobrancas,
      installments: cap,
      label: t('constantes.ltv.parcela', { atual: cobrancas, total: cap }),
      explainFormula: t('constantes.ltv.parcelas', { atual: cobrancas, total: cap }),
    }
  }

  // ── Assessoria Mensal: cobrança recorrente sem cap.
  return {
    kind: 'assessoria',
    source,
    isChurned,
    ltv: cobrancasNominais * totalContract,
    installmentValue: totalContract,
    cobrancas: cobrancasNominais,
    installments: null, // sem cap
    label: t('constantes.ltv.cobrancasMensais', { count: cobrancasNominais }),
    explainFormula: t('constantes.ltv.cobrancas', { count: cobrancasNominais }),
  }
}

// LTV total do cliente: soma de tudo que ele pagou desde o início do contrato
// até hoje (ou até a churnDate, se já saiu). Considera o modelo de contrato:
// - aceleracao + unico:    contractValue (pago integral no início)
// - aceleracao + mensal:   min(meses, duração) × (contractValue / duração) — duração
//                          vem de contractDurationMonths, fallback 3 (ver accelerationMonths)
// - assessoria:            meses × contractValue (sem cap)
// Início do ciclo: contractDate → createdAt como fallback.
export function calcLTV(project) {
  return ltvBreakdown(project)?.ltv ?? 0
}

// Meses ativos do contrato — duração contínua, usada apenas para o label
// descritivo "X meses ativos" no UI (não impacta o LTV).
export function activeMonths(project) {
  const { startTime, endTime } = _resolveWindow(project)
  if (isNaN(startTime)) return 0
  return (endTime - startTime) / 86400000 / 30.4375
}

// Indica se o LTV foi calculado a partir de contractDate ou createdAt.
// Usado para mostrar aviso na UI quando o time ainda não preencheu a
// data de assinatura.
export function ltvStartSource(project) {
  return _resolveStart(project).source
}

// Data de entrada do cliente na base: clientSince (primeiro contrato) quando
// o cliente já renovou; senão contractDate (assinatura), com fallback para
// createdAt. Renovação troca a contractDate (novo ciclo), mas não é cliente
// novo: por isso o Crescimento e os contadores de novos leem esta função.
// Retorna Date ou null.
export function entryDate(project) {
  const desde = _parseDateMillis(project?.clientSince ?? project?.client_since)
  if (!isNaN(desde)) return new Date(desde)
  const { startTime } = _resolveStart(project)
  return isNaN(startTime) ? null : new Date(startTime)
}

// True quando o cliente entrou no mês/ano informados (mm = 0-11).
export function enteredInMonth(project, yyyy, mm) {
  const d = entryDate(project)
  return !!d && d.getFullYear() === yyyy && d.getMonth() === mm
}

// Lista de e-mails autorizados a ver o relatório /squads-report.
// Restrito a sócios — Matheus Martins e Eduardo Moura.
const SQUADS_REPORT_EMAILS = new Set([
  'matheus@revenuelab.com.br',
  'eduardo@revenuelab.com.br',
])

export function canViewSquadsReport(user) {
  if (!user?.email) return false
  return SQUADS_REPORT_EMAILS.has(String(user.email).toLowerCase().trim())
}

// Cor de token para `style` inline (as classes rl-* cobrem o resto): corToken('red', .1).
export const corToken = (nome, alfa = 1) => `rgb(var(--rl-${nome}) / ${alfa})`

// Compatível com IDs numéricos legados e UUIDs
export function hashId(id) {
  if (!id) return 0
  const n = Number(id)
  return !isNaN(n) && isFinite(n) ? n : String(id).split('').reduce((a, c) => a + c.charCodeAt(0), 0)
}
