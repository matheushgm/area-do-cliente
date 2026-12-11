// API da extensão do Chrome das calls de vendas (extensao-chrome/; plano em
// docs/PLANO-analise-calls-portal.md, Fase 4). Dois tipos de chamada:
//
// 1) Portal (sessão do portal no Authorization, módulo `extensao` com `edit`), para o cliente
//    gerar o token que cola na extensão:
//   POST { action: 'token_status',  projectId } → { temToken, em, versao }
//   POST { action: 'token_gerar',   projectId } → { token }   (o anterior para de valer)
//   POST { action: 'token_revogar', projectId } → { ok }
//
// 2) Extensão (Authorization: Bearer vtx_...): o token vale enquanto a chave estiver ativa, na
//    validade e com o módulo `extensao`. Só o hash fica em project_shares.ext_token_hash (migration 173).
//   POST { action: 'me' }            → { projectId, projeto, chave, versao }
//   POST { action: 'metodologias' }  → { metodologias: [{ id, nome, descricao, tipo, etapas }] }
//   POST { action: 'sessoes' }       → { sessoes }   (50 mais recentes do projeto)
//   POST { action: 'salvar_sessao', metodologiaId, titulo, vendedor?, concluidas: [{ id, em }] } → { sessao }
//   POST { action: 'objecao', objecao, contexto? } → { interpretacao, resposta, pergunta, risco }
//
// Sem CORS: a extensão tem host_permissions para este domínio, e página da web não deve ler isto.
import { json, msg, idiomaDe, sb, bearer } from './_http.js'
import { readPortalSession, isExpired } from './_portal_auth.js'
import { sanitizePermissions } from '../src/lib/portalModules.js'
import { VERSAO_EXTENSAO } from '../src/lib/extensao.js'
import { claudeJson } from './_claude_json.js'
import { MODELO_CALLS } from './_calls_prompt.js'
import { BASE_VENDAS_XPN } from './_base_vendas_xpn.js'
import { METODOLOGIAS_PADRAO, metodologiaPadrao } from '../src/lib/callsMetodologiasPadrao.js'

export const config = { maxDuration: 60 }

const uuid = (v) => /^[0-9a-f-]{36}$/i.test(String(v || ''))
const erro = (mensagem, status) => json({ error: mensagem }, status)
const txt = (v, max) => String(v ?? '').trim().slice(0, max)

