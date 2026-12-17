import { getUser, json, msg, sb } from './_http.js'
import { podeGerirProjeto } from './_portal_auth.js'
import { credencialChat, tokenChat, criarEspaco, adicionarMembro, ESCOPOS_ESPACO } from './_gchat.js'
import { gruposDoChat, grupoDoCliente, perfisAtivos } from './_meet.js'
// Edge Function — espaço do cliente no Google Chat, criado pelo app VertaTask.
// GET  /api/gchat-espaco?projeto=<id>   grupos em que o app está, para a tela Cliente › Links:
//   { grupos: [{ id, nome, externo }], sugerido } (sugerido = o que o nome do cliente indica, ou null)
// POST /api/gchat-espaco { nome, squadId? }   (Authorization: Bearer <JWT>)
// Chamada pelo onboarding (/cliente/novo) junto com a pasta do ClickUp. O nome do espaço é o nome do
// cliente, igual ao da pasta, o que faz o /tarefa sugerir a pasta certa (pastaPeloNome). Entram quem
// cadastrou (como administradora do espaço) e os membros do squad que têm profiles.google_chat_id.
// Devolve { espaco, url, adicionados, semChat } (semChat = nomes de quem ficou de fora).

export const config = { runtime: 'edge' }

async function listar(req, user) {
  const projeto = new URL(req.url).searchParams.get('projeto') || ''
  if (!/^[0-9a-f-]{36}$/i.test(projeto) || !(await podeGerirProjeto(user, projeto))) {
    return json({ error: msg(req, { pt: 'Sem acesso a este projeto.', en: "You don't have access to this project." }) }, 403)
  }
  try {
    const [{ espacos, projetos, salvos }, membros] = await Promise.all([tokenChat().then(gruposDoChat), perfisAtivos()])
    return json({
      grupos: espacos.map((e) => ({ id: e.name, nome: e.displayName || e.name, externo: e.externalUserAllowed === true }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
      sugerido: grupoDoCliente(projeto, espacos, salvos, projetos, membros.map((m) => m.name)),
    })
  } catch (e) {
    console.warn('[gchat-espaco] listar', e?.message)
    return json({ error: msg(req, { pt: 'Não foi possível ler os grupos do Google Chat.', en: 'Could not load the Google Chat groups.' }) }, 502)
  }
}

export default async function handler(req) {
  if (req.method === 'GET') {
    const auth = await getUser(req)
    return auth.ok ? listar(req, auth.user) : json({ error: auth.message }, 401)
  }
  if (req.method !== 'POST') return json({ error: msg(req, { pt: 'Método não permitido.', en: 'Method not allowed.' }) }, 405)
  const auth = await getUser(req)
  if (!auth.ok) return json({ error: auth.message }, 401)

  const body = await req.json().catch(() => null)
  const nome = String(body?.nome || '').trim().slice(0, 128)
  const squadId = /^[0-9a-f-]{36}$/i.test(body?.squadId || '') ? body.squadId : null
  if (!nome) return json({ error: msg(req, { pt: 'Informe o nome do cliente.', en: 'Enter the client name.' }) }, 400)

  const cred = credencialChat()
  if (!cred) return json({ error: msg(req, { pt: 'GCHAT_SA_KEY não configurada.', en: 'GCHAT_SA_KEY is not configured.' }) }, 500)

  try {
    const squad = squadId ? (await sb(`/squads?id=eq.${squadId}&select=members`)).data?.[0] : null
    const ids = [...new Set([auth.user.id, ...(squad?.members || []).map((m) => m.profile_id)].filter(Boolean))]
    const { data: perfis } = await sb(`/profiles?id=in.(${ids.join(',')})&or=(disabled.is.null,disabled.eq.false)&select=id,name,google_chat_id`)

    const token = await tokenChat(cred, ESCOPOS_ESPACO)
    const espaco = await criarEspaco(token, nome)

    const comChat = (perfis || []).filter((p) => /^\d+$/.test(p.google_chat_id || ''))
    const resultados = await Promise.allSettled(comChat.map((p) => adicionarMembro(token, espaco, p.google_chat_id, p.id === auth.user.id)))
    resultados.forEach((r, i) => { if (r.status === 'rejected') console.warn('[gchat-espaco] membro', comChat[i].id, r.reason?.message) })

    return json({
      espaco,
      url: `https://mail.google.com/chat/u/0/#chat/space/${espaco.replace('spaces/', '')}`,
      adicionados: resultados.filter((r) => r.status === 'fulfilled').length,
      semChat: [...(perfis || []).filter((p) => !comChat.includes(p)), ...comChat.filter((_, i) => resultados[i].status === 'rejected')].map((p) => p.name),
    })
  } catch (e) {
    console.warn('[gchat-espaco]', e?.message)
    return json({
      error: msg(req, { pt: `Não foi possível criar o espaço no Google Chat: ${e?.message || ''}`, en: `Could not create the Google Chat space: ${e?.message || ''}` }),
    }, e?.status >= 400 && e.status < 600 ? e.status : 502)
  }
}
