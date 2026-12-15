// Self-check da ata gerada pela IA (api/_ata_ia.js) e da busca do Meet (api/_meet.js).
// Rodar: node scripts/ata_ia.check.mjs   (sem saída = tudo certo)
import assert from 'node:assert/strict'
import { paraAta, pessoaPeloNome, montarPrompt } from '../api/_ata_ia.js'
import { anotacoesDaReuniao, transcricaoDaReuniao, textoDasAnotacoes, gravacoesDaReuniao, cardDaAta, clienteDaReuniao, dominiosExternos, textoDaTranscricao } from '../api/_meet.js'

const membros = [
  { id: 'a', name: 'Matheus Martins' }, { id: 'b', name: 'Matheus de Assis' }, { id: 'c', name: 'Bárbara Luiza' },
]
// Nome inteiro (sem acento), primeiro nome único, primeiro nome ambíguo e vazio.
assert.equal(pessoaPeloNome('matheus de assis', membros).id, 'b')
assert.equal(pessoaPeloNome('Barbara', membros).id, 'c')
assert.equal(pessoaPeloNome('Matheus', membros), null)
assert.equal(pessoaPeloNome('', membros), null)

let n = 0
const ata = paraAta({
  titulo: ' Alinhamento ', resumo: 'Foi bem.', decisoes: ['Verba sobe', ' '], atencao: [],
  passos: [
    { titulo: 'Subir criativos', lado: 'agencia', responsavel: 'Bárbara', prazo: '2026-12-18' },
    { titulo: 'Enviar fotos', lado: 'cliente', responsavel: 'Joana', prazo: 'sexta' },
    { titulo: ' ', lado: 'agencia', responsavel: '', prazo: '' },
  ],
  mudancas: ['Orçamento para R$ 8 mil'],
}, membros, () => `id${++n}`)
assert.equal(ata.titulo, 'Alinhamento')
assert.deepEqual(ata.template, { resumo: 'Foi bem.', decisoes: '• Verba sobe', pontos_atencao: '' })
assert.deepEqual(ata.passos, [
  { id: 'id1', lado: 'agencia', title: 'Subir criativos', responsaveis: ['c'], owner: 'Bárbara Luiza', due_date: '2026-12-18', done: false },
  { id: 'id2', lado: 'cliente', title: 'Enviar fotos', responsaveis: [], owner: 'Joana', due_date: '', done: false },
])
assert.deepEqual(ata.mudancas, ['Orçamento para R$ 8 mil'])
assert.match(montarPrompt({ transcricao: 'x', data: '2026-12-14' }).user, /2026-12-14 \(segunda-feira\)/)

// Domínios externos: tira o da casa e os genéricos.
assert.deepEqual(dominiosExternos(['a@revenuelab.com.br', 'b@Cliente.com.br', 'c@gmail.com', 'd@cliente.com.br'], ['revenuelab.com.br']), ['cliente.com.br'])
// Cliente: domínio aprendido vence o título; título com o nome do cliente; nada.
const projetos = [{ id: 'p1', company_name: 'Boa Noite Colchões' }, { id: 'p2', company_name: 'Nectar' }]
assert.equal(clienteDaReuniao({ dominios: ['cliente.com.br'], titulo: 'Nectar x Verta' }, { 'cliente.com.br': 'p1' }, projetos), 'p1')
assert.equal(clienteDaReuniao({ dominios: [], titulo: 'Alinhamento - Boa Noite Colchoes' }, {}, projetos), 'p1')
assert.equal(clienteDaReuniao({ dominios: ['x.com'], titulo: 'Daily' }, {}, projetos), null)
// A agência é um projeto, mas o nome dela no título não faz a reunião ser dela (só o título igual ao nome).
const comCasa = [...projetos, { id: 'casa', company_name: 'Verta' }]
assert.equal(clienteDaReuniao({ dominios: ['nomus.com.br'], titulo: 'FUP MKT: Nomus <> Verta' }, {}, comCasa), null)
assert.equal(clienteDaReuniao({ dominios: [], titulo: 'Nectar <> Verta' }, {}, comCasa), 'p2')
assert.equal(clienteDaReuniao({ dominios: [], titulo: 'Verta' }, {}, comCasa), 'casa')

// Transcrição: falante e horário relativo ao início.
assert.equal(
  textoDaTranscricao([
    { participant: 'p/1', text: 'Oi', startTime: '2026-12-14T13:00:05Z' },
    { participant: 'p/2', text: 'Olá', startTime: '2026-12-14T13:01:10Z' },
  ], { 'p/1': 'Ana', 'p/2': 'Bruno' }, '2026-12-14T13:00:00Z'),
  '[00:05] Ana: Oi\n[01:10] Bruno: Olá',
)

