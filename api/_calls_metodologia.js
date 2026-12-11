// Metodologia de vendas do projeto (tabela calls_metodologias, migration 172; plano em
// docs/PLANO-analise-calls-portal.md, Fase 3). Porta do modelo do sales-coach-ai: etapas com
// roteiro e perguntas (o checklist da extensão, Fase 4) e critérios com peso e rubrica de 4
// faixas (o que a análise de calls usa). Puro (sem rede nem env): testado por
// scripts/calls_prompt.check.mjs. Quem grava é api/calls-metodologia.js.

export const TIPOS_METODOLOGIA = ['sdr', 'closer', 'universal']
export const LIMITES = { etapas: 20, criterios: 30, itens: 30 }
export const FAIXAS = ['band1_3', 'band4_6', 'band7_8', 'band9_10']

const txt = (v, max) => String(v ?? '').trim().slice(0, max)
const idOk = (v) => typeof v === 'string' && /^[\w-]{1,40}$/.test(v)
const novoId = () => crypto.randomUUID()
const lista = (v, max) => (Array.isArray(v) ? v : []).map((s) => txt(s, 500)).filter(Boolean).slice(0, max)

function rubricaDe(r) {
  if (!r || typeof r !== 'object') return null
  const out = Object.fromEntries(FAIXAS.map((f) => [f, txt(r[f], 1000)]))
  return FAIXAS.some((f) => out[f]) ? out : null
}

// Entrada do editor → { ok: true, valor } (pronto para gravar) ou { ok: false, codigo }.
// Códigos: nome, tipo, sem_criterios, criterio_nome, criterio_repetido, demais.
export function validarMetodologia(m) {
  const nome = txt(m?.nome, 120)
  if (!nome) return { ok: false, codigo: 'nome' }
  if (!TIPOS_METODOLOGIA.includes(m?.tipo)) return { ok: false, codigo: 'tipo' }
  const etapasIn = Array.isArray(m?.etapas) ? m.etapas : []
  const criteriosIn = Array.isArray(m?.criterios) ? m.criterios : []
  if (etapasIn.length > LIMITES.etapas || criteriosIn.length > LIMITES.criterios) return { ok: false, codigo: 'demais' }

  const etapas = etapasIn.map((e) => ({
    id: idOk(e?.id) ? e.id : novoId(),
    nome: txt(e?.nome, 120),
    objetivo: txt(e?.objetivo, 1000),
    duracao_min: Number(e?.duracao_min) > 0 ? Math.min(600, Math.round(Number(e.duracao_min))) : null,
    roteiro: lista(e?.roteiro, LIMITES.itens),
    perguntas: lista(e?.perguntas, LIMITES.itens),
  })).filter((e) => e.nome)
  const idsEtapa = new Set(etapas.map((e) => e.id))

  const criterios = []
  const nomes = new Set()
  for (const c of criteriosIn) {
    const nomeC = txt(c?.nome, 80)
    if (!nomeC) return { ok: false, codigo: 'criterio_nome' }
    const chave = nomeC.toLocaleLowerCase('pt-BR')
    if (nomes.has(chave)) return { ok: false, codigo: 'criterio_repetido' }
    nomes.add(chave)
    const peso = Number(c?.peso)
    criterios.push({
      id: idOk(c?.id) ? c.id : novoId(),
      etapa_id: idsEtapa.has(c?.etapa_id) ? c.etapa_id : null,
      nome: nomeC,
      descricao: txt(c?.descricao, 1000),
      // Como no sales-coach-ai: o que se espera do vendedor e os erros comuns, separados.
      sinais: txt(c?.sinais, 1000),
      erros: txt(c?.erros, 1000),
      peso: peso > 0 ? Math.min(10, Math.round(peso * 10) / 10) : 1,
      critico: !!c?.critico,
      rubrica: rubricaDe(c?.rubrica),
    })
  }
  if (!criterios.length) return { ok: false, codigo: 'sem_criterios' }

  const dur = Number(m?.duracao_ideal_min)
  return {
    ok: true,
    valor: {
      nome,
      descricao: txt(m?.descricao, 2000) || null,
      tipo: m.tipo,
      duracao_ideal_min: dur > 0 ? Math.min(600, Math.round(dur)) : null,
      etapas,
      criterios,
    },
  }
}

