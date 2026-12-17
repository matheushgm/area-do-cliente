// Busca automática das reuniões do Meet (api/_meet_varrer.js) e a ata que sai delas.
//
// Google: a conta de serviço do GCHAT_SA_KEY age como cada pessoa do time (delegação para o domínio,
// aprovada no Admin Console só com ESCOPOS_MEET, que são de leitura). O Meet só lista as reuniões em
// que a pessoa é a organizadora, então a busca passa por cada uma. A transcrição sai pela Meet API por
// falante; ela some da API 30 dias depois da reunião.
//
// Cliente da reunião: os projetos citados no título do evento (mais de um = uma ata ligada a todos), senão
// o domínio do e-mail dos convidados (aprendido em meet_dominios quando alguém do time escolhe na tela).
// Domínio de vários projetos (o stakeholder tem mais de um) ou nada: se alguém de fora foi convidado ou entrou,
// vira `sem_cliente` (alguém escolhe na tela de atas); só gente da casa, `interna`. Título que cita o cliente numa
// conversa só do time também é `sem_cliente`: a ata apareceria no portal dele sem ninguém decidir.
//
// Partes puras no topo (testadas em scripts/ata_ia.check.mjs); o resto fala com o Google e o banco.
import { sb } from './_http.js'
import { tokenChat, credencialChat, dmDe, enviarMensagem, espacosDoApp } from './_gchat.js'
import { chaveNome, DA_CASA, MIN_CONTIDO } from './_gworkspace_acao.js'
import { gerarAta } from './_ata_ia.js'
import { ataDasAnotacoes, pessoaDoTime, semAnotacoes, SEPARADOR } from './_ata_anotacoes.js'
import { esc } from './_gworkspace_card.js'

export const ESCOPOS_MEET = [
  'https://www.googleapis.com/auth/meetings.space.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
]
// Anotações do Gemini ("Fazer anotações para mim"): a Meet API diz qual é o documento, o texto sai do
// Google Docs. O drive.meet.readonly não serve: o Drive responde 403 para esses documentos (testado em 15/12/2026).
// Escopo à parte, com token próprio: sem ele na delegação, a busca pelas transcrições segue funcionando.
export const ESCOPO_ANOTACOES = 'https://www.googleapis.com/auth/documents.readonly'
export const AVISO_ANOTACOES = '[Anotações do Gemini: a reunião não teve transcrição]'
const MEET = 'https://meet.googleapis.com/v2'
const AGENDA = 'https://www.googleapis.com/calendar/v3'
export const APP_URL = (process.env.APP_URL || 'https://app.revenuelab.com.br').replace(/\/$/, '')

export const DOMINIOS_GENERICOS = new Set([
  'gmail.com', 'googlemail.com', 'hotmail.com', 'outlook.com', 'live.com', 'yahoo.com', 'yahoo.com.br',
  'icloud.com', 'me.com', 'uol.com.br', 'bol.com.br', 'terra.com.br', 'msn.com', 'proton.me', 'protonmail.com',
  'resource.calendar.google.com', 'group.calendar.google.com',
])

const dominioDe = (email) => String(email || '').trim().toLowerCase().split('@')[1] || ''

/** Domínios dos convidados que não são da casa nem genéricos (sem repetir). */
export function dominiosExternos(emails, dominiosCasa) {
  const casa = new Set(dominiosCasa.map((d) => d.toLowerCase()))
  return [...new Set(emails.map(dominioDe).filter((d) => d && !casa.has(d) && !DOMINIOS_GENERICOS.has(d)))]
}

const ROBO = /notetaker|fireflies/i

/** Quem é de fora: `convidado` pelo e-mail (gmail conta, sala e agenda do Google não); `entrou` pelo nome na chamada. */
export function genteDeFora({ convidados, nomes, casa, membros }) {
  const daCasa = new Set(casa)
  return {
    convidado: convidados.map(dominioDe).some((d) => d && !daCasa.has(d) && !d.endsWith('calendar.google.com')),
    entrou: nomes.some((n) => !n.includes('@') && !ROBO.test(n) && !pessoaDoTime(n, membros)),
  }
}

