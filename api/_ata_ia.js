// Ata de reunião gerada pela IA a partir da transcrição: prompt, formato da resposta e a conversão
// para o formato da ata (meeting_minutes.template + next_actions). Usado pelo editor da ata
// (api/ata-ia.js, transcrição colada ou em arquivo) e pela busca automática do Meet (api/_meet_varrer.js).
// Self-check das partes puras: node scripts/ata_ia.check.mjs
import { claudeJson } from './_claude_json.js'
import { TIPO_PARA_DEPARTAMENTO, pessoaDoDepartamento } from '../src/lib/tiposTarefa.js'

export const MODELO_ATA = 'claude-sonnet-5-5'
export const TRANSCRICAO_MIN = 200
// ~2 h de reunião. Acima disso corta o fim (shortcut: corte simples; se virar caso comum, resumir em partes).
export const TRANSCRICAO_MAX = 180_000

const TIPOS = Object.keys(TIPO_PARA_DEPARTAMENTO)
const DEPARTAMENTOS = [...new Set([...Object.values(TIPO_PARA_DEPARTAMENTO), 'Comercial'])]
const PRIORIDADES = ['urgent', 'high', 'low']

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']

export const SCHEMA_ATA = {
  type: 'object',
  additionalProperties: false,
  required: ['titulo', 'resumo', 'decisoes', 'atencao', 'passos', 'mudancas'],
  properties: {
    titulo: { type: 'string' },
    resumo: { type: 'string' },
    decisoes: { type: 'array', items: { type: 'string' } },
    atencao: { type: 'array', items: { type: 'string' } },
    passos: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['titulo', 'lado', 'responsavel', 'prazo', 'descricao', 'tipo', 'departamento', 'prioridade', 'subtarefas'],
        properties: {
          titulo: { type: 'string' },
          lado: { type: 'string', enum: ['agencia', 'cliente'] },
          responsavel: { type: 'string' },
          prazo: { type: 'string' },
          descricao: { type: 'string' },
          tipo: { type: 'string', enum: [...TIPOS, ''] },
          departamento: { type: 'string', enum: [...DEPARTAMENTOS, ''] },
          prioridade: { type: 'string', enum: [...PRIORIDADES, ''] },
          subtarefas: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    mudancas: { type: 'array', items: { type: 'string' } },
  },
}

export function montarPrompt({ transcricao, cliente, data, pessoasTime = [], idioma = 'pt' }) {
  const dia = data ? DIAS[new Date(`${data}T12:00:00Z`).getUTCDay()] : null
  const system = [
    'Você escreve a ata de uma reunião entre a Verta (agência de marketing e vendas, também chamada Revenue Lab) e um cliente, a partir da transcrição.',
    'Às vezes, no lugar da transcrição, vêm as anotações que o Gemini fez da reunião (o texto avisa na primeira linha). Nesse caso use só o que está escrito nelas e não deduza o humor do cliente.',
    'Escreva em português do Brasil, em frases curtas e diretas, sem travessão e sem jargão. Não invente nada que não esteja na transcrição.',
    idioma === 'en' ? 'Write every text field in English.' : '',
    '',
    'Campos:',
    '- titulo: nome curto da reunião (ex.: "Alinhamento de resultados de novembro").',
    '- resumo: de 3 a 5 linhas. O que foi tratado e como o cliente saiu da reunião (satisfeito, preocupado, cobrando algo).',
    '- decisoes: o que ficou decidido, uma decisão por item. Só o que foi de fato acordado, não ideias soltas.',
    '- atencao: riscos, insatisfação, bloqueios, concorrente citado, pedido de pausa ou de corte, e o que depende do cliente para andar. Lista vazia se não houver.',
    '- passos: cada coisa que alguém se comprometeu a fazer. lado = "agencia" se é da Verta, "cliente" se é do cliente.',
    '  responsavel: para a agência, use exatamente um nome da lista de pessoas do time abaixo, ou "" se ninguém foi citado ou o nome não está na lista. Para o cliente, o nome citado, ou "".',
    '  prazo: data AAAA-MM-DD quando um prazo foi dito ("até sexta" vira a data dessa sexta, contando a partir da data da reunião), ou "" se nenhum prazo foi dito.',
    '  descricao: de 1 a 5 linhas para quem vai executar sem ter estado na reunião: o que foi combinado, o porquê, e os números, nomes, links e preferências ditos. Não repita o título, não comente o humor do cliente e não dê instruções que ninguém falou. "" se a conversa não disse nada além do título.',
    '  tipo: o tipo de trabalho que melhor descreve o passo, ou "" se nenhum servir. Não force.',
    '  departamento: quem executa na agência, ou "" se não der para saber. Para passo do cliente, "".',
    '  prioridade: "urgent" ou "high" só quando alguém deixou clara a urgência, "low" só quando disseram que pode esperar. No resto, "".',
    '  subtarefas: só quando a pessoa listou partes separadas desse mesmo passo, uma por item. Lista vazia no resto.',
    '- mudancas: mudanças que alguém do time precisa conferir e atualizar no cadastro do cliente: orçamento de mídia, produto ou oferta nova, troca de WhatsApp, de site ou de contato, metas. Lista vazia se não houver.',
  ].filter((l) => l !== null).join('\n')
  const user = [
    `Cliente: ${cliente || '(não informado)'}`,
    `Data da reunião: ${data || '(não informada)'}${dia ? ` (${dia})` : ''}`,
    `Pessoas do time da Verta: ${pessoasTime.length ? pessoasTime.join(', ') : '(lista não informada)'}`,
    '',
    '<transcricao>',
    String(transcricao).slice(0, TRANSCRICAO_MAX),
    '</transcricao>',
  ].join('\n')
  return { system, user }
}

const lista = (itens) => itens.map((x) => String(x).trim()).filter(Boolean).map((x) => `• ${x}`).join('\n')
const dataValida = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T12:00:00Z`).getTime())
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

// Nome citado pela IA → perfil do time. Nome inteiro igual, senão primeiro nome único.
export function pessoaPeloNome(nome, membros) {
  const n = semAcento(nome)
  if (!n) return null
  const inteiro = membros.find((m) => semAcento(m.name) === n)
  if (inteiro) return inteiro
  const primeiro = n.split(/\s+/)[0]
  const achados = membros.filter((m) => semAcento(m.name).split(/\s+/)[0] === primeiro)
  return achados.length === 1 ? achados[0] : null
}

/**
 * Resposta da IA (já parseada) → pedaço da ata. `membros` = perfis do time ({ id, name }); `squad` = o do
 * cliente: sem ninguém citado na conversa, o passo da agência fica com quem o squad pôs naquele departamento.
 * Devolve { titulo, template: { resumo, decisoes, pontos_atencao }, passos (formato de next_actions), mudancas }.
 */
export function paraAta(saida, membros = [], novoId = () => crypto.randomUUID(), squad = null) {
  const passos = (saida.passos || []).filter((p) => String(p.titulo || '').trim()).map((p) => {
    const lado = p.lado === 'cliente' ? 'cliente' : 'agencia'
    const citado = String(p.responsavel || '').trim()
    const departamento = lado === 'cliente' ? 'Cliente' : (p.departamento || TIPO_PARA_DEPARTAMENTO[p.tipo] || '')
    // nome citado que não deu para reconhecer fica vazio: a pessoa do departamento seria um palpite errado
    const pessoa = lado !== 'agencia' ? null
      : citado ? pessoaPeloNome(citado, membros) : membros.find((m) => m.id === pessoaDoDepartamento(squad, departamento)) || null
    const descricao = String(p.descricao || '').trim()
    const subtarefas = (p.subtarefas || []).map((x) => String(x).trim()).filter(Boolean).map((titulo) => ({ id: novoId(), titulo }))
    return {
      id: novoId(),
      lado,
      title: String(p.titulo).trim(),
      responsaveis: pessoa ? [pessoa.id] : [],
      owner: pessoa ? pessoa.name : (lado === 'cliente' ? citado : ''),
      due_date: dataValida(p.prazo) ? p.prazo : '',
      done: false,
      // os outros campos do VertaTask, internos (src/lib/atasTarefas.js)
      tarefa: {
        ...(descricao && { descricao }),
        ...(p.tipo && { tipo_tarefa: p.tipo }),
        ...(departamento && { departamento: [departamento] }),
        ...(p.prioridade && { prioridade: p.prioridade }),
        ...(subtarefas.length && { subtarefas }),
      },
    }
  })
  return {
    titulo: String(saida.titulo || '').trim(),
    template: {
      resumo: String(saida.resumo || '').trim(),
      decisoes: lista(saida.decisoes || []),
      pontos_atencao: lista(saida.atencao || []),
    },
    passos,
    mudancas: (saida.mudancas || []).map((x) => String(x).trim()).filter(Boolean),
  }
}

/** Gera a ata. Devolve { ok: true, ata, modelo } ou { ok: false, codigo } (códigos de claudeJson, mais json_invalido). */
export async function gerarAta({ transcricao, cliente, data, membros = [], squad = null, idioma = 'pt' }) {
  const { system, user } = montarPrompt({ transcricao, cliente, data, pessoasTime: membros.map((m) => m.name).filter(Boolean), idioma })
  const r = await claudeJson({ model: MODELO_ATA, system, user, schema: SCHEMA_ATA, maxTokens: 16000, effort: 'medium' })
  if (!r.ok) return r
  let saida
  try { saida = JSON.parse(r.texto) } catch { return { ok: false, codigo: 'json_invalido' } }
  return { ok: true, ata: paraAta(saida, membros, undefined, squad), modelo: MODELO_ATA }
}
