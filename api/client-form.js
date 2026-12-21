import { jsonCors, preflight, sb, msg } from './_http.js'

// Grava a lista do cliente (upsert) e só depois apaga o que saiu. Era DELETE + POST: um POST que
// falhasse, ou duas abas salvando quase juntas, deixava o projeto sem nenhuma linha.
async function regravarLista(tabela, pid, linhas, idsAntigos) {
  if (linhas.length) {
    const r = await sb(`/${tabela}`, { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: JSON.stringify(linhas) })
    if (r.status >= 400) return r
  }
  const ficam = new Set(linhas.map((l) => l.id))
  const sairam = idsAntigos.filter((id) => !ficam.has(id))
  if (!sairam.length) return { status: 204 }
  return sb(`/${tabela}?project_id=eq.${pid}&id=in.(${sairam.join(',')})`, { method: 'DELETE', prefer: 'return=minimal' })
}
// Public Edge Function — no auth required, validated only by client_share_token
export const config = { runtime: 'edge' }

const SUPABASE_URL  = process.env.SUPABASE_URL
const SERVICE_KEY   = process.env.SUPABASE_SERVICE_ROLE_KEY

const json = jsonCors

// Oferta que representa o projeto: a marcada como principal, senão a mais antiga.
function ofertaPrincipal(rows) {
  if (!Array.isArray(rows) || !rows.length) return null
  return rows.find((o) => o.answers?.principal) || rows[0]
}