// O título traz o nome curto: "Empório Kids" para "Empório Kids e Teen", "TudoMed" para "TUDO MED TECNOLOGIA SAUDE...".
// "Incorporadora" fica de fora de propósito: "Boa Vida" sozinho é o grupo de quatro projetos, e alguém escolhe.
// shortcut: lista de palavras genéricas, quando um cliente novo não for reconhecido some a palavra aqui
const ANTES = new Set(['dr', 'dra', 'doutor', 'doutora', 'clinica', 'agencia', 'grupo'])
const DEPOIS = new Set([
  'e', 'de', 'tecnologia', 'marketing', 'saude', 'bem', 'estar', 'crm', 'erp', 'healthtech', 'travel', 'honda',
  'juridico', 'distribuidora', 'medical', 'concierge', 'teen',
])

/** Formas pelas quais o projeto pode aparecer no título, já normalizadas: inteiro, sem parêntese e LTDA, curto e colado. */
function nomesDoProjeto(nome) {
  const limpo = String(nome || '').replace(/\(.*?\)/g, ' ').replace(/\bltda\b\.?/gi, ' ')
  const inteiros = [nome, limpo, ...limpo.split('/')].map(chaveNome)
  const curtos = inteiros.map((k) => {
    const p = k.split(' ')
    while (p.length > 1 && DEPOIS.has(p.at(-1))) p.pop()
    while (p.length > 1 && ANTES.has(p[0])) p.shift()
    return p.join(' ').replace(/([a-z]{4,}) ?\d+$/, '$1')
  })
  const todos = [...inteiros, ...curtos]
  return new Set([...todos, ...todos.map((k) => k.replaceAll(' ', ''))])
}

/**
 * Ids dos projetos citados no título, na ordem em que aparecem. Nome dentro de outro maior não conta duas vezes.
 * `time`: nomes do time, que não valem como nome curto (Eduardo Moura é do time e também é o Dr. Eduardo Moura).
 */
export function projetosNoTitulo(titulo, projetos, time = []) {
  const doTime = new Set(time.map(chaveNome))
  const alvo = chaveNome(titulo)
  const donos = new Map() // nome → ids que têm esse nome
  for (const p of projetos) {
    for (const k of nomesDoProjeto(p.company_name)) {
      if (!doTime.has(k) && k.length >= MIN_CONTIDO && (k === alvo || !DA_CASA.has(k))) donos.set(k, [...(donos.get(k) || []), p.id])
    }
  }
  let resto = ` ${alvo} `
  const achados = []
  for (const k of [...donos.keys()].sort((a, b) => b.length - a.length)) {
    const onde = resto.indexOf(` ${k} `)
    if (onde < 0) continue
    resto = resto.replaceAll(` ${k} `, ` ${'#'.repeat(k.length)} `) // mesmo tamanho: as posições seguem valendo
    if (donos.get(k).length === 1) achados.push([onde, donos.get(k)[0]]) // dois projetos com o mesmo nome: não chuta
  }
  return [...new Set(achados.sort((a, b) => a[0] - b[0]).map(([, id]) => id))]
}

/**
 * Projetos da reunião, o principal primeiro; [] = alguém escolhe na tela. O título decide; sem nenhum citado, vale o
 * domínio dos convidados, se ele for de um projeto só. mapa = { dominio: [projectId] }; projetos = [{ id, company_name }].
 */
export function clientesDaReuniao({ dominios, titulo }, mapa, projetos, time) {
  const citados = projetosNoTitulo(titulo, projetos, time)
  if (citados.length) return citados
  const doGrupo = [...new Set(dominios.flatMap((d) => mapa[d] || []))]
  return doGrupo.length === 1 ? doGrupo : []
}

/** Linhas de meet_dominios → { dominio: [projectId] }. */
export function mapaDeDominios(linhas) {
  const mapa = {}
  for (const d of linhas || []) (mapa[d.dominio] ||= []).push(d.project_id)
  return mapa
}