// Texto da IA não vira HTML no card do Chat.
const card = JSON.stringify(cardDaAta({
  ata: { id: '1', title: 't', template: { resumo: '<a href="http://x">r</a>' }, next_actions: [{ title: '<b>p</b>' }] },
  projeto: { id: '2', company_name: 'c' }, mudancas: ['<i>m</i>'],
}))
assert.ok(!/<a |<b>|<i>m/.test(card))

// Anotações do Gemini, com o Google simulado.
const { generateKeyPairSync } = await import('node:crypto')
process.env.GCHAT_SA_KEY = JSON.stringify({ client_email: 'x@y', private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) })
let docs = 200
const par = (texto, bullet) => ({ paragraph: { elements: [{ textRun: { content: `${texto}\n` } }], bullet } })
const documento = { body: { content: [{ sectionBreak: {} }, par('Resumo'), par('Ponto', { listId: 'l' }), par('Filho', { nestingLevel: 1 }),
  { table: { tableRows: [{ tableCells: [{ content: [par('A')] }, { content: [par('B')] }] }] } }, { paragraph: { elements: [{ person: { personProperties: { name: 'Ana' } } }, { textRun: { content: ' envia\n' } }] } }] } }
globalThis.fetch = async (url) => {
  const u = String(url)
  if (u.includes('oauth2')) return Response.json({ access_token: 't', expires_in: 3600 })
  if (u.includes('docs.googleapis')) return docs === 200 ? Response.json(documento) : Response.json({ error: { message: 'negado' } }, { status: docs })
  if (u.includes('pronta/recordings')) return Response.json({ recordings: [{ state: 'FILE_GENERATED', driveDestination: { exportUri: 'https://v' } }] })
  if (u.includes('gerando/recordings')) return Response.json({ recordings: [{ state: 'ENDED' }] })
  if (u.includes('pronta/smartNotes')) return Response.json({ smartNotes: [{ state: 'FILE_GENERATED', docsDestination: { document: 'd1' } }] })
  if (u.includes('gerando/smartNotes')) return Response.json({ smartNotes: [{ state: 'ENDED' }] })
  if (u.includes('muda/transcripts/1/entries')) return Response.json({})
  if (u.includes('muda/transcripts')) return Response.json({ transcripts: [{ name: 'muda/transcripts/1', state: 'FILE_GENERATED' }] })
  return Response.json({})
}
assert.deepEqual(await anotacoesDaReuniao('t', { name: 'pronta' }), { estado: 'pronta', documentos: [{ id: 'd1', url: 'https://docs.google.com/document/d/d1/view' }] })
assert.equal((await anotacoesDaReuniao('t', { name: 'gerando' })).estado, 'aguardando')
assert.equal((await anotacoesDaReuniao('t', { name: 'nada' })).estado, 'nenhuma')
assert.equal((await transcricaoDaReuniao('t', { name: 'muda', startTime: '2026-12-14T13:00:00Z' })).estado, 'nenhuma')
assert.equal(await textoDasAnotacoes('a@b', ['d1']), 'Resumo\n• Ponto\n  • Filho\nA | B\nAna envia')
assert.deepEqual(await gravacoesDaReuniao('t', { name: 'pronta' }), { estado: 'pronta', urls: ['https://v'] })
assert.equal((await gravacoesDaReuniao('t', { name: 'gerando' })).estado, 'aguardando')
assert.equal((await gravacoesDaReuniao('t', { name: 'nada' })).estado, 'nenhuma')
docs = 403
await assert.rejects(textoDasAnotacoes('a@b', ['d1']), (e) => e.status === 403)

// Ata antiga sem links: ganha os documentos e o vídeo; vídeo posto à mão não é trocado; a que já tem não é tocada.
const { completarLinks } = await import('../api/_meet_varrer.js')
const google = globalThis.fetch
const gravados = []
const reuniao = (id, ia, recording_url = null) => ({ conferencia: 'pronta', inicio: '2026-12-14T13:00:00Z', organizador_email: 'a@b', ata: { id, recording_url, ia } })
globalThis.fetch = async (url, o = {}) => {
  const u = String(url)
  if (u.includes('/meet_reunioes')) return Response.json([reuniao('1', { modelo: 'm' }), reuniao('2', null, 'https://meu'), reuniao('3', { documentos: [] })])
  if (u.includes('/meeting_minutes')) { gravados.push([u.match(/id=eq\.(\d)/)[1], JSON.parse(o.body)]); return new Response(null, { status: 204 }) }
  return google(url, o)
}
assert.equal(await completarLinks('2026-12-13T00:00:00Z'), 2)
const documentos = [{ tipo: 'anotacoes', url: 'https://docs.google.com/document/d/d1/view' }]
assert.deepEqual(gravados, [['1', { ia: { modelo: 'm', documentos }, recording_url: 'https://v' }], ['2', { ia: { documentos } }]])
