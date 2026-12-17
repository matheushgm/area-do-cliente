// Self-check da ata gerada pela IA (api/_ata_ia.js) e da busca do Meet (api/_meet.js).
// Rodar: node scripts/ata_ia.check.mjs   (sem saída = tudo certo)
import assert from 'node:assert/strict'
import { paraAta, pessoaPeloNome, montarPrompt } from '../api/_ata_ia.js'
import { ataParaOutroCliente, transferirAta, ligarProjetos } from '../api/_ata_transferir.js'
import { anotacoesDaReuniao, transcricaoDaReuniao, textoDasAnotacoes, gravacoesDaReuniao, cardDaAta, grupoDoCliente, clientesDaReuniao, dominiosExternos, genteDeFora, textoDaTranscricao } from '../api/_meet.js'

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
    { id: 1, lado: 'agencia', responsaveis: ['a'], owner: 'Matheus Martins', tarefa: { departamento: ['Tecnologia'], descricao: 'd', lista_id: 'l', status: 's', relacoes: [1] } },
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
// Cliente: o título decide, depois o domínio (se for de um projeto só); mais de um citado = ata dos dois, na ordem do título.
const projetos = [
  ['p1', 'Boa Noite Colchões'], ['p2', 'Nectar'], ['dux', 'Dux'], ['med', 'MedCare'], ['vista', 'Casa da Vista (Boa Vida Stays)'],
  ['inc', 'BOA VIDA INCORPORADORA LTDA'], ['morena', 'Casa Morena (BV Stays)'], ['g1', 'Igual'], ['g2', 'Igual'], ['duxpro', 'Dux Pro'], ['casa', 'Verta'],
].map(([id, company_name]) => ({ id, company_name }))
const bv = { 'bv.com.br': ['vista', 'inc', 'morena'], 'nomus.com.br': ['p1'] }
for (const [titulo, dominios, esperado] of [
  ['Alinhamento - Boa Noite Colchoes', [], ['p1']],
  ['FUP semanal', ['nomus.com.br'], ['p1']],
  ['Nectar x Verta', ['nomus.com.br'], ['p2']],
  ['Reunião de alinhamento - Dux e Medcare', ['x.com'], ['dux', 'med']],
  ['MedCare + Dux', [], ['med', 'dux']],
  ['Dux Pro <> Verta', [], ['duxpro']],
  ['Dux Pro e Dux', [], ['duxpro', 'dux']],
  ['Reunião Rev & Boa Vida', ['bv.com.br'], []],
  ['Reunião Casa da Vista', ['bv.com.br'], ['vista']],
  ['Boa Vida Incorporadora & Casa Morena', ['bv.com.br'], ['inc', 'morena']],
  ['Igual', [], []],
  ['Daily', ['x.com'], []],
  [null, ['nomus.com.br'], ['p1']],
  // a agência é um projeto, mas o nome dela no título não faz a reunião ser dela (só o título igual ao nome)
  ['FUP MKT: Nomus <> Verta', [], []],
  ['Verta', [], ['casa']],
]) assert.deepEqual(clientesDaReuniao({ dominios, titulo }, bv, projetos), esperado, titulo)