const mmss = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(s / 3600)
  const p = (n) => String(n).padStart(2, '0')
  return h ? `${h}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}`
}

/** Entradas da Meet API → "[mm:ss] Nome: texto", uma por linha. nomes = { participante: nome }. */
export function textoDaTranscricao(entradas, nomes, inicio) {
  const t0 = new Date(inicio).getTime()
  return entradas
    .filter((e) => String(e.text || '').trim())
    .map((e) => `[${mmss(new Date(e.startTime).getTime() - t0)}] ${nomes[e.participant] || '?'}: ${e.text.trim()}`)
    .join('\n')
}

/** Documento da Docs API → texto (parágrafos, listas com "• ", tabelas com " | "). Só a 1ª aba, que é a das anotações. */
export function textoDoDocumento(doc) {
  const trecho = (e) => e.textRun?.content ?? e.person?.personProperties?.name ?? e.richLink?.richLinkProperties?.title
    ?? e.dateElement?.dateElementProperties?.displayText ?? ''
  const bloco = (b) => {
    if (b.paragraph) {
      const texto = (b.paragraph.elements || []).map(trecho).join('').replace(/\v/g, '\n').trimEnd()
      return texto.trim() && b.paragraph.bullet ? `${'  '.repeat(b.paragraph.bullet.nestingLevel || 0)}• ${texto.trim()}` : texto
    }
    return (b.table?.tableRows || []).map((l) => (l.tableCells || [])
      .map((c) => (c.content || []).map(bloco).join(' ').trim()).filter(Boolean).join(' | ')).join('\n')
  }
  return (doc.body?.content || []).map(bloco).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Dia da reunião em São Paulo (AAAA-MM-DD). */
export const diaSP = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))

// ─── Google ───────────────────────────────────────────────────────────────────

export const tokenDe = (email) => tokenChat(credencialChat(), ESCOPOS_MEET, email)

async function google(token, url) {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) { const e = new Error(`Google ${r.status}: ${j.error?.message || ''}`); e.status = r.status; throw e }
  return j
}

async function todasAsPaginas(token, url, campo) {
  const out = []
  let pagina = ''
  do {
    const j = await google(token, `${url}${url.includes('?') ? '&' : '?'}pageSize=100${pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ''}`)
    out.push(...(j[campo] || []))
    pagina = j.nextPageToken || ''
  } while (pagina)
  return out
}

/** Reuniões que a pessoa organizou e que terminaram desde `desde` (ISO). */
export function reunioesEncerradas(token, desde) {
  const filtro = encodeURIComponent(`end_time>="${desde}"`)
  return todasAsPaginas(token, `${MEET}/conferenceRecords?filter=${filtro}`, 'conferenceRecords')
}

/** Código da reunião e o evento da Agenda dela: { codigo, titulo, convidados: [email] }. */
export async function detalhesDaReuniao(token, rec) {
  const space = await google(token, `${MEET}/${rec.space}`).catch(() => ({}))
  const codigo = space.meetingCode || null
  let evento = null
  if (codigo) {
    const de = new Date(new Date(rec.startTime).getTime() - 12 * 3600e3).toISOString()
    const ate = new Date(rec.endTime || Date.now()).toISOString()
    const q = `timeMin=${encodeURIComponent(de)}&timeMax=${encodeURIComponent(ate)}&singleEvents=true&maxResults=250`
    const ev = await google(token, `${AGENDA}/calendars/primary/events?${q}`).catch(() => ({ items: [] }))
    evento = (ev.items || []).find((e) => e.conferenceData?.conferenceId === codigo) || null
  }
  return {
    codigo,
    titulo: evento?.summary || null,
    convidados: (evento?.attendees || []).map((a) => a.email).filter(Boolean),
  }
}

