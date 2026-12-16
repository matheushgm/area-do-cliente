// Self-check da ata gerada pela IA (api/_ata_ia.js) e da busca do Meet (api/_meet.js).
// Rodar: node scripts/ata_ia.check.mjs   (sem saída = tudo certo)
import assert from 'node:assert/strict'
import { paraAta, pessoaPeloNome, montarPrompt } from '../api/_ata_ia.js'
import { ataParaOutroCliente, transferirAta } from '../api/_ata_transferir.js'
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
  { id: 'id1', lado: 'agencia', title: 'Subir criativos', responsaveis: ['c'], owner: 'Bárbara Luiza', due_date: '2026-12-18', done: false, tarefa: {} },
  { id: 'id2', lado: 'cliente', title: 'Enviar fotos', responsaveis: [], owner: 'Joana', due_date: '', done: false, tarefa: { departamento: ['Cliente'] } },
])

// Campos do VertaTask e a pessoa do departamento: só quando ninguém foi citado.
const squad = { department_assignments: { 'Automação / Integração': 'a', 'Web Designer': 'saiu' } }
const passos = paraAta({ passos: [
  { titulo: 'Corrigir o pixel', lado: 'agencia', responsavel: '', prazo: '', descricao: ' Não marca compra. ', tipo: 'Traqueamento', departamento: '', prioridade: 'high', subtarefas: ['Testar', ' '] },
  { titulo: 'Ligar o CRM', lado: 'agencia', responsavel: 'Matheus', prazo: '', descricao: '', tipo: 'Integração', departamento: 'Tecnologia', prioridade: '', subtarefas: [] },
  { titulo: 'LP nova', lado: 'agencia', responsavel: '', prazo: '', descricao: '', tipo: 'Criação de Landing Page', departamento: '', prioridade: '', subtarefas: [] },
] }, membros, () => 'x', squad).passos
assert.deepEqual(passos[0].tarefa, { descricao: 'Não marca compra.', tipo_tarefa: 'Traqueamento', departamento: ['Tecnologia'], prioridade: 'high', subtarefas: [{ id: 'x', titulo: 'Testar' }] })
assert.deepEqual([passos[0].responsaveis, passos[0].owner], [['a'], 'Matheus Martins'])
assert.deepEqual(passos[1].responsaveis, []) // nome citado e ambíguo: não chuta
assert.deepEqual(passos[2].responsaveis, []) // quem o squad aponta não está mais ativo

// Transferir: o que é do cliente antigo sai; quem foi posto pelo squad troca; o resto fica.
const antes = {
  id: 'ata1', project_id: 'velho', template: { resumo: 'r', retrato: { investimento: 1 } },
  next_actions: [
    { id: 1, lado: 'agencia', responsaveis: ['a'], owner: 'Matheus Martins', tarefa: { departamento: ['Tecnologia'], descricao: 'd', lista_id: 'l', status: 's', relacoes: [1], ciclo_id: 'c' } },
    { id: 2, lado: 'agencia', responsaveis: ['c'], owner: 'Bárbara Luiza', tarefa: { departamento: ['Tecnologia'] } },
    { id: 3, lado: 'agencia', tarefa_id: 't', responsaveis: ['a'], tarefa: { departamento: ['Tecnologia'], lista_id: 'l' } },
    { id: 4, lado: 'cliente', responsaveis: [], owner: 'Joana', tarefa: { departamento: ['Cliente'] } },
    { id: 5, title: 'ata antiga, sem tarefa' },
  ],
}
const squadDepois = { department_assignments: { 'Automação / Integração': 'b' } }
const muda = ataParaOutroCliente(antes, { projectId: 'novo', retrato: null, squadAntes: squad, squadDepois, membros })
assert.deepEqual([muda.project_id, muda.share_token, muda.template], ['novo', null, { resumo: 'r' }])
assert.deepEqual(muda.next_actions[0], { id: 1, lado: 'agencia', responsaveis: ['b'], owner: 'Matheus de Assis', tarefa: { departamento: ['Tecnologia'], descricao: 'd' } })
assert.deepEqual(muda.next_actions.slice(1), antes.next_actions.slice(1))
assert.deepEqual(ataParaOutroCliente(antes, { projectId: 'novo', retrato: { investimento: 2 } }).template.retrato, { investimento: 2 })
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

// Transferir no banco (simulado): transcrição e reunião vão junto; o domínio só muda se era mesmo deste cliente.
const chamadas = []
let outrasAtas = []
let jaTransferida = false
globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
  const [, caminho] = decodeURIComponent(String(url)).split('/rest/v1')
  if (method !== 'GET') chamadas.push([method, caminho, body && JSON.parse(body)])
  if (caminho.startsWith('/projects_v2')) return Response.json([{ id: 'velho', squad: null }, { id: 'novo', squad: null }])
  if (caminho.startsWith('/profiles')) return Response.json([{ id: 'a', name: 'A', email: 'a@verta.com.br' }])
  if (caminho.startsWith('/meeting_minutes')) return Response.json(jaTransferida ? [] : [{ id: 'ata1', project_id: 'novo' }])
  if (caminho.startsWith('/meet_dominios') && method === 'GET') return Response.json([{ dominio: 'errado.com', project_id: 'velho' }, { dominio: 'outro.com', project_id: 'terceiro' }])
  if (caminho.startsWith('/meet_reunioes') && method === 'GET') return Response.json(outrasAtas)
  if (caminho.startsWith('/meet_reunioes')) return Response.json([{ convidados: ['x@errado.com', 'y@outro.com', 'a@verta.com.br', 'z@gmail.com'] }])
  return Response.json([])
}
const dominiosMexidos = () => chamadas.filter(([, c]) => c.startsWith('/meet_dominios')).map(([m, c, b]) => [m, b || c])
assert.equal((await transferirAta(antes, 'novo', null)).project_id, 'novo')
assert.ok(chamadas[0][1].includes('project_id=eq.velho'))
assert.deepEqual(chamadas.find(([, c]) => c.startsWith('/meeting_transcricoes'))[2], { project_id: 'novo' })
assert.deepEqual(dominiosMexidos(), [['POST', { dominio: 'errado.com', project_id: 'novo' }]])
chamadas.length = 0
outrasAtas = [{ convidados: ['w@errado.com'] }] // o cliente antigo também usa o domínio: ele deixa de decidir
await transferirAta(antes, 'novo', null)
assert.deepEqual(dominiosMexidos(), [['DELETE', '/meet_dominios?dominio=eq.errado.com']])
chamadas.length = 0
jaTransferida = true // outra pessoa transferiu antes: só a tentativa na ata, nada mais
assert.equal(await transferirAta(antes, 'novo', null), null)
assert.equal(chamadas.length, 1)