// Nome curto: os clientes e os títulos como o time escreve. Na dúvida, [] (alguém escolhe na tela).
const cadastro = [
  'Doutor Natã (NJR SAUDE)', 'Empório Kids e Teen', 'Medicalsys Healthtech', 'Única Distribuidora / Casa do Sindico', 'Agência Fábulla',
  'TUDO MED TECNOLOGIA SAUDE E BEM ESTAR LTDA', 'Tudo Móvel', 'BUZZLEAD TECNOLOGIA E MARKETING LTDA', 'ELEVE TECNOLOGIA LTDA', 'Bio Cosméticos',
  'Clínica Vital', 'Multichat360', 'WJK Travel ', 'Agil Ops', 'Complexo Agro Jurídico', 'Vitae Medical Concierge', 'Cical Honda', 'Nectar Crm',
  'Nomus ERP', 'Dr. Jorge Pinho', 'Dr. Eduardo Moura', 'Gym Clean', 'BOA VIDA INCORPORADORA LTDA', 'Casa da Vista (Boa Vida Stays)', 'Nacional Kart', 'Verta',
].map((n) => ({ id: n, company_name: n }))
for (const [titulo, nome] of [
  ['Estratégia: Dr. Natã Júnior <> Verta', 'Doutor Natã (NJR SAUDE)'], ['FUP MKT: Empório Kids <> Verta', 'Empório Kids e Teen'],
  ['RTE - Medicalsys <> Verta', 'Medicalsys Healthtech'], ['FUP Vendas: Grupo Única & Verta', 'Única Distribuidora / Casa do Sindico'],
  ['Reunião Rev & Fábulla', 'Agência Fábulla'], ['Reunião Tudomed & Verta', 'TUDO MED TECNOLOGIA SAUDE E BEM ESTAR LTDA'],
  ['Reunião comercial TUDO MED <> Verta', 'TUDO MED TECNOLOGIA SAUDE E BEM ESTAR LTDA'], ['Treinamento Comercial TudoMóvel', 'Tudo Móvel'],
  ['Reunião Buzzlead & Verta', 'BUZZLEAD TECNOLOGIA E MARKETING LTDA'], ['Reunião: Thiago (Eleve) e Eduardo (Verta)', 'ELEVE TECNOLOGIA LTDA'],
  ['Reunião Rev & Bio Cosméticos', 'Bio Cosméticos'], ['Reunião Rev & Vital', 'Clínica Vital'], ['Reunião Multichat & Rev', 'Multichat360'],
  ['Reunião comercial - Multichat360 & Verta', 'Multichat360'], ['Reunião semanal - WJK & Verta', 'WJK Travel '], ['KickOff: AgilOps e Verta', 'Agil Ops'],
  ['Kick-off l Complexo Agro e Verta', 'Complexo Agro Jurídico'], ['Meeting <> Vitae Medical <> Verta', 'Vitae Medical Concierge'],
  ['FUP: Cical <> Rev', 'Cical Honda'], ['Nectar <> Verta', 'Nectar Crm'], ['FUP MKT: Nomus <> Verta', 'Nomus ERP'],
  ['FUP MKT: Dr. Eduardo Moura <> Verta', 'Dr. Eduardo Moura'], ['HandOff: GymClean e Verta', 'Gym Clean'],
  // do time, do grupo de quatro projetos, ex-clientes e agenda pessoal
  ['1o1: Eduardo Moura e Mário'], ['Reunião Rev & Boa Vida'], ['FUP MKT: Nacional + Universo <> Verta'], ['FUP MKT - Niko Niko & Verta'],
  ['Reunião Damas & Verta - Clinica Vivantis'], ['Reunião Estratégica: Dra. Ana Paula e Verta'], ['Daily - Squad: Zero Churn'], ['Consulta Dr. Bruno Naves'],
  ['Analises dos Clientes de Assessoria'], ['Estudo'], ['VERTA: TUTORIA COMERCIAL - SEMANAL'],
]) assert.deepEqual(clientesDaReuniao({ dominios: [], titulo }, {}, cadastro, ['Eduardo Moura']), nome ? [nome] : [], titulo)

// De fora: pelo convite (agenda do Google não conta) ou por quem entrou (o time e o robô de notas não contam).
const deFora = (convidados, nomes) => Object.values(genteDeFora({ convidados, nomes, casa: ['rev.com'], membros }))
assert.deepEqual(deFora([], ['Matheus Martins', 'Natã Júnior']), [false, true])
assert.deepEqual(deFora(['a@rev.com', 'x@group.calendar.google.com'], ['Matheus Martins', 'Fireflies.ai Notetaker Mario']), [false, false])
assert.deepEqual(deFora(['ana@gmail.com'], ['ana@gmail.com']), [true, false])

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

// Grupo do cliente no Chat: o nome vale sobre o salvo; com gente de fora ou em dobro, nenhum.
const cands = [{ id: 'p1', company_name: 'Connu' }, { id: 'p2', company_name: 'Complexo Agro Jurídico' }]
const esp = (name, displayName, extra) => ({ name, displayName, ...extra })
assert.equal(grupoDoCliente('p1', [esp('s1', 'Verta x Connu'), esp('s2', 'Time')], {}, cands), 's1')
assert.equal(grupoDoCliente('p2', [esp('s3', 'Agro')], { s3: 'p2' }, cands), 's3')
assert.equal(grupoDoCliente('p2', [esp('s3', 'Complexo Agro')], {}, cands), 's3')
assert.equal(grupoDoCliente('p1', [esp('s1', 'Connu')], { s1: 'p2' }, cands), 's1')
assert.equal(grupoDoCliente('p2', [esp('s1', 'Connu')], { s1: 'p2' }, cands), null)
assert.equal(grupoDoCliente('p1', [esp('s1', 'Connu'), esp('s2', 'Time')], { s2: 'p1' }, cands), 's1')
assert.equal(grupoDoCliente('p1', [esp('s2', 'Time'), esp('s4', 'Geral')], { s2: 'p1', s4: 'p1' }, cands), null)
assert.equal(grupoDoCliente('p1', [esp('s1', 'Connu', { externalUserAllowed: true })], {}, cands), null)
assert.equal(grupoDoCliente('p1', [esp('s1', 'Connu'), esp('s2', 'Connu Tráfego')], {}, cands), null)
// O grupo escolhido na tela vale sobre o nome; sem o app nele, ou com gente de fora, nenhum.
assert.equal(grupoDoCliente('p1', [esp('s1', 'Connu'), esp('s2', 'Time')], {}, cands, [], 's2'), 's2')
assert.equal(grupoDoCliente('p1', [esp('s1', 'Connu')], {}, cands, [], 's2'), null)
assert.equal(grupoDoCliente('p1', [esp('s1', 'Connu'), esp('s2', 'Time', { externalUserAllowed: true })], {}, cands, [], 's2'), null)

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

