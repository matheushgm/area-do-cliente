// Orçamento por unidade (Planejamento da página do cliente): as contas da planilha
// "Projeção de Orçamento" da Nacional Kart, sem nada de tela. Um plano por projeto
// e por mês (`orcamento_unidades.dados`); o histórico é gravado pelo banco.
//
// As contas seguem a planilha ao pé da letra (pedido do Matheus em 09/12/2026):
//   imposto     = valor do canal × % de imposto (o imposto sai de dentro do valor)
//   plataforma  = valor do canal − imposto
//   leads       = plataforma ÷ CPL
//   disparo     = qtd. de disparos × valor unitário
//   atendimento = qtd. × custo médio do WhatsApp + qtd. × custo médio do token
//   total       = Meta + Google + disparo + atendimento
// Quantidade de disparos e de atendimentos vazia = soma dos leads de Meta e Google.
// Atenção: o Planejamento de Campanhas usa outra conta para o Meta (cartão ÷ 1,135,
// `midiaMeta`); aqui vale a da planilha. Este arquivo não importa nada de `src/i18n`
// para rodar também no Node (`scripts/testar_orcamento_unidades.mjs`).

export const VERSAO = 1
export const SEMANAS_NO_MES = 4

const num = (v) => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : 0
}

// Quantidade manual: null/'' = automática; 0 é um valor (unidade sem disparo).
const qtdManual = (v) => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : null
}

const novoId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `u${Date.now()}${Math.random().toString(16).slice(2)}`)

export function novaUnidade(nome = '', base = {}) {
  return {
    id: novoId(),
    nome,
    meta: 0,
    metaImposto: 13,
    metaCpl: 3,
    google: 0,
    googleImposto: 13,
    googleCpl: 3,
    contaGoogle: '',
    disparoQtd: null,
    disparoUnit: 0.32,
    atendimentoQtd: null,
    ...base,
  }
}

export function planoVazio() {
  return { versao: VERSAO, custoWhatsapp: 0.33, custoToken: 0.6, contaMeta: '', unidades: [] }
}

/** Garante o formato (plano lido do banco, de outro mês ou de uma versão antiga). */
export function normalizarPlano(dados) {
  const d = dados && typeof dados === 'object' ? dados : {}
  const base = planoVazio()
  return {
    versao: VERSAO,
    custoWhatsapp: d.custoWhatsapp == null ? base.custoWhatsapp : num(d.custoWhatsapp),
    custoToken: d.custoToken == null ? base.custoToken : num(d.custoToken),
    contaMeta: typeof d.contaMeta === 'string' ? d.contaMeta : '',
    unidades: (Array.isArray(d.unidades) ? d.unidades : []).map((u) => ({
      id: u.id || novoId(),
      nome: typeof u.nome === 'string' ? u.nome : '',
      meta: num(u.meta),
      metaImposto: num(u.metaImposto),
      metaCpl: num(u.metaCpl),
      google: num(u.google),
      googleImposto: num(u.googleImposto),
      googleCpl: num(u.googleCpl),
      contaGoogle: typeof u.contaGoogle === 'string' ? u.contaGoogle : '',
      disparoQtd: qtdManual(u.disparoQtd),
      disparoUnit: num(u.disparoUnit),
      atendimentoQtd: qtdManual(u.atendimentoQtd),
    })),
  }
}

function canal(valor, impostoPct, cpl) {
  const total = num(valor)
  const imposto = total * (num(impostoPct) / 100)
  const plataforma = total - imposto
  const leads = num(cpl) > 0 ? plataforma / num(cpl) : 0
  return { total, imposto, plataforma, cpl: num(cpl), impostoPct: num(impostoPct), leads }
}

