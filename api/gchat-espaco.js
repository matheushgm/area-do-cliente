import { getUser, msg, sb } from './_http.js'
import { credencialChat, tokenChat, criarEspaco, adicionarMembro, ESCOPOS_ESPACO } from './_gchat.js'
// Serverless Function (Node) — espaço do cliente no Google Chat, criado pelo app VertaTask.
// POST /api/gchat-espaco { nome, squadId? }   (Authorization: Bearer <JWT>)
// Chamada pelo onboarding (/cliente/novo) junto com a pasta do ClickUp. O nome do espaço é o nome do
// cliente, igual ao da pasta, o que faz o /tarefa sugerir a pasta certa (pastaPeloNome). Entram quem
// cadastrou (como administradora do espaço) e os membros do squad que têm profiles.google_chat_id.
// Devolve { espaco, url, adicionados, semChat } (semChat = nomes de quem ficou de fora).

export const config = { maxDuration: 30 }

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: msg(req, { pt: 'Método não permitido.', en: 'Method not allowed.' }) })
  const auth = await getUser(req)
  if (!auth.ok) return res.status(401).json({ error: auth.message })

  const nome = String(req.body?.nome || '').trim().slice(0, 128)
  const squadId = /^[0-9a-f-]{36}$/i.test(req.body?.squadId || '') ? req.body.squadId : null
  if (!nome) return res.status(400).json({ error: msg(req, { pt: 'Informe o nome do cliente.', en: 'Enter the client name.' }) })

  const cred = credencialChat()
  if (!cred) return res.status(500).json({ error: msg(req, { pt: 'GCHAT_SA_KEY não configurada.', en: 'GCHAT_SA_KEY is not configured.' }) })

  try {
    const squad = squadId ? (await sb(`/squads?id=eq.${squadId}&select=members`)).data?.[0] : null
    const ids = [...new Set([auth.user.id, ...(squad?.members || []).map((m) => m.profile_id)].filter(Boolean))]
    const { data: perfis } = await sb(`/profiles?id=in.(${ids.join(',')})&or=(disabled.is.null,disabled.eq.false)&select=id,name,google_chat_id`)

    const token = await tokenChat(cred, ESCOPOS_ESPACO)
    const espaco = await criarEspaco(token, nome)

    const comChat = (perfis || []).filter((p) => /^\d+$/.test(p.google_chat_id || ''))
    const resultados = await Promise.allSettled(comChat.map((p) => adicionarMembro(token, espaco, p.google_chat_id, p.id === auth.user.id)))
    resultados.forEach((r, i) => { if (r.status === 'rejected') console.warn('[gchat-espaco] membro', comChat[i].id, r.reason?.message) })

    return res.status(200).json({
      espaco,
      url: `https://mail.google.com/chat/u/0/#chat/space/${espaco.replace('spaces/', '')}`,
      adicionados: resultados.filter((r) => r.status === 'fulfilled').length,
      semChat: [...(perfis || []).filter((p) => !comChat.includes(p)), ...comChat.filter((_, i) => resultados[i].status === 'rejected')].map((p) => p.name),
    })
  } catch (e) {
    console.warn('[gchat-espaco]', e?.message)
    return res.status(e?.status >= 400 && e.status < 600 ? e.status : 502).json({
      error: msg(req, { pt: `Não foi possível criar o espaço no Google Chat: ${e?.message || ''}`, en: `Could not create the Google Chat space: ${e?.message || ''}` }),
    })
  }
}
