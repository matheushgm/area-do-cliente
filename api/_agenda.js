// Reuniões do Google Agenda de cada pessoa do time → agenda_reunioes (migration 186) e tarefas na Lista pessoal
// (migration 188). Usado por api/agenda.js.
//
// Google: a conta de serviço do GCHAT_SA_KEY age como cada pessoa (delegação para o domínio, a mesma da busca do
// Meet, api/_meet.js: tokenDe pede ESCOPOS_MEET, que já tem o calendar.events.readonly aprovado no Admin Console).
// Janela: de hoje 00:00 até o fim do 7º dia seguinte, em São Paulo. Cada leitura regrava a janela da pessoa:
// o que sumiu da agenda (apagado, recusado, movido para fora) é apagado daqui.
//
// Partes puras no topo (testadas em scripts/agenda.check.mjs); o resto fala com o Google e o banco.
import { sb } from './_http.js'
import { perfisAtivos, tokenDe } from './_meet.js'

export const DIAS_JANELA = 7
const AGENDA = 'https://www.googleapis.com/calendar/v3'
const TZ = 'America/Sao_Paulo'
// Tipos de evento do Google que não são reunião: local de trabalho, fora do escritório, tempo de foco, aniversário.
const NAO_REUNIAO = new Set(['workingLocation', 'outOfOffice', 'focusTime', 'birthday'])

/** Dia de São Paulo (AAAA-MM-DD) de um instante. */
export const diaSP = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d))

/** Instante (ISO) da meia-noite de São Paulo do dia AAAA-MM-DD. São Paulo não tem horário de verão desde 2019: -03:00. */
export const meiaNoiteSP = (dia) => new Date(`${dia}T00:00:00-03:00`).toISOString()

/** { de, ate, dias } da janela que começa em `agora`: hoje e os próximos DIAS_JANELA dias. */
export function janela(agora = new Date(), dias = DIAS_JANELA) {
  const hoje = diaSP(agora)
  const fim = new Date(new Date(`${hoje}T12:00:00-03:00`).getTime() + (dias + 1) * 86400e3)
  return { de: meiaNoiteSP(hoje), ate: meiaNoiteSP(diaSP(fim)), hoje }
}

const dominio = (email) => String(email || '').trim().toLowerCase().split('@')[1] || ''

/** Link da chamada: o do Meet, ou o primeiro ponto de entrada de vídeo (Zoom, Teams pelo complemento). */
function linkDaChamada(e) {
  if (e.hangoutLink) return e.hangoutLink
  const video = (e.conferenceData?.entryPoints || []).find((p) => p.entryPointType === 'video' && p.uri)
  return video?.uri || null
}

/**
 * Evento do Google → linha de agenda_reunioes, ou null quando não entra: cancelado, dia inteiro, tipo que não é
 * reunião ou recusado pela pessoa. Particular/confidencial entra sem título, local nem links (o time vê "Ocupado").
 * `casa` = domínios da empresa (convidado de fora acende `externo`).
 */
export function reuniaoDoEvento(e, { profileId, casa = [] }) {
  if (!e || e.status === 'cancelled') return null
  if (!e.start?.dateTime || !e.end?.dateTime) return null
  if (NAO_REUNIAO.has(e.eventType)) return null
  const eu = (e.attendees || []).find((a) => a.self)
  if (eu?.responseStatus === 'declined') return null

  const privado = e.visibility === 'private' || e.visibility === 'confidential'
  const daCasa = new Set(casa.map((d) => d.toLowerCase()))
  const outros = (e.attendees || []).filter((a) => !a.self && !a.resource)
  const externo = outros.some((a) => {
    const d = dominio(a.email)
    return d && !daCasa.has(d) && !d.endsWith('calendar.google.com')
  })
  return {
    id: `${profileId}:${e.id}`,
    profile_id: profileId,
    evento_id: e.id,
    dia: diaSP(e.start.dateTime),
    inicio: new Date(e.start.dateTime).toISOString(),
    fim: new Date(e.end.dateTime).toISOString(),
    titulo: privado ? null : (String(e.summary || '').trim() || null),
    privado,
    link_meet: privado ? null : linkDaChamada(e),
    link_evento: privado ? null : (e.htmlLink || null),
    local: privado ? null : (String(e.location || '').trim() || null),
    organizador: e.organizer?.email || null,
    sou_organizador: !!e.organizer?.self,
    resposta: eu?.responseStatus || (e.organizer?.self ? 'accepted' : null),
    convidados: outros.length,
    externo: privado ? false : externo,
  }
}

// ─── Google e banco ───────────────────────────────────────────────────────────

const CAMPOS = 'items(id,status,summary,visibility,eventType,start,end,attendees(email,self,resource,responseStatus),organizer(email,self),hangoutLink,conferenceData(entryPoints(entryPointType,uri)),htmlLink,location),nextPageToken'

