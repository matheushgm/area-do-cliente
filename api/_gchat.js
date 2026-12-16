// Google Chat API como o app VertaTask (autenticação de app, escopo chat.bot): acha a mensagem
// direta entre o app e uma pessoa e manda mensagem nela (notificações), publica a resposta do
// "Criar tarefa" e edita o card dela depois (api/_gworkspace_cards.js).
//
// Credencial: GCHAT_SA_KEY = o JSON da chave de uma conta de serviço do projeto Google Cloud
// `vertatask-workspace` (o mesmo onde a Chat API do add-on está configurada). Não é a conta de
// serviço do add-on (GWORKSPACE_SA_EMAIL): dessa o Google não dá chave.
// Só WebCrypto, fetch, btoa/atob: roda no edge (api/gworkspace.js) e no Node.

const API = 'https://chat.googleapis.com/v1'
const ESCOPO_BOT = 'https://www.googleapis.com/auth/chat.bot'
// Criar espaço e pôr gente nele: escopos "chat.app.*", que o administrador do Workspace aprova uma
// vez para o app no Admin Console. Sem a aprovação o Google recusa o token.
export const ESCOPOS_ESPACO = ['https://www.googleapis.com/auth/chat.app.spaces.create', 'https://www.googleapis.com/auth/chat.app.memberships']
const cacheToken = new Map() // escopos (|sub) → { valor, ate }

export function credencialChat(bruto = process.env.GCHAT_SA_KEY) {
  if (!bruto) return null
  // as envs da Vercel às vezes chegam com um "\n" literal colado no fim
  const c = JSON.parse(String(bruto).trim().replace(/\\n$/, ''))
  return c.client_email && c.private_key ? c : null
}

const b64url = (x) => {
  const bytes = typeof x === 'string' ? new TextEncoder().encode(x) : x
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function assinar(cred, escopo, sub = null) {
  const pem = cred.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const chave = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const agora = Math.floor(Date.now() / 1000)
  const cab = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const corpo = b64url(JSON.stringify({
    iss: cred.client_email, scope: escopo, ...(sub ? { sub } : {}),
    aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600,
  }))
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', chave, new TextEncoder().encode(`${cab}.${corpo}`))
  return `${cab}.${corpo}.${b64url(new Uint8Array(sig))}`
}

// `sub`: e-mail de uma pessoa do domínio, para agir como ela (delegação para o domínio, aprovada no
// Admin Console com os escopos exatos; usada pela busca do Meet, api/_meet.js).
export async function tokenChat(cred = credencialChat(), escopos = [ESCOPO_BOT], sub = null) {
  if (!cred) throw new Error('GCHAT_SA_KEY não configurada')
  const escopo = escopos.join(' ')
  const chave = sub ? `${escopo}|${sub}` : escopo
  const cache = cacheToken.get(chave)
  if (cache && cache.ate > Date.now() + 60_000) return cache.valor
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await assinar(cred, escopo, sub) }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !j.access_token) { const e = new Error(`token do Google ${r.status}: ${j.error_description || j.error || ''}`); e.status = r.status; throw e }
  cacheToken.set(chave, { valor: j.access_token, ate: Date.now() + (j.expires_in || 3600) * 1000 })
  return j.access_token
}

async function chamar(token, caminho, opcoes = {}) {
  const r = await fetch(`${API}/${caminho}`, {
    ...opcoes, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opcoes.headers || {}) },
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) { const e = new Error(`Chat API ${r.status}: ${j.error?.message || ''}`); e.status = r.status; throw e }
  return j
}

/** Nome do espaço da mensagem direta app ↔ pessoa (`spaces/…`), ou null se não existe (404). */
export async function dmDe(token, id) {
  try { return (await chamar(token, `spaces:findDirectMessage?name=${encodeURIComponent(`users/${id}`)}`)).name || null } catch (e) {
    if (e.status === 404) return null
    throw e
  }
}

/** Espaços com nome (grupos) em que o app está, sem as mensagens diretas. */
export async function espacosDoApp(token) {
  const todos = []
  let pagina = ''
  do {
    const r = await chamar(token, `spaces?pageSize=1000&filter=${encodeURIComponent('spaceType = "SPACE"')}${pagina && `&pageToken=${encodeURIComponent(pagina)}`}`)
    todos.push(...(r.spaces || []))
    pagina = r.nextPageToken || ''
  } while (pagina)
  return todos
}

/** Manda `mensagem` (texto e/ou cardsV2) no espaço; `fio` agrupa as mensagens do mesmo assunto. */
export function enviarMensagem(token, espaco, mensagem, fio = null) {
  const q = fio ? `?messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD&threadKey=${encodeURIComponent(fio)}` : ''
  return chamar(token, `${espaco}/messages${q}`, { method: 'POST', body: JSON.stringify(fio ? { ...mensagem, thread: { threadKey: fio } } : mensagem) })
}

/** Publica `mensagem` no espaço, na thread `thread` (spaces/…/threads/…) se houver. Devolve a mensagem criada. */
export function publicarMensagem(token, espaco, mensagem, thread = null) {
  const q = thread ? '?messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD' : ''
  return chamar(token, `${espaco}/messages${q}`, { method: 'POST', body: JSON.stringify(thread ? { ...mensagem, thread: { name: thread } } : mensagem) })
}

/** Troca só os cards de uma mensagem do app (`spaces/…/messages/…`). */
export function editarCards(token, mensagem, cardsV2) {
  return chamar(token, `${mensagem}?updateMask=cardsV2`, { method: 'PATCH', body: JSON.stringify({ cardsV2 }) })
}

/** Cria um espaço com nome (o app já entra nele). Token com ESCOPOS_ESPACO. Devolve `spaces/…`. */
export async function criarEspaco(token, nome) {
  // customer é obrigatório para espaço criado com autenticação de app
  const r = await chamar(token, 'spaces', { method: 'POST', body: JSON.stringify({ spaceType: 'SPACE', displayName: nome, customer: 'customers/my_customer' }) })
  return r.name
}

/** Põe a pessoa (id numérico do Chat) no espaço; `gestor` tenta como administradora do espaço. */
export async function adicionarMembro(token, espaco, id, gestor = false) {
  const membro = { member: { name: `users/${id}`, type: 'HUMAN' } }
  const criar = (corpo) => chamar(token, `${espaco}/members`, { method: 'POST', body: JSON.stringify(corpo) })
  if (!gestor) return criar(membro)
  try { return await criar({ ...membro, role: 'ROLE_MANAGER' }) } catch (e) {
    if (e.status !== 400) throw e
    return criar(membro) // sem permissão para o papel: entra como membro comum
  }
}