// Anexos que o Meet põe no evento da Agenda. O título vem no idioma de quem organizou.
const ANEXO = [[/anotações do gemini|notes by gemini/i, 'anotacoes'], [/transcrição|transcript/i, 'transcricao']]
const DOCUMENTO = 'application/vnd.google-apps.document'

/**
 * Reuniões antigas, que a Meet API já esqueceu (ela guarda 30 dias): os eventos que a pessoa organizou entre `de` e
 * `ate` (ISO) com anotações ou transcrição anexadas. Devolve linhas para meet_reunioes; os documentos vão em `links`.
 */
export async function reunioesDaAgenda(token, de, ate) {
  const q = `timeMin=${encodeURIComponent(de)}&timeMax=${encodeURIComponent(ate)}&singleEvents=true&maxResults=250`
  const eventos = []
  let pagina = ''
  do {
    const j = await google(token, `${AGENDA}/calendars/primary/events?${q}${pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ''}`)
    eventos.push(...(j.items || []))
    pagina = j.nextPageToken || ''
  } while (pagina)
  return eventos.filter((e) => e.organizer?.self && e.start?.dateTime && e.end?.dateTime && new Date(e.end.dateTime) < new Date(ate)).map((e) => ({
    conferencia: `agenda/${e.id}`, codigo: e.conferenceData?.conferenceId || null, titulo: e.summary || null,
    inicio: e.start.dateTime, fim: e.end.dateTime, convidados: (e.attendees || []).map((a) => a.email).filter(Boolean),
    links: {
      gravacao: null,
      documentos: (e.attachments || []).filter((x) => x.mimeType === DOCUMENTO && x.fileId)
        .map((x) => ({ tipo: ANEXO.find(([re]) => re.test(x.title || ''))?.[1], id: x.fileId, url: x.fileUrl })).filter((x) => x.tipo),
    },
  })).filter((r) => r.links.documentos.length)
}

/** { recurso do participante: nome } */
export async function participantesDaReuniao(token, rec) {
  const participantes = await todasAsPaginas(token, `${MEET}/${rec.name}/participants`, 'participants')
  return Object.fromEntries(participantes.map((p) => [p.name,
    p.signedinUser?.displayName || p.anonymousUser?.displayName || p.phoneUser?.displayName || '?']))
}

/** { estado: 'pronta' | 'aguardando' | 'nenhuma', texto, nomes, documentos: [url] } da transcrição da reunião. */
export async function transcricaoDaReuniao(token, rec) {
  const transcricoes = await todasAsPaginas(token, `${MEET}/${rec.name}/transcripts`, 'transcripts')
  if (!transcricoes.length) return { estado: 'nenhuma' }
  // cada vez que alguém liga a transcrição sai um arquivo; só fica pronta quando todos estão
  if (transcricoes.some((t) => t.state !== 'FILE_GENERATED')) return { estado: 'aguardando' }
  const nomes = await participantesDaReuniao(token, rec)
  const entradas = []
  for (const t of transcricoes) entradas.push(...await todasAsPaginas(token, `${MEET}/${t.name}/entries`, 'transcriptEntries'))
  entradas.sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)))
  const texto = textoDaTranscricao(entradas, nomes, rec.startTime)
  const documentos = transcricoes.map((x) => x.docsDestination?.exportUri).filter(Boolean)
  // ligada e sem fala nenhuma: vale como se não houvesse
  return texto ? { estado: 'pronta', texto, documentos, nomes: [...new Set(Object.values(nomes))] } : { estado: 'nenhuma' }
}

/** { estado, urls } das gravações da reunião. */
export async function gravacoesDaReuniao(token, rec) {
  const gravacoes = await todasAsPaginas(token, `${MEET}/${rec.name}/recordings`, 'recordings')
  return {
    estado: !gravacoes.length ? 'nenhuma' : gravacoes.some((g) => g.state !== 'FILE_GENERATED') ? 'aguardando' : 'pronta',
    urls: gravacoes.map((g) => g.driveDestination?.exportUri).filter(Boolean),
  }
}