// Anotações na íntegra: formato novo, clássico, dois documentos, nada gerado, e quem é de qual lado.
const { ataDasAnotacoes, semAnotacoes, SEPARADOR } = await import('../api/_ata_anotacoes.js')
const time = [{ id: 'v', name: 'Victor Zampieri', email: 'victor.zampieri@x' }, { id: 'a', name: 'André Tenório', email: 'andre.fontes@x' }, { id: 'c', name: 'Cliente', email: 'usuario@x' }]
const novo = `avalie a nova guia "Notas rápidas".\n\nReunião\n\ndez. 15, 2026\nAndré Fontes ana@cliente.com\n\nTítulo geral\n\nMétricas\n• Subiu: 10%.\n\nPróximas etapas\n• [Ana Souza] Gravar vídeo: da campanha amanhã.\n• [Victor Zampieri] Pausar campanha\n\nQuer ver mais? Ver tudo\nDica: x`
const n1 = ataDasAnotacoes(novo, time, () => 'i')
assert.equal(n1.template.resumo, 'Título geral\n\nMétricas\n• Subiu: 10%.')
assert.deepEqual(n1.passos.map((p) => [p.lado, p.title, p.owner, p.responsaveis, p.tarefa.descricao]), [
  ['cliente', 'Gravar vídeo', 'Ana Souza', [], 'Gravar vídeo: da campanha amanhã.'],
  ['agencia', 'Pausar campanha', 'Victor Zampieri', ['v'], undefined],
])
const classico = `📝 Observações\ndez. 9, 2026\nReunião\nconvidado André Fontes\nAnexos Reunião\n\nResumo\nFoco em leads.\n\nDecisões\nAlinhada\n• Pausar Lowfi\n\nPróximas etapas\n• [André Fontes, Victor Zampieri] Subir público: até sexta.\n• [The group] Revisar\n• [Victor Menezes] Mandar lista\n• [Cliente] Aprovar\n\nDetalhes\nStatus: ok.\n\nRevise as anotações do Gemini para checar.\nComo está a qualidade`
const c1 = ataDasAnotacoes(classico, time)
assert.equal(c1.template.resumo, 'Foco em leads.\n\nDetalhes\nStatus: ok.')
assert.equal(c1.template.decisoes, 'Alinhada\n• Pausar Lowfi')
assert.deepEqual(c1.passos.map((p) => [p.lado, p.owner, p.responsaveis]), [['agencia', 'André Tenório, Victor Zampieri', ['a', 'v']], ['agencia', '', []], ['cliente', 'Victor Menezes', []], ['cliente', 'Cliente', []]])
assert.equal(ataDasAnotacoes(novo + SEPARADOR + classico, time).passos.length, 6)
assert.ok(semAnotacoes('Observações\nnov. 13, 2026\nFUP\n\nResumo\nO resumo desta reunião não foi gerado porque não havia conversas.\n\nDetalhes\nOs detalhes desta reunião não foram gerados.'))
assert.ok(!semAnotacoes(novo) && !semAnotacoes(classico))

