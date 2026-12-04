import { NO_STORE, jsonCors, msg, patchProjetoNaVersao, preflight, sb } from './_http.js'
import { hasPortalBearer, readPortalSession } from './_portal_auth.js'
import { registrarIntake } from './_intake.js'
import { centralNivel } from '../src/lib/portalModules.js'
import { copyParaCliente } from '../src/lib/copyParaCliente.js'
// Edge Function pública — APROVAÇÃO DE ANÚNCIOS E LANDING PAGES pelo cliente.
// Duas formas de autenticar, sem login Supabase:
//   • client_share_token do projeto (link /aprovacao/:token, mesmo token de
//     /campanhas, /precificacao, /crm...);
//   • sessão do portal (/portal/:projectId): header Authorization: Bearer
//     <token do portal> + projectId, exigindo a Central de anúncios (`debriefing`)
//     ou a Aprovação (`aprovacao`) liberada (`view` lista; `edit` decide).
//
//   GET  ?token=UUID  |  ?projectId=UUID + Bearer → lista anúncios (debriefing) e LPs (lp_central) enviados pra aprovação
//   POST { token | projectId, adId, kind: 'ad'|'lp', decision, motivo, sugestao } → registra a decisão
//
// Os itens vivem nos JSONB projects_v2.debriefing (Central de anúncios) e
// projects_v2.lp_central (Central de Landing Pages). Só sai pro cliente o que
// tem .aprovacao (foi explicitamente enviado), e o POST só aceita decisão
// quando o status atual é 'pendente' — decidir de novo exige o time reenviar
// pra aprovação no módulo interno.
export const config = { runtime: 'edge' }

const SUPABASE_URL = process.env.SUPABASE_URL
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY
const BUCKET = 'attachments'

const json = (body, status) => jsonCors(body, status, NO_STORE)

// URL assinada (1h) pro anexo do bucket privado — o cliente não tem login.
async function signAttachment(path) {
  if (!path) return null
  const res = await fetch(
    `${SUPABASE_URL}/storage/v1/object/sign/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`,
    {
      method: 'POST',
      headers: {
        apikey:        SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ expiresIn: 3600 }),
    }
  )
  if (!res.ok) return null
  const body = await res.json().catch(() => null)
  return body?.signedURL ? `${SUPABASE_URL}/storage/v1${body.signedURL}` : null
}

const str = (v, max = 400) => String(v == null ? '' : v).trim().slice(0, max)

// Tipo de mídia pelo nome do arquivo — decide como a página pública renderiza.
function mediaKind(name) {
  const ext = String(name || '').split('.').pop()?.toLowerCase() || ''
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return 'image'
  if (['mp4', 'mov', 'webm', 'm4v'].includes(ext)) return 'video'
  if (ext === 'pdf') return 'pdf'
  return 'other'
}