/** { estado: 'pronta' | 'aguardando' | 'nenhuma', documentos: [{ id, url }] } das anotações do Gemini. */
export async function anotacoesDaReuniao(token, rec) {
  const notas = await todasAsPaginas(token, `${MEET}/${rec.name}/smartNotes`, 'smartNotes')
  if (!notas.length) return { estado: 'nenhuma', documentos: [] }
  if (notas.some((n) => n.state !== 'FILE_GENERATED')) return { estado: 'aguardando', documentos: [] }
  const documentos = notas.filter((n) => n.docsDestination?.document)
    .map(({ docsDestination: d }) => ({ id: d.document, url: d.exportUri || `https://docs.google.com/document/d/${d.document}/view` }))
  return { estado: documentos.length ? 'pronta' : 'nenhuma', documentos }
}

/** Texto dos documentos das anotações, lido como quem organizou a reunião. Erro sai com `status`. */
export async function textoDasAnotacoes(email, ids) {
  const token = await tokenChat(credencialChat(), [ESCOPO_ANOTACOES], email)
  const docs = []
  for (const id of ids) docs.push(await google(token, `https://docs.googleapis.com/v1/documents/${encodeURIComponent(id)}`))
  // reunião em dois idiomas sai em dois documentos com o mesmo conteúdo: fica o português
  const pt = docs.filter((d) => /\((português|portuguese)\)\s*$/i.test(d.title || ''))
  return (pt.length ? pt : docs).map(textoDoDocumento).filter((x) => x && !semAnotacoes(x)).join(SEPARADOR)
}

// ─── Ata ──────────────────────────────────────────────────────────────────────

const enc = encodeURIComponent

/** Squad do cliente ({ members, department_assignments }) ou null. */
export async function squadPorId(id) {
  if (!id) return null
  const { data } = await sb(`/squads?id=eq.${enc(id)}&select=id,members,department_assignments&limit=1`)
  return data?.[0] || null
}

export async function perfisAtivos() {
  const { data } = await sb('/profiles?disabled=eq.false&select=id,name,email,google_chat_id,idioma')
  return Array.isArray(data) ? data : []
}

/**
 * Gera a ata da reunião `reuniao` (linha de meet_reunioes, com `transcricao`) para os
 * projetos `ids` (o 1º é o principal), grava a transcrição e marca a reunião como `ata`. Devolve a ata criada.
 * `avisar`: avisa no grupo do cliente no Chat (a busca automática avisa; quem escolhe na tela, não).
 */