// Histórico: a Agenda só entra com documento do Meet e de quem organizou; gerar não usa IA nem avisa ninguém.
{
  const { listarHistorico, gerarHistorico } = await import('../api/_meet_varrer.js')
  const doc = (title) => ({ mimeType: 'application/vnd.google-apps.document', fileId: 'd1', fileUrl: 'u', title })
  const ev = (id, attachments, self = true) => ({ id, summary: 'Reunião Acme & Verta', organizer: { self }, start: { dateTime: '2026-05-01T13:00:00Z' }, end: { dateTime: '2026-05-01T14:00:00Z' }, attendees: [{ email: 'ana@acme.com' }, { email: 'victor.zampieri@x' }], attachments })
  const escritas = []
  let fila = []
  let doMeet = []
  const lotes = []
  globalThis.fetch = async (url, o = {}) => {
    const u = decodeURIComponent(String(url))
    if (u.includes('oauth2')) return Response.json({ access_token: 't', expires_in: 3600 })
    if (u.includes('/calendars/')) return Response.json({ items: [ev('1', [doc('Reunião - Anotações do Gemini')]), ev('2', [doc('Pauta')]), ev('3', [doc('Notes by Gemini')], false)] })
    if (u.includes('docs.googleapis')) return Response.json({ body: { content: novo.split('\n').map((l) => par(l)) } })
    if (u.includes('/v2/conferenceRecords?')) return Response.json({ conferenceRecords: doMeet })
    if (u.includes('googleapis.com') || u.includes('anthropic')) { assert.ok(!u.includes('anthropic') && !u.includes('chat.'), u); return Response.json({}) }
    if (o.method) { escritas.push([o.method, u.split('/rest/v1')[1], JSON.parse(o.body)]); return Response.json(u.includes('/meeting_minutes') ? [{ id: 'ata' }] : [{}]) }
    if (u.includes('/profiles')) return Response.json([{ ...time[0], google_chat_id: '1' }])
    if (u.includes('/projects_v2')) return Response.json(u.includes('id=in.') ? [{ id: u.match(/id=in\.\((\w+)/)[1], company_name: 'X' }] : [{ id: 'acme', company_name: 'Acme' }])
    if (u.includes('conferencia=in.')) {
      const nomes = u.match(/conferenceRecords\/\d+/g)
      lotes.push(nomes.length)
      return Response.json(nomes.map((conferencia) => ({ conferencia })))
    }
    return Response.json(u.includes('/meet_reunioes') ? fila : [])
  }
  assert.equal((await listarHistorico(365)).novas, 1)
  const registradas = escritas.find(([, c]) => c.startsWith('/meet_reunioes'))[2]
  assert.deepEqual(registradas.map((r) => r.conferencia), ['agenda/1'])
  fila = [{ ...registradas[0], id: 'r1' }]
  escritas.length = 0
  const r = await gerarHistorico()
  assert.deepEqual([r.atas, r.erros], [1, []])
  const ata = escritas.find(([, c]) => c.startsWith('/meeting_minutes'))[2]
  assert.deepEqual([ata.project_id, ata.ia.fonte, ata.next_actions.length, ata.participant_ids, ata.attendees], ['acme', 'anotacoes', 2, ['v'], ['ana@acme.com', 'Victor Zampieri']])

  // Cliente já conferido na linha vence o título.
  fila = [{ ...registradas[0], id: 'r1', project_id: 'outro' }]
  escritas.length = 0
  await gerarHistorico()
  assert.equal(escritas.find(([, c]) => c.startsWith('/meeting_minutes'))[2].project_id, 'outro')

  // Título cita o cliente, mas só gente da casa: não vira ata sozinha (apareceria no portal dele).
  fila = [{ ...registradas[0], id: 'r1', convidados: ['victor.zampieri@x'] }]
  escritas.length = 0
  assert.deepEqual((({ atas, sem_cliente, internas }) => [atas, sem_cliente, internas])(await gerarHistorico()), [0, 1, 0])
  assert.ok(!escritas.some(([, c]) => c.startsWith('/meeting_minutes')))
  assert.equal(escritas.at(-1)[2].status, 'sem_cliente')

  // Muitas reuniões no mês: confere as já vistas em lotes (a URL tem tamanho máximo) e não registra de novo.
  doMeet = Array.from({ length: 120 }, (_, i) => ({ name: `conferenceRecords/${i}`, startTime: '2026-05-01T13:00:00Z', endTime: '2026-05-01T14:00:00Z' }))
  escritas.length = 0
  assert.deepEqual((await listarHistorico(30)).erros, [])
  assert.deepEqual([lotes, escritas], [[50, 50, 20], []])
}

// Transferir no banco (simulado): transcrição e reunião vão junto; o domínio só muda se era mesmo deste cliente.
const chamadas = []
let outrasAtas = []
let aprendidos = [['errado.com', 'velho'], ['outro.com', 'terceiro']]
let jaTransferida = false
globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
  const [, caminho] = decodeURIComponent(String(url)).split('/rest/v1')
  if (method !== 'GET') chamadas.push([method, caminho, body && JSON.parse(body)])
  if (caminho.startsWith('/projects_v2')) return Response.json([{ id: 'velho', squad: null }, { id: 'novo', squad: null }])
  if (caminho.startsWith('/profiles')) return Response.json([{ id: 'a', name: 'A', email: 'a@verta.com.br' }])
  if (caminho.startsWith('/meeting_minutes') && method === 'GET') return Response.json(outrasAtas)
  if (caminho.startsWith('/meeting_minutes')) return Response.json(jaTransferida ? [] : [{ id: 'ata1', project_id: 'novo' }])
  if (caminho.startsWith('/meet_dominios') && method === 'GET') return Response.json(aprendidos.map(([dominio, project_id]) => ({ dominio, project_id })))
  if (caminho.startsWith('/meet_reunioes')) return Response.json([{ convidados: ['x@errado.com', 'y@outro.com', 'a@verta.com.br', 'z@gmail.com'] }])
  return Response.json([])
}
const sim = async () => true
const dominiosMexidos = () => chamadas.filter(([, c]) => c.startsWith('/meet_dominios')).map(([m, c, b]) => [m, b || c])
assert.equal((await transferirAta(antes, 'novo', null, sim)).project_id, 'novo')
assert.ok(chamadas[0][1].includes('project_id=eq.velho'))
assert.deepEqual(chamadas.find(([, c]) => c.startsWith('/meeting_transcricoes'))[2], { project_id: 'novo' })
const ensina = (...pares) => ['POST', pares.map(([dominio, project_id]) => ({ dominio, project_id }))]
const esquece = (id) => ['DELETE', `/meet_dominios?project_id=eq.${id}&dominio=eq.errado.com`]
assert.deepEqual(dominiosMexidos(), [ensina(['errado.com', 'novo']), esquece('velho')])
chamadas.length = 0
outrasAtas = [{ reunioes: [{ convidados: ['w@errado.com'] }] }] // o cliente antigo também usa o domínio: fica com os dois
await transferirAta(antes, 'novo', null, sim)
assert.deepEqual(dominiosMexidos(), [ensina(['errado.com', 'novo'])])
outrasAtas = []
chamadas.length = 0
aprendidos = [['errado.com', 'velho'], ['errado.com', 'novo'], ['errado.com', 'irmao']] // grupo do stakeholder: segue inteiro
await transferirAta(antes, 'novo', null, sim)
assert.deepEqual(dominiosMexidos(), [ensina(['outro.com', 'novo'])])

