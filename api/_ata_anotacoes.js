// Anotações do Gemini → ata, na íntegra e sem IA: o texto vai para o resumo, a seção Decisões para o campo dela
// e cada item de "Próximas etapas" vira um próximo passo. Puro: testado em scripts/ata_ia.check.mjs.
//
// Formatos vistos em documentos reais (dez/2025 a dez/2026):
//   clássico: Observações, data, título, "convidado …", "Anexos …", depois Resumo / Decisões / Próximas etapas / Detalhes
//   "Notas rápidas": aviso do Google, título, data, participantes, depois um título por assunto e Próximas etapas no fim
import { pessoaPeloNome } from './_ata_ia.js'

/** Entre os documentos de uma mesma reunião (anotações ligadas mais de uma vez). */
export const SEPARADOR = '\n\n=====\n\n'

const chave = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[:\s]+$/, '').trim()
const SECOES = {
  resumo: 'resumo', summary: 'resumo',
  decisoes: 'decisoes', decisions: 'decisoes',
  'proximas etapas': 'passos', 'proximas etapas sugeridas': 'passos', 'next steps': 'passos', 'suggested next steps': 'passos',
  detalhes: 'detalhes', details: 'detalhes',
}
const RODAPE = /^(quer ver mais\?|want to see more\?|revise as anotacoes do gemini|you should review gemini|como esta a qualidade|how is the quality|please provide feedback)/
const DATA = /^\p{L}{3,9}\.? \d{1,2}, \d{4}$/u
const NAO_GERADA = /(nao foi gerado|was not generated|wasn't generated)/
const GRUPO = new Set(['the group', 'o grupo', 'grupo', 'group', 'all', 'todos'])

/** Linhas do documento sem o cabeçalho (título, data, convidados, anexos) nem o rodapé do Google. */
function miolo(texto) {
  const linhas = String(texto || '').split('\n').map((l) => l.trimEnd())
  const fim = linhas.findIndex((l) => RODAPE.test(chave(l)))
  const corpo = fim < 0 ? linhas : linhas.slice(0, fim)
  const resumo = corpo.findIndex((l) => SECOES[chave(l)] === 'resumo')
  if (resumo >= 0) return corpo.slice(resumo)
  const data = corpo.slice(0, 12).findIndex((l) => DATA.test(l.trim()))
  if (data < 0) return corpo
  let i = data + 1
  while (i < corpo.length && corpo[i].trim()) i++ // participantes: coladas na data
  return corpo.slice(i)
}

/** O Gemini grava o documento mesmo quando não conseguiu anotar nada. */
export const semAnotacoes = (texto) => {
  const corpo = miolo(texto).filter((l) => l.trim())
  return !corpo.length || (NAO_GERADA.test(chave(corpo.slice(0, 3).join(' '))) && !corpo.some((l) => SECOES[chave(l)] === 'passos'))
}

const nomeDoEmail = (m) => chave(String(m.email || '').split('@')[0].replace(/[._]/g, ' '))

/** Nome como o Google escreve → perfil. Vale o nome do perfil ou o do e-mail (andre.fontes@ é "André Fontes" lá e
 *  "André Tenório" aqui). Só o primeiro nome igual não basta: "Victor Menezes" é do cliente. */
export function pessoaDoTime(nome, membros) {
  const n = chave(nome)
  if (!n || n === 'cliente') return null
  if (n.includes('@')) return membros.find((m) => chave(m.email) === n) || null
  return n.includes(' ') ? membros.find((m) => chave(m.name) === n || nomeDoEmail(m) === n) || null : pessoaPeloNome(nome, membros)
}

function passoDe(linha, membros, novoId) {
  const [, quem = '', texto] = linha.match(/^(?:\[([^\]]+)\]\s*)?([\s\S]*)$/)
  const corte = texto.indexOf(': ')
  const titulo = (corte > 0 ? texto.slice(0, corte) : texto).trim()
  const nomes = quem.split(/,| e | and /).map((n) => n.trim()).filter((n) => n && !GRUPO.has(chave(n)))
  const pessoas = nomes.map((n) => pessoaDoTime(n, membros)).filter(Boolean)
  const lado = nomes.length && !pessoas.length ? 'cliente' : 'agencia'
  return {
    id: novoId(), lado, title: titulo, responsaveis: pessoas.map((p) => p.id),
    owner: lado === 'cliente' ? quem.trim() : pessoas.map((p) => p.name).join(', '),
    due_date: '', done: false,
    // a frase inteira: no formato novo o que vem depois dos dois-pontos continua o título
    tarefa: { ...(corte > 0 && { descricao: texto.trim() }), ...(lado === 'cliente' && { departamento: ['Cliente'] }) },
  }
}

/** Texto das anotações → pedaço da ata, no formato de paraAta (api/_ata_ia.js). */
export function ataDasAnotacoes(texto, membros = [], novoId = () => crypto.randomUUID()) {
  const partes = { resumo: [], decisoes: [], passos: [] }
  for (const doc of String(texto || '').split(SEPARADOR)) {
    let secao = 'resumo'
    for (const linha of miolo(doc)) {
      const nova = SECOES[chave(linha)]
      if (nova) {
        secao = nova === 'detalhes' ? 'resumo' : nova
        if (nova === 'detalhes') partes.resumo.push('', linha.trim())
        continue
      }
      if (secao !== 'passos') { partes[secao].push(linha); continue }
      const item = linha.trim()
      if (!item) continue
      if (/^(•|\[)/.test(item)) partes.passos.push(item.replace(/^•\s*/, ''))
      else if (partes.passos.length) partes.passos.push(`${partes.passos.pop()}\n${item}`)
    }
  }
  const junto = (l) => l.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return {
    titulo: '',
    template: { resumo: junto(partes.resumo), decisoes: junto(partes.decisoes), pontos_atencao: '' },
    passos: partes.passos.map((p) => passoDe(p, membros, novoId)).filter((p) => p.title),
    mudancas: [],
  }
}