export async function criarAtaDaReuniao(reuniao, ids, { avisar = true, nomes = [] } = {}) {
  const [projectId, ...outros] = ids
  const { data: achados } = await sb(`/projects_v2?id=in.(${ids.map(enc).join(',')})&select=id,company_name,squad,gchat_espaco`)
  const daAta = ids.map((id) => achados?.find((p) => p.id === id))
  if (!daAta.length || daAta.includes(undefined)) throw new Error('projeto não encontrado')
  const projeto = { ...daAta[0], company_name: daAta.map((p) => p.company_name).join(' + ') }
  const membros = await perfisAtivos()
  const squad = await squadPorId(projeto.squad)
  const data = diaSP(reuniao.inicio)
  // com anotações do Gemini a ata é elas na íntegra, texto e atividades; a IA só entra quando há apenas transcrição
  const r = reuniao.anotacoes
    ? { ok: true, modelo: 'gemini', ata: ataDasAnotacoes(reuniao.anotacoes, membros) }
    : await gerarAta({ transcricao: reuniao.transcricao, cliente: projeto.company_name, data, membros, squad })
  if (!r.ok) throw new Error(`IA: ${r.codigo}`)

  const presentes = [...new Set(nomes.map((n) => pessoaDoTime(n, membros)).filter(Boolean))]
  const { data: criadas, ok } = await sb('/meeting_minutes', {
    method: 'POST',
    body: JSON.stringify({
      project_id: projectId,
      outros_projetos: outros,
      title: r.ata.titulo || reuniao.titulo || 'Reunião',
      meeting_date: data,
      attendees: nomes.map((n) => (n.includes('@') && pessoaDoTime(n, membros)?.name) || n),
      participant_ids: presentes.map((m) => m.id),
      template: r.ata.template,
      next_actions: r.ata.passos,
      origem: 'meet',
      recording_url: reuniao.links?.gravacao || null,
      ia: { documentos: reuniao.links?.documentos || [], modelo: r.modelo, gerada_em: new Date().toISOString(), mudancas: r.ata.mudancas, reuniao_id: reuniao.id, fonte: reuniao.anotacoes ? 'anotacoes' : 'transcricao' },
      created_by: reuniao.organizador_id || null,
    }),
  })
  const ata = Array.isArray(criadas) ? criadas[0] : null
  if (!ok || !ata) throw new Error(`gravar ata: ${JSON.stringify(criadas).slice(0, 200)}`)
  await sb('/meeting_transcricoes', { method: 'POST', prefer: 'return=minimal', body: JSON.stringify({ minute_id: ata.id, project_id: projectId, texto: reuniao.transcricao, anotacoes: reuniao.anotacoes || null, fonte: 'meet' }) })
  await sb(`/meet_reunioes?id=eq.${enc(reuniao.id)}`, {
    method: 'PATCH', prefer: 'return=minimal',
    body: JSON.stringify({ status: 'ata', project_id: projectId, minute_id: ata.id, transcricao: null, anotacoes: null, links: null, erro: null, updated_at: new Date().toISOString() }),
  })
  if (avisar) await avisarAta({ ata, projeto, daAta, squad, reuniao, membros, mudancas: r.ata.mudancas }).catch((e) => console.warn('[meet] aviso:', e.message))
  return ata
}

/** Quem recebe quando o cliente não tem grupo: Account Manager do squad; sem AM, quem organizou a reunião. */
function quemRevisa(squad, reuniao, membros) {
  const ids = (squad?.members || []).filter((m) => m?.role === 'Account Manager').map((m) => m.profile_id)
  const ams = membros.filter((m) => ids.includes(m.id) && m.google_chat_id)
  if (ams.length) return ams
  const org = membros.find((m) => m.id === reuniao.organizador_id && m.google_chat_id)
  return org ? [org] : []
}

const TEXTOS = {
  pt: {
    cabecalho: 'Ata pronta para revisar', passos: (n) => `${n} próximo${n === 1 ? '' : 's'} passo${n === 1 ? '' : 's'}`,
    mudancas: 'Conferir no cadastro', revisar: 'Revisar a ata', aviso: 'Gerada pela IA a partir da reunião no Meet. Confira os textos e aprove as tarefas. Se o cliente tem as atas liberadas no portal, ele já consegue ver.',
  },
  en: {
    cabecalho: 'Meeting minutes ready to review', passos: (n) => `${n} next step${n === 1 ? '' : 's'}`,
    mudancas: 'Check in the client record', revisar: 'Review the minutes', aviso: 'Written by AI from the Meet meeting. Check the text and approve the tasks. If the client has minutes enabled in the portal, they can already see it.',
  },
}

// O textParagraph do Chat aceita HTML: o que a IA escreveu (a partir da fala dos convidados) vai escapado.
export function cardDaAta({ ata, projeto, mudancas, idioma = 'pt' }) {
  const tx = TEXTOS[idioma] || TEXTOS.pt
  const link = `${APP_URL}/cliente/${projeto.id}/atas?ata=${ata.id}`
  const passos = (ata.next_actions || []).map((p) => `• ${p.title}${p.owner ? ` (${p.owner})` : ''}${p.due_date ? `, ${p.due_date.split('-').reverse().join('/')}` : ''}`)
  const secoes = [
    { widgets: [{ textParagraph: { text: esc(ata.template?.resumo) } }] },
    passos.length ? { header: tx.passos(passos.length), widgets: [{ textParagraph: { text: esc(passos.slice(0, 10).join('\n')) } }] } : null,
    mudancas.length ? { header: tx.mudancas, widgets: [{ textParagraph: { text: esc(mudancas.map((m) => `• ${m}`).join('\n')) } }] } : null,
    { widgets: [
      { textParagraph: { text: `<i>${tx.aviso}</i>` } },
      { buttonList: { buttons: [{ text: tx.revisar, onClick: { openLink: { url: link } } }] } },
    ] },
  ].filter(Boolean)
  return {
    cardsV2: [{ cardId: `ata-${ata.id}`, card: { header: { title: tx.cabecalho, subtitle: `${projeto.company_name} · ${ata.title}` }, sections: secoes } }],
  }
}