// Ata de mais de um projeto: marcar ensina o domínio para todos; desmarcar tira o que saiu.
aprendidos = [['errado.com', 'velho'], ['outro.com', 'terceiro']]
chamadas.length = 0
await ligarProjetos({ id: 'ata1', project_id: 'velho', outros_projetos: [] }, ['novo'], sim)
assert.deepEqual(chamadas[0].slice(0, 2), ['PATCH', '/meeting_minutes?id=eq.ata1&project_id=eq.velho'])
assert.deepEqual(chamadas[0][2].outros_projetos, ['novo'])
assert.deepEqual(dominiosMexidos(), [ensina(['errado.com', 'novo'])])
aprendidos.push(['errado.com', 'novo'])
chamadas.length = 0
await ligarProjetos({ id: 'ata1', project_id: 'velho', outros_projetos: ['novo'] }, [], sim)
assert.deepEqual(dominiosMexidos(), [esquece('novo')])
// Domínio de um cliente que a pessoa não gere não é mexido, nem ligando nem desligando.
for (const outros of [[], ['novo', 'irmao']]) {
  chamadas.length = 0
  await ligarProjetos({ id: 'ata1', project_id: 'velho', outros_projetos: ['novo'] }, outros, async (id) => id !== 'novo')
  assert.deepEqual(dominiosMexidos(), [])
}
// Transferir para um dos outros projetos: ele vira o principal e a lista escolhida em cada tarefa fica.
const varios = ataParaOutroCliente({ ...antes, outros_projetos: ['novo', 'irmao'] }, { projectId: 'novo', retrato: null })
assert.deepEqual([varios.project_id, varios.outros_projetos, varios.next_actions[0].tarefa.lista_id, varios.next_actions[0].tarefa.relacoes], ['novo', ['irmao'], 'l', undefined])
chamadas.length = 0
jaTransferida = true // outra pessoa transferiu antes: só a tentativa na ata, nada mais
assert.equal(await transferirAta(antes, 'novo', null, sim), null)
assert.equal(chamadas.length, 1)