// Arquivos do criativo (feed, story, cards do carrossel), cada um com URL
// assinada. Anúncio antigo, só com attachmentPath, vira lista de um.
const FORMATOS = ['feed', 'story', 'card']
async function sanitizeArquivos(item) {
  const lista = Array.isArray(item?.arquivos) && item.arquivos.length
    ? item.arquivos
    : item?.attachmentPath ? [{ path: item.attachmentPath, name: item.attachmentName }] : []
  return Promise.all(lista.slice(0, 20).map(async (a) => ({
    name:      str(a?.name, 200) || null,
    formato:   FORMATOS.includes(a?.formato) ? a.formato : null,
    url:       await signAttachment(a?.path),
    mediaKind: mediaKind(a?.name || a?.path),
  })))
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PROJECT_COLS = 'id,company_name,debriefing,lp_central,updated_at'

async function findProject(token) {
  if (!UUID_RE.test(token || '')) return null
  const { data, status } = await sb(
    `/projects_v2?client_share_token=eq.${encodeURIComponent(token)}&select=${PROJECT_COLS}`
  )
  if (status !== 200 || !Array.isArray(data) || !data.length) return null
  return data[0]
}

// Resolve o projeto pelo token público OU pela sessão do portal.
// Devolve { project } ou { error, status }. `needEdit` exige permissão 'edit'.
async function resolveProject(req, token, projectId, needEdit) {
  if (hasPortalBearer(req)) {
    if (!UUID_RE.test(projectId || '')) return { error: msg(req, { pt: 'projectId inválido.', en: 'Invalid projectId.' }), status: 400 }
    const sess = await readPortalSession(req, projectId)
    if (!sess.ok) return { error: sess.message, status: sess.status }
    // Central de anúncios (`debriefing`) ou a chave antiga de Aprovação (`aprovacao`).
    const level = centralNivel(sess.permissions)
    if (!level || (needEdit && level !== 'edit')) return { error: msg(req, { pt: 'Sem acesso a este módulo.', en: 'You don\'t have access to this module.' }), status: 403 }
    const { data, status } = await sb(`/projects_v2?id=eq.${encodeURIComponent(projectId)}&select=${PROJECT_COLS}`)
    if (status !== 200 || !Array.isArray(data) || !data.length) return { error: msg(req, { pt: 'Projeto não encontrado.', en: 'Project not found.' }), status: 404 }
    return { project: data[0] }
  }
  const project = await findProject(token)
  return project ? { project } : { error: msg(req, { pt: 'Link inválido ou expirado.', en: 'Invalid or expired link.' }), status: 404 }
}

function sanitizeAprovacao(aprovacao) {
  return {
    status:     str(aprovacao?.status, 20) || 'pendente',
    motivo:     str(aprovacao?.motivo, 2000) || null,
    sugestao:   str(aprovacao?.sugestao, 2000) || null,
    enviadoEm:  str(aprovacao?.enviadoEm, 40) || null,
    decididoEm: str(aprovacao?.decididoEm, 40) || null,
  }
}

function sanitizeLp(lp) {
  return {
    id:         str(lp.id, 60),
    nome:       str(lp.nome, 160),
    createdAt:  str(lp.createdAt, 30),
    url:        /^https?:\/\//i.test(lp.url || '') ? str(lp.url, 800) : null,
    observacao: str(lp.observacao, 1200) || null,
    aprovacao:  sanitizeAprovacao(lp.aprovacao),
  }
}

// Versão arquivada quando o time cria v2/v3... após uma reprovação — guarda a
// mídia antiga + a decisão do cliente na época, pra comparação lado a lado.
async function sanitizeVersionEntry(v) {
  return {
    version:        Number(v?.version) || 1,
    url:            /^https?:\/\//i.test(v?.url || '') ? str(v.url, 800) : null,
    attachmentName: str(v?.attachmentName, 200) || null,
    attachmentUrl:  await signAttachment(v?.attachmentPath),
    mediaKind:      v?.attachmentPath ? mediaKind(v.attachmentName || v.attachmentPath) : null,
    arquivos:       await sanitizeArquivos(v),
    aprovacao:      v?.aprovacao ? sanitizeAprovacao(v.aprovacao) : null,
    archivedAt:     str(v?.archivedAt, 40) || null,
  }
}

async function sanitizeAd(ad) {
  const versionHistory = Array.isArray(ad.versionHistory) ? ad.versionHistory : []
  return {
    id:        str(ad.id, 60),
    nome:      str(ad.nome, 120),
    tipo:      str(ad.tipo, 20),
    createdAt: str(ad.createdAt, 30),
    url:       /^https?:\/\//i.test(ad.url || '') ? str(ad.url, 800) : null,
    attachmentName: str(ad.attachmentName, 200) || null,
    attachmentUrl:  await signAttachment(ad.attachmentPath),
    mediaKind:      ad.attachmentPath ? mediaKind(ad.attachmentName || ad.attachmentPath) : null,
    arquivos:       await sanitizeArquivos(ad),
    pasta:          str(ad.pasta, 60) || null,
    observacao:     str(ad.observacao, 1200) || null,
    // Texto do anúncio, só a parte que o cliente vê (sem o cabeçalho do roteiro do time).
    copy:           ad.copy ? str(copyParaCliente(ad.copy), 20000) || null : null,
    aprovacao:      sanitizeAprovacao(ad.aprovacao),
    version:        Number(ad.version) || 1,
    versionHistory: await Promise.all(versionHistory.slice(0, 20).map(sanitizeVersionEntry)),
  }
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflight()
  if (!SUPABASE_URL || !SERVICE_KEY) return json({ error: msg(req, { pt: 'Servidor não configurado.', en: 'Server not configured.' }) }, 500)

  // ── GET: lista pro cliente ──────────────────────────────────────────────────
  if (req.method === 'GET') {
    const qs = new URL(req.url).searchParams
    const r = await resolveProject(req, qs.get('token'), qs.get('projectId'), false)
    if (r.error) return json({ error: r.error }, r.status)
    const project = r.project

    const ads = (project.debriefing?.ads || [])
      .filter((ad) => ad && ad.aprovacao)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 100)

    const lps = (project.lp_central?.lps || [])
      .filter((lp) => lp && lp.aprovacao)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 100)

    return json({
      companyName: project.company_name || '',
      ads: await Promise.all(ads.map(sanitizeAd)),
      lps: lps.map(sanitizeLp),
    })
  }

  // ── POST: decisão do cliente ────────────────────────────────────────────────
  if (req.method === 'POST') {
    let body
    try { body = await req.json() } catch { return json({ error: msg(req, { pt: 'JSON inválido.', en: 'Invalid JSON.' }) }, 400) }

    const r = await resolveProject(req, str(body?.token, 60), str(body?.projectId, 60), true)
    if (r.error) return json({ error: r.error }, r.status)
    let project = r.project

    const adId     = str(body?.adId, 60)
    const kind     = str(body?.kind, 10) || 'ad' // 'ad' (criativo) | 'lp' (landing page)
    const decision = str(body?.decision, 20)
    const motivo   = str(body?.motivo, 2000)
    const sugestao = str(body?.sugestao, 2000)

    if (!adId || !['aprovado', 'reprovado'].includes(decision) || !['ad', 'lp'].includes(kind)) {
      return json({ error: msg(req, { pt: 'Decisão inválida.', en: 'Invalid decision.' }) }, 400)
    }
    if (decision === 'reprovado' && (!motivo || !sugestao)) {
      return json({ error: msg(req, { pt: 'Pra reprovar, preencha o motivo e como deveria estar.', en: 'To reject, fill in the reason and how it should be.' }) }, 400)
    }

    for (let tentativa = 0; ; tentativa++) {
      // Mesmo ciclo pros dois tipos — muda só a coluna e a chave da lista.
      const column  = kind === 'lp' ? 'lp_central' : 'debriefing'
      const listKey = kind === 'lp' ? 'lps' : 'ads'
      const store = project[column] || {}
      const list = Array.isArray(store[listKey]) ? store[listKey] : []
      const target = list.find((it) => it?.id === adId && it?.aprovacao)
      if (!target) return json({ error: msg(req, { pt: 'Item não encontrado.', en: 'Item not found.' }) }, 404)
      if (target.aprovacao.status !== 'pendente') {
        return json({ error: msg(req, { pt: 'Esse item já foi avaliado.', en: 'This item has already been reviewed.' }) }, 409)
      }

      const now = new Date().toISOString()
      const next = {
        ...store,
        [listKey]: list.map((it) => (it?.id !== adId ? it : {
          ...it,
          updatedAt: now,
          aprovacao: {
            status:     decision,
            motivo:     decision === 'reprovado' ? motivo   : null,
            sugestao:   decision === 'reprovado' ? sugestao : null,
            enviadoEm:  it.aprovacao.enviadoEm || null,
            decididoEm: now,
          },
        })),
      }

      const gravou = await patchProjetoNaVersao(project, { [column]: next })
      if (gravou === 'erro') return json({ error: msg(req, { pt: 'Erro ao salvar a decisão.', en: 'Error saving the decision.' }) }, 500)
      if (gravou === 'conflito') {
        // Alguém gravou o projeto entre a leitura e a escrita: relê e decide de novo.
        if (tentativa >= 3) return json({ error: msg(req, { pt: 'O projeto mudou enquanto salvávamos. Tente de novo.', en: 'The project changed while saving. Please try again.' }) }, 409)
        const { data: fresco } = await sb(`/projects_v2?id=eq.${encodeURIComponent(project.id)}&select=${PROJECT_COLS}`)
        if (!Array.isArray(fresco) || !fresco[0]) return json({ error: msg(req, { pt: 'Projeto não encontrado.', en: 'Project not found.' }) }, 404)
        project = fresco[0]
        continue
      }

      // Reprovação vira pedido na fila do Intake do VertaTask, para o time decidir quem refaz.
      if (decision === 'reprovado') {
        const nome = str(target.nome || target.titulo || target.name || target.headline, 120)
        await registrarIntake({
          project_id: project.id,
          titulo: `${kind === 'lp' ? 'Landing page' : 'Anúncio'} reprovado pelo cliente${nome ? `: ${nome}` : ''}`,
          descricao: `Motivo: ${motivo}\n\nComo deveria estar: ${sugestao}`,
          origem: kind === 'lp' ? 'Aprovação de LP' : 'Aprovação de anúncios',
          origem_ref: `aprovacao:${kind}:${adId}:${now}`,
          prioridade: 'high',
        })
      }

      return json({ success: true })
    }
  }

  return json({ error: msg(req, { pt: 'Método não permitido.', en: 'Method not allowed.' }) }, 405)
}