/**
 * Grupo do cliente no Chat (`spaces/…`) ou null. `vinculado` = o escolhido em Cliente › Links (projects_v2.gchat_espaco):
 * havendo um, só ele vale. Sem vínculo, o nome do grupo, pela mesma regra do título da reunião; sem nenhum,
 * `salvos` = { espaco: projectId } do formulário "Criar tarefa", menos grupo com nome de outro cliente (uma tarefa criada no
 * grupo errado não pode desviar as atas). Grupo que aceita gente de fora não serve (o card traz o que conferir no
 * cadastro, que é interno); dois grupos = null.
 */
export function grupoDoCliente(projectId, espacos, salvos, projetos, time = [], vinculado = null) {
  const semGenteDeFora = espacos.filter((e) => e.externalUserAllowed !== true)
  if (vinculado) return semGenteDeFora.some((e) => e.name === vinculado) ? vinculado : null
  const internos = semGenteDeFora
    .map((e) => ({ nome: e.name, citados: projetosNoTitulo(e.displayName, projetos, time) }))
  const peloNome = internos.filter((e) => e.citados.includes(projectId))
  const achados = peloNome.length ? peloNome : internos.filter((e) => !e.citados.length && salvos[e.nome] === projectId)
  return achados.length === 1 ? achados[0].nome : null
}

/** O que `grupoDoCliente` precisa: os grupos em que o app está, os clientes ativos e os grupos do "Criar tarefa". */
export async function gruposDoChat(token) {
  const [espacos, { data: projetos }, { data: linhas }] = await Promise.all([
    espacosDoApp(token),
    sb('/projects_v2?select=id,company_name&churn_date=is.null'),
    sb('/gworkspace_espacos?select=espaco,pasta:tarefas_pastas(project_id)'),
  ])
  return { espacos, projetos: projetos || [], salvos: Object.fromEntries((linhas || []).map((l) => [l.espaco, l.pasta?.project_id])) }
}

/** Card da ata no grupo de cada projeto dela; sem grupo nenhum (ou se o envio falhar), mensagem direta a quem revisa. */
async function avisarAta({ ata, projeto, daAta, squad, reuniao, membros, mudancas }) {
  const token = await tokenChat()
  const fio = `ata-${ata.id}`
  try {
    const { espacos, projetos, salvos } = await gruposDoChat(token)
    const grupos = new Map() // grupo → projeto do link, um card por grupo
    for (const p of daAta) {
      const grupo = grupoDoCliente(p.id, espacos, salvos, projetos, membros.map((m) => m.name), p.gchat_espaco)
      if (!grupo) console.warn('[meet] sem grupo interno único no Chat:', p.id)
      else if (!grupos.has(grupo)) grupos.set(grupo, p.id)
    }
    for (const [grupo, id] of grupos) await enviarMensagem(token, grupo, cardDaAta({ ata, projeto: { ...projeto, id }, mudancas }), fio)
    if (grupos.size) return
  } catch (e) { console.warn('[meet] aviso no grupo:', projeto.id, e.message) }
  for (const p of quemRevisa(squad, reuniao, membros)) {
    const dm = await dmDe(token, p.google_chat_id)
    if (dm) await enviarMensagem(token, dm, cardDaAta({ ata, projeto, mudancas, idioma: p.idioma === 'en' ? 'en' : 'pt' }), fio)
  }
}