/** Todas as linhas calculadas de uma unidade. */
export function calcularUnidade(u, plano) {
  const meta = canal(u.meta, u.metaImposto, u.metaCpl)
  const google = canal(u.google, u.googleImposto, u.googleCpl)
  const leads = meta.leads + google.leads

  const disparoManual = qtdManual(u.disparoQtd)
  const disparoQtd = disparoManual ?? leads
  const disparoUnit = num(u.disparoUnit)
  const disparo = disparoQtd * disparoUnit

  const atendimentoManual = qtdManual(u.atendimentoQtd)
  const atendimentoQtd = atendimentoManual ?? leads
  const custoWhats = atendimentoQtd * num(plano?.custoWhatsapp)
  const tokenIa = atendimentoQtd * num(plano?.custoToken)
  const atendimentos = custoWhats + tokenIa

  const trafegoMensal = meta.total + google.total
  return {
    id: u.id,
    nome: u.nome,
    meta,
    google,
    leads,
    disparo, disparoQtd, disparoUnit, disparoAuto: disparoManual == null,
    atendimentos, atendimentoQtd, custoWhats, tokenIa, atendimentoAuto: atendimentoManual == null,
    total: trafegoMensal + disparo + atendimentos,
    trafegoMensal,
    trafegoSemanal: trafegoMensal / SEMANAS_NO_MES,
  }
}

const somaCanal = (lista, k) => {
  const total = lista.reduce((s, c) => s + c[k].total, 0)
  const imposto = lista.reduce((s, c) => s + c[k].imposto, 0)
  const plataforma = total - imposto
  const leads = lista.reduce((s, c) => s + c[k].leads, 0)
  return {
    total, imposto, plataforma, leads,
    // No grupo, CPL e % de imposto são o que resulta da soma (média ponderada).
    cpl: leads > 0 ? plataforma / leads : 0,
    impostoPct: total > 0 ? (imposto / total) * 100 : 0,
  }
}

/** Plano inteiro: cada unidade e a coluna do grupo (a soma de todas). */
export function calcularPlano(dados) {
  const plano = normalizarPlano(dados)
  const unidades = plano.unidades.map((u) => calcularUnidade(u, plano))
  const soma = (k) => unidades.reduce((s, c) => s + c[k], 0)
  const disparoQtd = soma('disparoQtd')
  const disparo = soma('disparo')
  const trafegoMensal = soma('trafegoMensal')
  const grupo = {
    meta: somaCanal(unidades, 'meta'),
    google: somaCanal(unidades, 'google'),
    leads: soma('leads'),
    disparo, disparoQtd, disparoUnit: disparoQtd > 0 ? disparo / disparoQtd : 0,
    atendimentos: soma('atendimentos'), atendimentoQtd: soma('atendimentoQtd'),
    custoWhats: soma('custoWhats'), tokenIa: soma('tokenIa'),
    total: soma('total'),
    trafegoMensal,
    trafegoSemanal: trafegoMensal / SEMANAS_NO_MES,
  }
  return { plano, unidades, grupo }
}

