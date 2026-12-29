// POST /api/ata-ia (JWT do time). Ata de reunião pela IA (api/_ata_ia.js) e as reuniões do Meet que a
// busca automática não soube de qual cliente eram (api/_meet.js, api/_meet_varrer.js).
//
//   { action: 'gerar', projectId, transcricao, data? }  → { ata: { titulo, template, passos, mudancas }, modelo }
//        só devolve; quem grava é o editor da ata, junto com a transcrição (meeting_transcricoes)
//   { action: 'pendentes' }                              → { reunioes: [...] } (as que a pessoa organizou; admin vê todas;
//        `grupo` = [{ id, nome }] quando o domínio do convidado é de mais de um projeto)
//   { action: 'vincular', projectId, outros?, reuniaoId } → { ata }  (cria a ata e aprende os domínios; outros = mais projetos)
//   { action: 'ignorar', reuniaoId }                     → { ok }   (some da lista: vira `interna`)
//   { action: 'clientes' }                               → { clientes: [{ id, companyName }] } (os ativos, para escolher o destino)
//   { action: 'transferir', projectId, minuteId, retrato? } → { ata } (projectId = cliente novo; api/_ata_transferir.js)
//   { action: 'projetos', minuteId, outros }             → { ata } (os outros projetos da ata, além do principal)
//
// GET /api/ata-ia (Authorization: Bearer <CRON_SECRET>): a busca do Meet, chamada pelo pg_cron (migration 177).
//   ?historico=listar[&dias=365] registra as reuniões antigas; ?historico=gerar faz as atas delas, sem avisar ninguém.
//
// Node com 300 s: a IA leva de 20 s a 1 min numa reunião de uma hora.
import { createClient } from '@supabase/supabase-js'
import { json, msg, idiomaDe, getUser, sb } from './_http.js'
import { enviarNotificacoesChat } from './_notificacoes_chat.js'
import { podeGerirProjeto } from './_portal_auth.js'
import { gerarAta, TRANSCRICAO_MIN } from './_ata_ia.js'
import { varrerMeet, listarHistorico, gerarHistorico } from './_meet_varrer.js'
import { transferirAta, ligarProjetos, ajustarDominios } from './_ata_transferir.js'
import { criarAtaDaReuniao, perfisAtivos, squadPorId, dominiosExternos, mapaDeDominios } from './_meet.js'

export const config = { maxDuration: 300 }

const uuid = (v) => /^[0-9a-f-]{36}$/i.test(String(v || ''))
const enc = encodeURIComponent
const erro = (mensagem, status) => json({ error: mensagem }, status)

// Lista de ids de projeto do corpo, sem repetir e sem o principal; null se vier algo errado.
const MAX_OUTROS = 10
function idsDe(v, principal) {
  if (!Array.isArray(v) || v.length > MAX_OUTROS || !v.every(uuid)) return null
  return [...new Set(v.map((id) => id.toLowerCase()))].filter((id) => id !== principal)
}
const todosAtivos = async (ids) => {
  if (!ids.length) return true
  const { data } = await sb(`/projects_v2?id=in.(${ids.map(enc).join(',')})&churn_date=is.null&select=id`)
  return data?.length === ids.length
}

// Quem gere qualquer um dos projetos da ata (a mesma regra da RLS, migration 179).
async function acessoAta(user, ata) {
  for (const id of [ata.project_id, ...(ata.outros_projetos || [])]) if (await podeGerirProjeto(user, id)) return true
  return false
}

export async function GET(req) {
  const segredo = String(process.env.CRON_SECRET || '').trim().replace(/\\n$/, '')
  const token = String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!segredo || token !== segredo) return erro('Não autorizado.', 401)
  try {
    const q = new URL(req.url, 'http://x').searchParams
    const historico = q.get('historico')
    // Este GET roda a cada 10 min: aproveita para esvaziar a fila de avisos do Google Chat. Falha aqui não para a busca.
    if (!historico) {
      const cliente = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
      const avisos = await enviarNotificacoesChat(cliente).catch((e) => ({ erro: e.message }))
      if (avisos.enviadas || avisos.erro) console.log('[avisos-chat]', JSON.stringify(avisos))
    }
    const resumo = historico === 'listar' ? await listarHistorico(Math.min(Number(q.get('dias')) || 30, 400))
      : historico === 'gerar' ? await gerarHistorico()
        : await varrerMeet()
    console.log('[meet-varrer]', JSON.stringify(resumo))
    return json({ ok: true, ...resumo })
  } catch (e) {
    console.error('[meet-varrer]', e)
    return erro(e.message, 500)
  }
}