async function eventosDe(token, de, ate) {
  const out = []
  let pagina = ''
  do {
    const q = new URLSearchParams({ timeMin: de, timeMax: ate, singleEvents: 'true', orderBy: 'startTime', maxResults: '250', fields: CAMPOS })
    if (pagina) q.set('pageToken', pagina)
    const r = await fetch(`${AGENDA}/calendars/primary/events?${q}`, { headers: { Authorization: `Bearer ${token}` } })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) { const e = new Error(`Agenda ${r.status}: ${j.error?.message || ''}`); e.status = r.status; throw e }
    out.push(...(j.items || []))
    pagina = j.nextPageToken || ''
  } while (pagina)
  return out
}

/**
 * Reuniões da janela → tarefas na Lista pessoal da pessoa (migration 188, agenda_tarefas_sincronizar): cria, acompanha
 * a reunião que mudou, arquiva a que sumiu e conclui a que acabou. Só roda depois de uma leitura boa. Falha aqui não
 * derruba a leitura da agenda: fica no log e tenta de novo na próxima.
 */
async function tarefasDasReunioes(p, { de, ate }) {
  try {
    const r = await sb('/rpc/agenda_tarefas_sincronizar', { method: 'POST', body: JSON.stringify({ p_profile: p.id, p_de: de, p_ate: ate }) })
    if (!r.ok) throw new Error(`rpc ${r.status}`)
    return r.data
  } catch (e) {
    console.error('[agenda] tarefas', p.name, e.message || e)
    return { erro: String(e.message || e).slice(0, 200) }
  }
}

/** Lê a agenda de uma pessoa e regrava a janela dela. Devolve { id, nome, ok, eventos, erro }. */
async function lerPessoa(p, { de, ate, casa }) {
  const agora = new Date().toISOString()
  try {
    const eventos = await eventosDe(await tokenDe(p.email), de, ate)
    const linhas = eventos.map((e) => reuniaoDoEvento(e, { profileId: p.id, casa })).filter(Boolean)
      .map((l) => ({ ...l, atualizado_em: agora }))
    if (linhas.length) {
      const r = await sb('/agenda_reunioes?on_conflict=id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: JSON.stringify(linhas) })
      if (!r.ok) throw new Error(`gravar: ${r.status}`)
    }
    // o que não veio nesta leitura (apagado, recusado, mudou de dia) sai da janela
    const fora = linhas.length ? `&id=not.in.(${linhas.map((l) => `"${l.id.replace(/"/g, '')}"`).join(',')})` : ''
    await sb(`/agenda_reunioes?profile_id=eq.${p.id}&inicio=gte.${encodeURIComponent(de)}&inicio=lt.${encodeURIComponent(ate)}${fora}`, { method: 'DELETE', prefer: 'return=minimal' })
    await sb('/agenda_sync?on_conflict=profile_id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: JSON.stringify([{ profile_id: p.id, lido_em: agora, ok: true, erro: null, eventos: linhas.length }]) })
    const tarefas = await tarefasDasReunioes(p, { de, ate })
    return { id: p.id, nome: p.name, ok: true, eventos: linhas.length, tarefas }
  } catch (e) {
    // a leitura anterior continua na tela; o erro fica registrado para o aviso
    const erro = String(e.message || e).slice(0, 300)
    await sb('/agenda_sync?on_conflict=profile_id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: JSON.stringify([{ profile_id: p.id, lido_em: agora, ok: false, erro }]) }).catch(() => {})
    return { id: p.id, nome: p.name, ok: false, erro }
  }
}

/** Quem tem agenda para ler: perfil ativo, com conta do Google Workspace (google_chat_id) e e-mail. */
export async function pessoasComAgenda() {
  return (await perfisAtivos()).filter((p) => p.google_chat_id && p.email)
}

/**
 * Lê a agenda das pessoas (todas, ou só `ids`) em paralelo. `desde` (ms): pula quem foi lido há menos que isso
 * (a tela pede ao abrir; o cron passa 0). Devolve { lidas, puladas, pessoas: [...] }.
 */
export async function sincronizarAgendas({ ids = null, desde = 0 } = {}) {
  const todas = await pessoasComAgenda()
  const casa = [...new Set(todas.map((p) => dominio(p.email)).filter(Boolean))]
  let alvo = ids ? todas.filter((p) => ids.includes(p.id)) : todas
  let puladas = 0
  if (desde > 0 && alvo.length) {
    const { data } = await sb(`/agenda_sync?profile_id=in.(${alvo.map((p) => p.id).join(',')})&select=profile_id,lido_em,ok`, { prefer: null })
    const recente = new Map((Array.isArray(data) ? data : []).filter((s) => s.ok && s.lido_em && Date.now() - new Date(s.lido_em).getTime() < desde).map((s) => [s.profile_id, true]))
    const antes = alvo.length
    alvo = alvo.filter((p) => !recente.has(p.id))
    puladas = antes - alvo.length
  }
  const { de, ate } = janela()
  const pessoas = await Promise.all(alvo.map((p) => lerPessoa(p, { de, ate, casa })))
  // reunião de dias que já passaram não serve mais à tela
  await sb(`/agenda_reunioes?dia=lt.${diaSP(Date.now() - 86400e3)}`, { method: 'DELETE', prefer: 'return=minimal' }).catch(() => {})
  return { lidas: pessoas.length, puladas, pessoas }
}