// ─── Linhas da planilha ──────────────────────────────────────────────────────
// A ordem e a origem de cada linha, usadas pela tabela da tela e pelo PDF.
// tipo: 'secao' (linha forte do canal), 'sub' (detalhe), 'total', 'rodape'.
// `campo` = chave editável da unidade; `calc`/`grupo` = de onde sai o valor.
export const LINHAS = [
  { k: 'meta', tipo: 'secao', canal: 'Meta Ads', campo: 'meta', formato: 'moeda', calc: (c) => c.meta.total, grupo: (g) => g.meta.total },
  { k: 'plataforma', id: 'metaPlataforma', tipo: 'sub', formato: 'moeda', calc: (c) => c.meta.plataforma, grupo: (g) => g.meta.plataforma },
  { k: 'imposto', id: 'metaImposto', tipo: 'sub', formato: 'moeda', pct: 'metaImposto', calc: (c) => c.meta.imposto, grupo: (g) => g.meta.imposto },
  { k: 'cpl', id: 'metaCpl', tipo: 'sub', campo: 'metaCpl', formato: 'moeda', grupo: (g) => g.meta.cpl },
  { k: 'leads', id: 'metaLeads', tipo: 'sub', formato: 'qtd', calc: (c) => c.meta.leads, grupo: (g) => g.meta.leads },

  { k: 'google', tipo: 'secao', canal: 'Google Ads', campo: 'google', formato: 'moeda', calc: (c) => c.google.total, grupo: (g) => g.google.total },
  { k: 'contaGoogle', tipo: 'sub', texto: 'contaGoogle' },
  { k: 'plataforma', id: 'googlePlataforma', tipo: 'sub', formato: 'moeda', calc: (c) => c.google.plataforma, grupo: (g) => g.google.plataforma },
  { k: 'imposto', id: 'googleImposto', tipo: 'sub', formato: 'moeda', pct: 'googleImposto', calc: (c) => c.google.imposto, grupo: (g) => g.google.imposto },
  { k: 'cpl', id: 'googleCpl', tipo: 'sub', campo: 'googleCpl', formato: 'moeda', grupo: (g) => g.google.cpl },
  { k: 'leads', id: 'googleLeads', tipo: 'sub', formato: 'qtd', calc: (c) => c.google.leads, grupo: (g) => g.google.leads },

  { k: 'disparo', tipo: 'secao', formato: 'moeda', calc: (c) => c.disparo, grupo: (g) => g.disparo },
  { k: 'disparoQtd', tipo: 'sub', auto: 'disparoQtd', formato: 'qtd', calc: (c) => c.disparoQtd, grupo: (g) => g.disparoQtd },
  { k: 'disparoUnit', tipo: 'sub', campo: 'disparoUnit', formato: 'moeda', grupo: (g) => g.disparoUnit },

  { k: 'atendimentos', tipo: 'secao', formato: 'moeda', calc: (c) => c.atendimentos, grupo: (g) => g.atendimentos },
  { k: 'atendimentoQtd', tipo: 'sub', auto: 'atendimentoQtd', formato: 'qtd', calc: (c) => c.atendimentoQtd, grupo: (g) => g.atendimentoQtd },
  { k: 'custoWhats', tipo: 'sub', formato: 'moeda', calc: (c) => c.custoWhats, grupo: (g) => g.custoWhats },
  { k: 'tokenIa', tipo: 'sub', formato: 'moeda', calc: (c) => c.tokenIa, grupo: (g) => g.tokenIa },

  { k: 'total', tipo: 'total', formato: 'moeda', calc: (c) => c.total, grupo: (g) => g.total },
  { k: 'trafegoMensal', tipo: 'rodape', formato: 'moeda', calc: (c) => c.trafegoMensal, grupo: (g) => g.trafegoMensal },
  { k: 'trafegoSemanal', tipo: 'rodape', formato: 'moeda', calc: (c) => c.trafegoSemanal, grupo: (g) => g.trafegoSemanal },
]

// ─── Boleto / Pix por conta ──────────────────────────────────────────────────
// No Meta as unidades dividem uma conta só, então sai um boleto com a soma. No
// Google cada unidade aponta para a conta dela (`contaGoogle`); unidades com o
// mesmo nome de conta somam no mesmo boleto. O valor do boleto é o valor cheio
// do canal (plataforma + imposto), que é o que sai do caixa.

const chaveConta = (s) => String(s || '').trim().toLowerCase()

export function boletosDoMes(dados) {
  const { plano, unidades, grupo } = calcularPlano(dados)
  const linhas = []

  const noMeta = unidades.filter((c) => c.meta.total > 0)
  if (noMeta.length) {
    linhas.push({
      id: 'meta',
      canal: 'meta',
      conta: plano.contaMeta.trim(),
      valor: grupo.meta.total,
      plataforma: grupo.meta.plataforma,
      imposto: grupo.meta.imposto,
      unidades: noMeta.map((c) => ({ id: c.id, nome: c.nome, valor: c.meta.total })),
    })
  }

  const porConta = new Map()
  plano.unidades.forEach((u, i) => {
    const c = unidades[i]
    if (!(c.google.total > 0)) return
    // Sem conta preenchida, cada unidade vira um boleto próprio.
    const chave = chaveConta(u.contaGoogle) || `sem-conta:${u.id}`
    if (!porConta.has(chave)) {
      porConta.set(chave, {
        id: `google:${chave}`, canal: 'google', conta: u.contaGoogle.trim(),
        valor: 0, plataforma: 0, imposto: 0, unidades: [],
      })
    }
    const linha = porConta.get(chave)
    linha.valor += c.google.total
    linha.plataforma += c.google.plataforma
    linha.imposto += c.google.imposto
    linha.unidades.push({ id: c.id, nome: c.nome, valor: c.google.total })
  })
  linhas.push(...porConta.values())

  return {
    linhas,
    total: linhas.reduce((s, l) => s + l.valor, 0),
    // O que não vira boleto de conta de anúncio: WhatsApp (disparo + conversa) e IA.
    fora: { disparo: grupo.disparo, custoWhats: grupo.custoWhats, tokenIa: grupo.tokenIa, total: grupo.disparo + grupo.atendimentos },
  }
}