export default async function handler(req) {
  // CORS preflight
  if (req.method === 'OPTIONS') return preflight()

  if (!SUPABASE_URL || !SERVICE_KEY) {
    return json({ error: msg(req, { pt: 'Servidor não configurado.', en: 'Server not configured.' }) }, 500)
  }

  // ── GET — carrega dados do projeto pelo token ─────────────────────────────
  if (req.method === 'GET') {
    const url   = new URL(req.url)
    const token = url.searchParams.get('token')
    if (!token) return json({ error: msg(req, { pt: 'Token inválido.', en: 'Invalid token.' }) }, 400)

    const { data: projects, status } = await sb(
      `/projects_v2?client_share_token=eq.${encodeURIComponent(token)}&select=id,company_name,mecanismo_unico`
    )
    if (status !== 200 || !Array.isArray(projects) || !projects.length) {
      return json({ error: msg(req, { pt: 'Link inválido ou expirado.', en: 'Invalid or expired link.' }) }, 404)
    }

    const pid = projects[0].id

    const [produtosRes, personasRes, ofertasRes] = await Promise.all([
      sb(`/produtos?project_id=eq.${pid}&select=id,nome,tipo,answers&order=created_at.asc`),
      sb(`/personas?project_id=eq.${pid}&select=id,name,answers&order=created_at.asc`),
      // Um projeto pode ter várias ofertas — o link público sempre abre a
      // principal (ou a mais antiga, quando nenhuma está marcada).
      sb(`/ofertas?project_id=eq.${pid}&select=id,answers,created_at&order=created_at.asc`),
    ])

    return json({
      projectId:   pid,
      companyName: projects[0].company_name,
      produtos:    Array.isArray(produtosRes.data) ? produtosRes.data : [],
      personas:    Array.isArray(personasRes.data) ? personasRes.data : [],
      ofertaData:  ofertaPrincipal(ofertasRes.data)?.answers ?? null,
      ofertaId:    ofertaPrincipal(ofertasRes.data)?.id      ?? null,
      mecanismoUnico: projects[0].mecanismo_unico ?? null,
    })
  }

  // ── PATCH — salva dados ───────────────────────────────────────────────────
  if (req.method === 'PATCH') {
    let body
    try { body = await req.json() } catch { return json({ error: msg(req, { pt: 'JSON inválido.', en: 'Invalid JSON.' }) }, 400) }

    const { token, module: mod, data } = body
    if (!token || !mod || !data) return json({ error: msg(req, { pt: 'Dados incompletos.', en: 'Incomplete data.' }) }, 400)

    // Verifica token
    const { data: projects } = await sb(
      `/projects_v2?client_share_token=eq.${encodeURIComponent(token)}&select=id`
    )
    if (!Array.isArray(projects) || !projects.length) {
      return json({ error: msg(req, { pt: 'Token inválido.', en: 'Invalid token.' }) }, 404)
    }
    const pid = projects[0].id

    // ── Produtos ───────────────────────────────────────────────────────────
    if (mod === 'produtos') {
      if (!Array.isArray(data.produtos)) return json({ error: msg(req, { pt: 'Dados incompletos.', en: 'Incomplete data.' }) }, 400)
      // O `summary` gerado pela IA não passa pelo formulário do cliente: é lido antes e recolocado por id.
      const { data: antigos } = await sb(`/produtos?project_id=eq.${pid}&select=id,summary`)
      const resumoPorId = Object.fromEntries((Array.isArray(antigos) ? antigos : []).map((p) => [p.id, p.summary]))
      // O id do corpo só vale se já for deste projeto: o upsert é pela chave primária e, sem isso,
      // o link de um cliente puxaria a linha de outro.
      const linhas = data.produtos.map((p) => ({
        id:         Object.hasOwn(resumoPorId, p.id ?? "") ? p.id : crypto.randomUUID(),
        project_id: pid,
        nome:       p.nome || '',
        tipo:       p.tipo || 'produto',
        answers:    p.answers || {},
        summary:    resumoPorId[p.id] ?? null,
      }))
      const { status, data: res } = await regravarLista('produtos', pid, linhas, Object.keys(resumoPorId))
      if (status >= 400) return json({ error: msg(req, { pt: 'Erro ao salvar produto.', en: 'Failed to save product.' }), detail: res }, 500)
      return json({ success: true })
    }

    // ── Personas ───────────────────────────────────────────────────────────
    if (mod === 'personas') {
      if (!Array.isArray(data.personas)) return json({ error: msg(req, { pt: 'Dados incompletos.', en: 'Incomplete data.' }) }, 400)
      // O perfil gerado pela IA (generated_content, com as dores que o gerador de criativos lê) não
      // passa pelo formulário do cliente: é lido antes e recolocado por id.
      const { data: antigas } = await sb(`/personas?project_id=eq.${pid}&select=id,generated_content,generated_at`)
      const perfilPorId = Object.fromEntries((Array.isArray(antigas) ? antigas : []).map((p) => [p.id, p]))
      // Id do corpo só vale se já for deste projeto (mesma regra dos produtos e da oferta).
      const linhas = data.personas.map((p) => ({
        id:                Object.hasOwn(perfilPorId, p.id ?? "") ? p.id : crypto.randomUUID(),
        project_id:        pid,
        name:              p.name || 'Persona',
        answers:           p.answers || {},
        generated_content: perfilPorId[p.id]?.generated_content ?? null,
        generated_at:      perfilPorId[p.id]?.generated_at ?? null,
      }))
      const { status, data: res } = await regravarLista('personas', pid, linhas, Object.keys(perfilPorId))
      if (status >= 400) return json({ error: msg(req, { pt: 'Erro ao salvar persona.', en: 'Failed to save persona.' }), detail: res }, 500)
      return json({ success: true })
    }

    // ── Oferta ─────────────────────────────────────────────────────────────
    if (mod === 'oferta') {
      // O cliente edita UMA oferta — a que o GET devolveu (data.ofertaId). Sem
      // id, resolve pela principal para não criar linha nova a cada digitada.
      // O id do corpo só vale se a oferta for deste projeto: o upsert é pela chave
      // primária e, sem essa conferência, o link de um cliente sobrescrevia a oferta de outro.
      const { data: existing } = await sb(
        `/ofertas?project_id=eq.${pid}&select=id,answers,created_at&order=created_at.asc`
      )
      const doProjeto = Array.isArray(existing) ? existing : []
      const ofertaId = doProjeto.some((o) => o.id === data.ofertaId)
        ? data.ofertaId
        : ofertaPrincipal(doProjeto)?.id || crypto.randomUUID()

      const { status, data: res } = await sb('/ofertas', {
        method:       'POST',
        prefer:       'resolution=merge-duplicates,return=representation',
        body: JSON.stringify({
          id:         ofertaId,
          project_id: pid,
          answers:    data.ofertaData || {},
        }),
      })
      if (status >= 400) return json({ error: msg(req, { pt: 'Erro ao salvar oferta.', en: 'Failed to save offer.' }), detail: res }, 500)
      return json({ success: true })
    }

    // ── Mecanismo Único ────────────────────────────────────────────────────
    // Coluna JSONB `mecanismo_unico` direto em projects_v2 (não tem tabela filha).
    if (mod === 'mecanismo') {
      const { status, data: res } = await sb(`/projects_v2?id=eq.${pid}`, {
        method: 'PATCH',
        body:   JSON.stringify({ mecanismo_unico: data.mecanismoUnico || {} }),
      })
      if (status >= 400) return json({ error: msg(req, { pt: 'Erro ao salvar mecanismo.', en: 'Failed to save mechanism.' }), detail: res }, 500)
      return json({ success: true })
    }

    return json({ error: msg(req, { pt: 'Módulo desconhecido.', en: 'Unknown module.' }) }, 400)
  }

  return json({ error: msg(req, { pt: 'Método não permitido.', en: 'Method not allowed.' }) }, 405)
}