// Critérios no formato do motor da análise (api/_calls_prompt.js).
export function criteriosParaAnalise(m) {
  return (m?.criterios || []).map((c) => ({
    nome: c.nome, peso: Number(c.peso) > 0 ? Number(c.peso) : 1,
    descricao: c.descricao || '', sinais: c.sinais || '', erros: c.erros || '', critico: !!c.critico, rubrica: c.rubrica || null,
  }))
}

// A metodologia serve para uma call do tipo `tipo`?
export const serveParaTipo = (m, tipo) => m?.tipo === 'universal' || m?.tipo === tipo

// Pedido de rubricas à IA (como o generateRubrics do sales-coach-ai): uma rubrica de 4 faixas
// por critério. `ids` limita a quais critérios (padrão: todos). Devolve { system, user, schema }.
export function pedidoRubricas(m, { ids, idioma = 'pt' } = {}) {
  const alvo = (m.criterios || []).filter((c) => !ids || ids.includes(c.id))
  const etapaDe = new Map((m.etapas || []).map((e) => [e.id, e.nome]))
  const linhas = alvo.map((c) => [
    `- ID ${c.id}: ${c.nome} (peso ${c.peso}${c.critico ? ', crítico' : ''})`,
    c.etapa_id && etapaDe.get(c.etapa_id) ? `  Etapa: ${etapaDe.get(c.etapa_id)}` : '',
    c.descricao ? `  Descrição: ${c.descricao}` : '',
    c.sinais ? `  Sinais esperados: ${c.sinais}` : '',
    c.erros ? `  Erros comuns: ${c.erros}` : '',
  ].filter(Boolean).join('\n')).join('\n')
  const tipo = { sdr: 'SDR (qualificação)', closer: 'Closer (fechamento)', universal: 'SDR e Closer' }[m.tipo] || m.tipo
  const system = `Você é um especialista em metodologias de vendas B2B. Crie rubricas de avaliação precisas e calibradas para cada critério de uma metodologia de vendas. As rubricas devem ser objetivas, comportamentais e diferenciadas entre as faixas. ${idioma === 'en' ? 'Write the rubrics in English.' : 'Escreva as rubricas em português do Brasil.'}`
  const user = `Metodologia: "${m.nome}" (tipo: ${tipo})
${m.descricao ? `Descrição: ${m.descricao}\n` : ''}
Critérios de avaliação:
${linhas}

Para cada critério acima, gere rubricas comportamentais específicas para cada faixa de nota:
- band1_3 (nota 1–3): o que o vendedor FAZ ou DEIXA DE FAZER que caracteriza execução ruim nesse critério
- band4_6 (nota 4–6): execução parcial ou mediana — o que está presente mas incompleto
- band7_8 (nota 7–8): execução boa com gaps pontuais — o que está bem e o que ainda falta
- band9_10 (nota 9–10): execução excelente, referência — comportamentos que definem o padrão ideal

Cada rubrica deve ter 2 a 3 frases objetivas e específicas para a metodologia. Use o ID do critério exatamente como fornecido.`
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['rubricas'],
    properties: {
      rubricas: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id', ...FAIXAS],
          properties: { id: { type: 'string', enum: alvo.map((c) => c.id) }, ...Object.fromEntries(FAIXAS.map((f) => [f, { type: 'string' }])) },
        },
      },
    },
  }
  return { system, user, schema }
}

// Resposta da IA → { [criterioId]: rubrica }. Lança 'json_invalido' / 'sem_rubricas'.
export function lerRubricas(texto) {
  let bruto
  try { bruto = JSON.parse(String(texto || '').trim()) } catch { throw new Error('json_invalido') }
  const out = {}
  for (const r of Array.isArray(bruto?.rubricas) ? bruto.rubricas : []) {
    const rub = rubricaDe(r)
    if (idOk(r?.id) && rub) out[r.id] = rub
  }
  if (!Object.keys(out).length) throw new Error('sem_rubricas')
  return out
}
