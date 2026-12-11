// Motor da análise de calls de vendas (portal do cliente, módulo `calls`).
// Porta de analyzeCallWithAI do sales-coach-ai (server/callProcessor.ts): mesmos critérios
// padrão, mesma rubrica de 4 faixas e mesmas faixas de rótulo. Diferenças decididas no plano
// (docs/PLANO-analise-calls-portal.md):
//   - a IA dá só a nota de cada critério; a nota geral é a média ponderada pelo peso (D15);
//   - a saída vem em JSON garantido por structured outputs (`SCHEMA_SAIDA`);
//   - transcrição de até 200 mil caracteres, sem resumo em partes.
// Puro (sem rede nem env): testado por scripts/calls_prompt.check.mjs.

export const MODELO_CALLS = 'claude-sonnet-5-5'
export const TRANSCRICAO_MIN = 50
export const TRANSCRICAO_MAX = 200000
export const TETO_DIARIO = 10

export const TIPOS_FEEDBACK = ['strength', 'improvement', 'critical_moment', 'missed_question', 'next_step']

// Faixas do sales-coach-ai (getScoreLabel). O rótulo é chave; a tela traduz.
export function rotuloNota(n) {
  if (n >= 85) return 'excellent'
  if (n >= 70) return 'strong'
  if (n >= 50) return 'average'
  return 'critical'
}

// Média ponderada das notas (0 a 10) pelo peso, em 0 a 100. Critério que a IA não pontuou
// fica fora da conta; sem nenhum pontuado, null.
export function notaGeral(notas, criterios) {
  const peso = new Map(criterios.map((c) => [c.nome, Number(c.peso) > 0 ? Number(c.peso) : 1]))
  let soma = 0
  let pesos = 0
  for (const n of notas) {
    const p = peso.get(n.criterio)
    if (!p) continue
    soma += n.nota * p
    pesos += p
  }
  return pesos ? Math.round((soma / pesos) * 10) : null
}

// JSON que a IA devolve. O `enum` dos critérios garante que cada nota casa com um critério.
// structured outputs não aceita minimum/maximum: a faixa da nota é conferida em normalizar().
export function schemaSaida(criterios) {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['resumo', 'notas', 'feedback'],
    properties: {
      resumo: { type: 'string' },
      notas: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['criterio', 'nota', 'justificativa'],
          properties: {
            criterio: { type: 'string', enum: criterios.map((c) => c.nome) },
            nota: { type: 'integer' },
            justificativa: { type: 'string' },
          },
        },
      },
      feedback: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['tipo', 'texto'],
          properties: {
            tipo: { type: 'string', enum: TIPOS_FEEDBACK },
            texto: { type: 'string' },
          },
        },
      },
    },
  }
}

function secaoCriterios(criterios) {
  return criterios.map((c, i) => {
    const r = c.rubrica
    // Descrição, sinais, erros, "crítico" e rubrica são opcionais (metodologia do cliente pode não ter).
    const linha = `${i + 1}. ${c.nome} (peso: ${c.peso}${c.critico ? ', critério crítico' : ''})${c.descricao ? `\n   O que avalia: ${c.descricao}` : ''}${c.sinais ? `\n   Sinais esperados: ${c.sinais}` : ''}${c.erros ? `\n   Erros comuns: ${c.erros}` : ''}`
    if (!r?.band1_3) return linha
    return `${linha}
   Rubrica de pontuação:
   - Nota 1–3 (ruim): ${r.band1_3}
   - Nota 4–6 (mediana): ${r.band4_6}
   - Nota 7–8 (boa com gaps): ${r.band7_8}
   - Nota 9–10 (excelente): ${r.band9_10}`
  }).join('\n')
}

// { system, user } da chamada. `idioma` = idioma de quem pediu (resumo, justificativas e feedback).
export function montarPrompt({ tipo, transcricao, contexto, criterios, metodologia, idioma = 'pt' }) {
  const temRubrica = criterios.some((c) => c.rubrica?.band1_3)
  const system = `Você é um coach de vendas especialista. Analise a transcrição de uma call de vendas e avalie o vendedor contra os critérios informados.

Regras:
- Dê a cada critério uma nota inteira de 0 a 10, com uma justificativa de 1 a 2 frases baseada no que foi dito na call. Avalie todos os critérios.
- "resumo": resumo executivo da call em 2 a 3 frases.
- "feedback": pontos fortes (strength), oportunidades de melhoria (improvement), momentos críticos da call (critical_moment), perguntas que deveriam ter sido feitas (missed_question) e próximos passos recomendados (next_step). Pelo menos um item de cada tipo, cada um em 1 a 2 frases.
- Os nomes dos critérios são identificadores: copie-os exatamente como vieram.
- ${idioma === 'en' ? 'Write the summary, justifications and feedback in English.' : 'Escreva o resumo, as justificativas e o feedback em português do Brasil.'}`

  const user = `Tipo de call: ${tipo === 'sdr' ? 'SDR (Qualificação)' : 'Closer (Fechamento)'}
${metodologia ? `Metodologia: ${metodologia}\n` : ''}${contexto ? `Contexto adicional: ${contexto}\n` : ''}${temRubrica ? '\nIMPORTANTE: Use as rubricas de pontuação abaixo como âncoras obrigatórias. Seja rigoroso — notas 9 ou 10 só devem ser dadas quando o vendedor atingiu o padrão de excelência descrito. Evite inflar notas.\n' : ''}
Critérios de avaliação (avalie cada um de 0 a 10):
${secaoCriterios(criterios)}

Transcrição da call:
---
${transcricao}
---`
  return { system, user }
}

// Texto da IA → { resumo, notas, feedback, overall, rotulo } ou lança Error.
// Aceita JSON cercado por ``` (structured outputs não devolve, mas a normalização do
// sales-coach-ai fazia isso e custa uma linha).
export function normalizar(texto, criterios) {
  const limpo = String(texto || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  let bruto
  try { bruto = JSON.parse(limpo) } catch { throw new Error('json_invalido') }
  const nomes = new Set(criterios.map((c) => c.nome))
  const vistos = new Set()
  const notas = []
  for (const n of Array.isArray(bruto?.notas) ? bruto.notas : []) {
    if (!nomes.has(n?.criterio) || vistos.has(n.criterio)) continue
    vistos.add(n.criterio)
    const nota = Math.min(10, Math.max(0, Math.round(Number(n.nota) || 0)))
    notas.push({ criterio: n.criterio, nota, justificativa: String(n.justificativa || '').trim() })
  }
  const feedback = (Array.isArray(bruto?.feedback) ? bruto.feedback : [])
    .filter((f) => TIPOS_FEEDBACK.includes(f?.tipo) && String(f.texto || '').trim())
    .map((f) => ({ tipo: f.tipo, texto: String(f.texto).trim() }))
  const overall = notaGeral(notas, criterios)
  if (overall === null) throw new Error('sem_notas')
  return { resumo: String(bruto?.resumo || '').trim(), notas, feedback, overall, rotulo: rotuloNota(overall) }
}

// Meia-noite de hoje em São Paulo, em ISO UTC (o teto diário zera aí). O Brasil não tem
// horário de verão desde 2019, então UTC-3 fixo.
export function inicioDoDiaSP(agora = new Date()) {
  const sp = new Date(agora.getTime() - 3 * 3600 * 1000)
  return `${sp.toISOString().slice(0, 10)}T03:00:00.000Z`
}