// ─── Meses ───────────────────────────────────────────────────────────────────

export const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/

export function mesDe(data = new Date()) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`
}

export function somarMes(mes, delta) {
  const [a, m] = mes.split('-').map(Number)
  return mesDe(new Date(a, m - 1 + delta, 1))
}

export function rotuloMes(mes, locale = 'pt-BR') {
  const [a, m] = mes.split('-').map(Number)
  return new Date(a, m - 1, 1)
    .toLocaleDateString(locale, { month: 'long', year: 'numeric' })
    .replace(/^./, (c) => c.toUpperCase())
}

/** Mês salvo mais recente antes de `mes` (de onde um mês novo copia os valores). */
export function mesAnteriorSalvo(meses, mes) {
  return Object.keys(meses || {}).filter((m) => m < mes).sort().pop() || null
}

/** Mês salvo mais próximo de `mes` (anterior, se houver; senão o seguinte). */
export function mesBase(meses, mes) {
  return mesAnteriorSalvo(meses, mes) || Object.keys(meses || {}).filter((m) => m > mes).sort()[0] || null
}

// ─── Histórico: o que mudou entre duas versões ───────────────────────────────
// Devolve itens `{ tipo, campo, unidade?, de?, para?, formato }`; a tela traduz
// o campo e formata o valor. `antes` nulo = primeira gravação do mês.

const CAMPOS_PLANO = [
  ['custoWhatsapp', 'moeda'],
  ['custoToken', 'moeda'],
  ['contaMeta', 'texto'],
]

const CAMPOS_UNIDADE = [
  ['nome', 'texto'],
  ['meta', 'moeda'],
  ['metaImposto', 'pct'],
  ['metaCpl', 'moeda'],
  ['google', 'moeda'],
  ['googleImposto', 'pct'],
  ['googleCpl', 'moeda'],
  ['contaGoogle', 'texto'],
  ['disparoQtd', 'qtd'],
  ['disparoUnit', 'moeda'],
  ['atendimentoQtd', 'qtd'],
]

const igual = (a, b) => (a ?? null) === (b ?? null) || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9)

export function diferencas(antes, depois) {
  if (!antes) return [{ tipo: 'criado' }]
  const a = normalizarPlano(antes)
  const d = normalizarPlano(depois)
  const out = []

  CAMPOS_PLANO.forEach(([campo, formato]) => {
    if (!igual(a[campo], d[campo])) out.push({ tipo: 'campo', campo, de: a[campo], para: d[campo], formato })
  })

  const antigas = new Map(a.unidades.map((u) => [u.id, u]))
  const novas = new Map(d.unidades.map((u) => [u.id, u]))

  d.unidades.forEach((u) => {
    const ant = antigas.get(u.id)
    if (!ant) { out.push({ tipo: 'unidadeNova', unidade: u.nome }); return }
    CAMPOS_UNIDADE.forEach(([campo, formato]) => {
      if (!igual(ant[campo], u[campo])) {
        out.push({ tipo: 'campo', campo, unidade: u.nome || ant.nome, de: ant[campo], para: u[campo], formato })
      }
    })
  })
  a.unidades.forEach((u) => {
    if (!novas.has(u.id)) out.push({ tipo: 'unidadeRemovida', unidade: u.nome })
  })

  const ordemAntes = a.unidades.filter((u) => novas.has(u.id)).map((u) => u.id).join()
  const ordemDepois = d.unidades.filter((u) => antigas.has(u.id)).map((u) => u.id).join()
  if (ordemAntes !== ordemDepois) out.push({ tipo: 'ordem' })

  return out
}

export const planosIguais = (a, b) => JSON.stringify(normalizarPlano(a)) === JSON.stringify(normalizarPlano(b))