export async function POST(req) {
  const auth = await getUser(req)
  if (!auth.ok) return erro(auth.message, 401)
  let body
  try { body = await req.json() } catch { return erro(msg(req, { pt: 'JSON inválido.', en: 'Invalid JSON.' }), 400) }
  const { action, projectId, reuniaoId } = body || {}
  const inativo = () => erro(msg(req, { pt: 'Esse cliente não está mais ativo.', en: 'That client is no longer active.' }), 400)
  const semAcesso = () => erro(msg(req, { pt: 'Sem acesso a este cliente.', en: "You don't have access to this client." }), 403)
  // Reunião sem cliente tem a transcrição de uma conversa de que nem todo o time participou: só quem
  // organizou (ou admin) vê na lista, liga a um cliente ou descarta.
  const admin = auth.user?.app_metadata?.role === 'admin'
  const gere = (id) => podeGerirProjeto(auth.user, id)

  if (action === 'gerar') {
    if (!uuid(projectId)) return erro('projectId', 400)
    if (!(await podeGerirProjeto(auth.user, projectId))) return semAcesso()
    const transcricao = String(body.transcricao || '').trim()
    if (transcricao.length < TRANSCRICAO_MIN) return erro(msg(req, { pt: 'Transcrição curta demais.', en: 'The transcript is too short.' }), 400)
    const { data: proj } = await sb(`/projects_v2?id=eq.${enc(projectId)}&select=company_name,squad&limit=1`)
    const data = /^\d{4}-\d{2}-\d{2}$/.test(body.data || '') ? body.data : null
    const r = await gerarAta({ transcricao, cliente: proj?.[0]?.company_name, data, membros: await perfisAtivos(), squad: await squadPorId(proj?.[0]?.squad), idioma: idiomaDe(req) })
    if (!r.ok) return json({ error: r.codigo, codigo: r.codigo }, 502)
    return json({ ata: r.ata, modelo: r.modelo })
  }

  // Todos os clientes, não só os do squad: a RLS de projects_v2 esconderia os outros.
  if (action === 'clientes') {
    const { data, ok } = await sb('/projects_v2?churn_date=is.null&select=id,companyName:company_name&order=company_name')
    if (!ok) return erro(msg(req, { pt: 'Não deu para carregar os clientes.', en: "Couldn't load the clients." }), 502)
    return json({ clientes: data.filter((p) => p.companyName) })
  }

  // Como na transferência: basta acesso à ata, porque o outro projeto do stakeholder pode ser de outro squad.
  if (action === 'projetos') {
    if (!uuid(body.minuteId)) return erro('minuteId', 400)
    const { data: atas } = await sb(`/meeting_minutes?id=eq.${enc(body.minuteId)}&select=id,project_id,outros_projetos&limit=1`)
    const ata = atas?.[0]
    if (!ata || !(await acessoAta(auth.user, ata))) return semAcesso()
    const outros = idsDe(body.outros, ata.project_id)
    if (!outros) return erro('outros', 400)
    // projeto que já estava na ata e saiu da base continua podendo ficar
    if (!(await todosAtivos(outros.filter((id) => !ata.outros_projetos.includes(id))))) return inativo()
    try {
      const nova = await ligarProjetos(ata, outros, gere)
      return nova ? json({ ata: nova }) : erro(msg(req, { pt: 'Essa ata mudou de cliente. Recarregue a página.', en: 'These minutes were moved to another client. Reload the page.' }), 409)
    } catch (e) {
      console.error('[ata-ia] projetos', e)
      return erro(msg(req, { pt: 'Não deu para gravar os projetos da ata. Tente de novo.', en: "Couldn't save the projects of these minutes. Try again." }), 502)
    }
  }

  if (action === 'transferir') {
    const { minuteId, retrato } = body
    if (!uuid(minuteId) || !uuid(projectId)) return erro('minuteId, projectId', 400)
    const { data: atas } = await sb(`/meeting_minutes?id=eq.${enc(minuteId)}&select=id,project_id,outros_projetos,template,next_actions&limit=1`)
    const ata = atas?.[0]
    // Basta acesso à ata: o cliente certo pode ser de outro squad. Ata que não existe e ata alheia respondem igual.
    if (!ata || !(await acessoAta(auth.user, ata))) return semAcesso()
    if (!(await todosAtivos([projectId]))) return inativo()
    const jaMudou = () => erro(msg(req, { pt: 'Essa ata já mudou de cliente. Recarregue a página.', en: 'These minutes were already moved to another client. Reload the page.' }), 409)
    if (ata.project_id === projectId) return jaMudou()
    try {
      const nova = await transferirAta(ata, projectId, retrato && typeof retrato === 'object' ? retrato : null, gere)
      return nova ? json({ ata: nova }) : jaMudou()
    } catch (e) {
      console.error('[ata-ia] transferir', e)
      return erro(msg(req, { pt: 'Não deu para transferir a ata. Tente de novo.', en: "Couldn't move the minutes. Try again." }), 502)
    }
  }

  if (action === 'pendentes') {
    const desde = new Date(Date.now() - 30 * 86400e3).toISOString()
    const dono = admin ? '' : `&organizador_id=eq.${enc(auth.user.id)}`
    const { data } = await sb(`/meet_reunioes?status=eq.sem_cliente${dono}&fim=gte.${enc(desde)}&order=inicio.desc&limit=50&select=id,titulo,inicio,organizador_id,convidados`)
    const perfis = new Map((await perfisAtivos()).map((p) => [p.id, p.name]))
    const { data: dom } = await sb('/meet_dominios?select=dominio,project_id,projeto:projects_v2!inner(company_name)&projeto.churn_date=is.null')
    const mapa = mapaDeDominios(dom)
    const nomes = new Map((dom || []).map((d) => [d.project_id, d.projeto.company_name]))
    const reunioes = (data || []).map((r) => {
      const dominios = dominiosExternos(r.convidados || [], [])
      const grupo = [...new Set(dominios.flatMap((d) => mapa[d] || []))].map((id) => ({ id, nome: nomes.get(id) }))
      return { id: r.id, titulo: r.titulo, inicio: r.inicio, organizador: perfis.get(r.organizador_id) || null, dominios, grupo: grupo.length > 1 ? grupo : [] }
    })
    return json({ reunioes })
  }

  if (action === 'vincular' || action === 'ignorar') {
    if (!uuid(reuniaoId)) return erro('reuniaoId', 400)
    const { data: rows } = await sb(`/meet_reunioes?id=eq.${enc(reuniaoId)}&select=*&limit=1`)
    const reuniao = rows?.[0]
    if (!reuniao || reuniao.status !== 'sem_cliente') return erro(msg(req, { pt: 'Essa reunião já foi tratada.', en: 'That meeting was already handled.' }), 409)
    if (!admin && reuniao.organizador_id !== auth.user.id) return erro(msg(req, { pt: 'Só quem organizou a reunião pode fazer isso.', en: 'Only the meeting organizer can do this.' }), 403)
    if (action === 'ignorar') {
      await sb(`/meet_reunioes?id=eq.${enc(reuniaoId)}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ status: 'interna', transcricao: null, anotacoes: null, links: null, updated_at: new Date().toISOString() }) })
      return json({ ok: true })
    }
    if (!uuid(projectId)) return erro('projectId', 400)
    if (!(await podeGerirProjeto(auth.user, projectId))) return semAcesso()
    const outros = idsDe(body.outros ?? [], projectId)
    if (!outros) return erro('outros', 400)
    if (!(await todosAtivos(outros))) return inativo()
    const clientes = [projectId, ...outros]
    try {
      await ajustarDominios(reuniao.convidados, { entram: clientes, gere })
      const ata = await criarAtaDaReuniao(reuniao, clientes, { avisar: false })
      return json({ ata })
    } catch (e) {
      console.error('[ata-ia] vincular', e)
      return erro(msg(req, { pt: 'Não deu para gerar a ata. Tente de novo.', en: "Couldn't create the minutes. Try again." }), 502)
    }
  }

  return erro('action', 400)
}