async function sha256Hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function novoToken() {
  const b = crypto.getRandomValues(new Uint8Array(32))
  return 'vtx_' + btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// Chave do portal dona do token da extensão, ou null.
async function chaveDoToken(token) {
  if (!/^vtx_[\w-]{40,}$/.test(token)) return null
  const hash = await sha256Hex(token)
  const { data } = await sb(`/project_shares?ext_token_hash=eq.${hash}&select=id,project_id,label,enabled,expires_at,permissions&limit=1`)
  const s = Array.isArray(data) ? data[0] : null
  if (!s || !s.enabled || isExpired(s) || sanitizePermissions(s.permissions).extensao !== 'edit') return null
  return s
}

const ERRO_IA = {
  sobrecarga: { pt: 'A IA está sobrecarregada. Tente de novo em instantes.', en: 'The AI is overloaded. Try again in a moment.' },
  recusa: { pt: 'A IA não conseguiu responder a esta objeção.', en: 'The AI could not answer this objection.' },
}

const SCHEMA_OBJECAO = {
  type: 'object',
  properties: {
    interpretacao: { type: 'string' },
    resposta: { type: 'string' },
    pergunta: { type: 'string' },
    risco: { type: 'string', enum: ['baixo', 'medio', 'alto'] },
  },
  required: ['interpretacao', 'resposta', 'pergunta', 'risco'],
  additionalProperties: false,
}

export async function POST(req) {
  let body
  try { body = await req.json() } catch { return erro(msg(req, { pt: 'JSON inválido.', en: 'Invalid JSON.' }), 400) }
  const action = body?.action
  const token = bearer(req)

  // ── Portal: gestão do token ────────────────────────────────────────────────
  if (String(action || '').startsWith('token_')) {
    const projectId = String(body?.projectId || '').trim()
    if (!uuid(projectId)) return erro(msg(req, { pt: 'Link incompleto.', en: 'Incomplete link.' }), 400)
    const sess = await readPortalSession(req, projectId)
    if (!sess.ok) return erro(sess.message, sess.status)
    if (sess.permissions.extensao !== 'edit') return erro(msg(req, { pt: 'Sem acesso a este módulo.', en: "You don't have access to this module." }), 403)
    const filtro = `/project_shares?id=eq.${encodeURIComponent(sess.share.id)}&select=id`

    if (action === 'token_status') {
      return json({ temToken: !!sess.share.ext_token_hash, em: sess.share.ext_token_em || null, versao: VERSAO_EXTENSAO })
    }
    if (action === 'token_gerar') {
      const novo = novoToken()
      const { ok } = await sb(filtro, { method: 'PATCH', body: JSON.stringify({ ext_token_hash: await sha256Hex(novo), ext_token_em: new Date().toISOString() }) })
      if (!ok) return erro(msg(req, { pt: 'Erro ao gerar o token.', en: 'Failed to generate the token.' }), 500)
      return json({ token: novo })
    }
    if (action === 'token_revogar') {
      const { ok } = await sb(filtro, { method: 'PATCH', body: JSON.stringify({ ext_token_hash: null, ext_token_em: null }) })
      if (!ok) return erro(msg(req, { pt: 'Erro ao revogar o token.', en: 'Failed to revoke the token.' }), 500)
      return json({ ok: true })
    }
    return erro(msg(req, { pt: 'Ação desconhecida.', en: 'Unknown action.' }), 400)
  }

  // ── Extensão ──────────────────────────────────────────────────────────────
  const chave = await chaveDoToken(token)
  if (!chave) return erro(msg(req, { pt: 'Token inválido ou revogado. Gere um novo no portal.', en: 'Invalid or revoked token. Generate a new one in the portal.' }), 401)
  const pid = encodeURIComponent(chave.project_id)

  if (action === 'me') {
    const { data } = await sb(`/projects_v2?id=eq.${pid}&select=company_name&limit=1`)
    return json({ projectId: chave.project_id, projeto: data?.[0]?.company_name || '', chave: chave.label || '', versao: VERSAO_EXTENSAO })
  }

  if (action === 'metodologias') {
    const { data, ok } = await sb(`/calls_metodologias?project_id=eq.${pid}&select=id,nome,descricao,tipo,etapas&order=nome.asc`)
    if (!ok) return erro(msg(req, { pt: 'Erro ao carregar as metodologias.', en: 'Failed to load methodologies.' }), 500)
    // As padrão vêm primeiro e servem a todo projeto (src/lib/callsMetodologiasPadrao.js).
    const padroes = METODOLOGIAS_PADRAO.map(({ id, nome, descricao, tipo, etapas }) => ({ id, nome, descricao, tipo, etapas, padrao: true }))
    return json({ metodologias: [...padroes, ...data] })
  }

  if (action === 'sessoes') {
    const { data, ok } = await sb(`/calls_checklist_sessoes?project_id=eq.${pid}&select=id,titulo,vendedor,metodologia_id,metodologia_nome,etapas_concluidas,total_etapas,created_at&order=created_at.desc&limit=50`)
    if (!ok) return erro(msg(req, { pt: 'Erro ao carregar o histórico.', en: 'Failed to load the history.' }), 500)
    return json({ sessoes: data })
  }

  if (action === 'salvar_sessao') {
    const titulo = txt(body?.titulo, 160)
    if (!titulo) return erro(msg(req, { pt: 'Dê um nome à reunião.', en: 'Give the meeting a name.' }), 400)
    let m = metodologiaPadrao(body?.metodologiaId)
    if (!m) {
      if (!uuid(body?.metodologiaId)) return erro(msg(req, { pt: 'Metodologia inválida.', en: 'Invalid methodology.' }), 400)
      const { data: ms } = await sb(`/calls_metodologias?id=eq.${encodeURIComponent(body.metodologiaId)}&project_id=eq.${pid}&select=id,nome,etapas&limit=1`)
      m = ms?.[0]
    }
    if (!m) return erro(msg(req, { pt: 'Metodologia não encontrada.', en: 'Methodology not found.' }), 404)
    // Só etapas que existem na metodologia, com o nome de agora (a metodologia pode mudar depois).
    const nomes = new Map((m.etapas || []).map((e) => [e.id, e.nome]))
    const vistas = new Set()
    const concluidas = (Array.isArray(body?.concluidas) ? body.concluidas : [])
      .filter((c) => nomes.has(c?.id) && !vistas.has(c.id) && vistas.add(c.id))
      .map((c) => ({ id: c.id, nome: nomes.get(c.id), em: Number.isNaN(Date.parse(c.em)) ? null : new Date(c.em).toISOString() }))
    const linha = {
      project_id: chave.project_id, share_id: chave.id, metodologia_id: m.padrao ? null : m.id, metodologia_nome: m.nome,
      titulo, vendedor: txt(body?.vendedor, 80) || null, etapas_concluidas: concluidas, total_etapas: nomes.size,
    }
    const { data, ok } = await sb('/calls_checklist_sessoes', { method: 'POST', body: JSON.stringify(linha) })
    if (!ok) return erro(msg(req, { pt: 'Erro ao salvar.', en: 'Failed to save.' }), 500)
    return json({ sessao: data[0] })
  }

  if (action === 'objecao') {
    const objecao = txt(body?.objecao, 1000)
    if (objecao.length < 3) return erro(msg(req, { pt: 'Escreva a objeção do cliente.', en: "Type the customer's objection." }), 400)
    const contexto = txt(body?.contexto, 1000)
    const idioma = idiomaDe(req) === 'en' ? 'inglês' : 'português do Brasil'
    // shortcut: sem teto diário (o token é revogável e cada chamada é curta); pôr um como o das
    // análises se o piloto mostrar abuso.
    const r = await claudeJson({
      model: MODELO_CALLS,
      maxTokens: 4000,
      effort: 'low',
      system: [
        { type: 'text', text: 'Você é um coach de vendas que ajuda um vendedor que está numa reunião AO VIVO com um cliente. Use a base de conhecimento abaixo (protocolo de objeções e playbook de closer) como referência, adaptando ao que o vendedor contar; não cite produtos, preços ou condições da base como se fossem deste vendedor.\n\n' + BASE_VENDAS_XPN, cache_control: { type: 'ephemeral' } },
        { type: 'text', text: `Responda em ${idioma}, curto e direto: o vendedor vai ler durante a conversa. "resposta" é a fala pronta para dizer agora; "pergunta" é a pergunta de retorno ao cliente; "risco" é o quanto a objeção ameaça o fechamento. Não invente o que o cliente disse antes na conversa: use só a objeção e o contexto informados.` },
      ],
      user: `Objeção do cliente: "${objecao}"${contexto ? `\nContexto da venda: ${contexto}` : ''}`,
      schema: SCHEMA_OBJECAO,
    })
    if (!r.ok) return erro(msg(req, ERRO_IA[r.codigo] || { pt: 'Erro ao analisar a objeção.', en: 'Failed to analyze the objection.' }), r.codigo === 'sobrecarga' ? 503 : 502)
    try { return json(JSON.parse(r.texto)) } catch { return erro(msg(req, { pt: 'Erro ao analisar a objeção.', en: 'Failed to analyze the objection.' }), 502) }
  }

  return erro(msg(req, { pt: 'Ação desconhecida.', en: 'Unknown action.' }), 400)
}
