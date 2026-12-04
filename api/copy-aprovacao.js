import { NO_STORE, jsonCors, preflight, sb, getUser, msg, patchProjetoNaVersao } from './_http.js'
import { registrarIntake } from './_intake.js'
import { hasPortalBearer, readPortalSession } from './_portal_auth.js'
import { centralNivel } from '../src/lib/portalModules.js'
import { copyParaCliente, juntarCopy, separarCopy } from '../src/lib/copyParaCliente.js'
// Edge Function pública — APROVAÇÃO DE COPY (leva de Criativos com IA).
//
// Diferente de /api/anuncios-aprovacao (que usa o client_share_token do projeto
// e lista tudo que já foi enviado), aqui o token é EXCLUSIVO de uma leva: o
// cliente só enxerga as copies daquela geração.
//
//   GET  ?token=UUID → devolve a leva (nome, tipo e itens com a copy)
//   POST { token, itemId, decision, motivo, sugestao, conteudo } → registra a decisão
//
// Ao APROVAR, a mesma chamada cria o anúncio correspondente em
// projects_v2.debriefing.ads[] com status 'aprovado_edicao' — é isso que aciona
// o designer na Central de anúncios. A copy aprovada vai junto no campo `copy`.
//
// "Aprovar com alterações": o cliente pode ajustar o texto antes de aprovar
// (decision 'aprovado' + `conteudo` diferente do enviado). O texto editado vira
// a copy do item e do anúncio; o original fica em `conteudoOriginal` (item) e
// `copyAprovacao.copyOriginal` (anúncio), e `aprovacao.editado = true` marca
// pro time que o cliente mexeu.
//
// Roteiro com cabeçalho do time (# ROT.. · etapa, Quem, Quando, tabela de O quê):
// o cliente recebe e edita só do rótulo GANCHO em diante (`copyParaCliente`); na
// edição dele o cabeçalho volta na frente do texto gravado.
//
// REVISÃO INTERNA (levas com `revisaoInterna`, criadas na Central de anúncios):
// antes do cliente, alguém do time aprova cada texto no link /revisao-copy/:token
// (mesmo token, exige login). O cliente só enxerga, e só pode decidir, o que já
// foi aprovado na revisão (`item.revisao.status === 'aprovado'`).
//   GET  ?token=UUID&etapa=interna (Bearer) → a leva inteira com a revisão
//   POST { token, itemId, decision, motivo, sugestao, conteudo, etapa: 'interna' } (Bearer)
//
// PORTAL DO CLIENTE (/portal/:projectId, Central de anúncios): header Authorization com o
// token do portal em vez do token da leva. Vê o que o link de cada leva mostraria.
//   GET  ?projectId=UUID (Bearer do portal) → { companyName, levas: [...] } de todas as levas
//   POST { projectId, levaId, itemId, decision, ... } (Bearer do portal, nível `edit`)
export const config = { runtime: 'edge' }

const SUPABASE_URL = process.env.SUPABASE_URL
const SERVICE_KEY  = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY

const json = (body, status) => jsonCors(body, status, NO_STORE)

const str = (v, max = 400) => String(v == null ? '' : v).trim().slice(0, max)

const SELECT = 'id,company_name,copy_aprovacoes,debriefing,updated_at'

// Acha o projeto + a leva pelo token da leva. Primeiro tenta o filtro de
// containment em JSONB (índice-friendly); se não achar, varre os projetos que
// têm alguma leva — são poucos e evita depender do parser do PostgREST.
async function findLeva(token) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token || '')
  if (!isUuid) return null

  const contains = encodeURIComponent(JSON.stringify({ levas: [{ token }] }))
  let { data, status } = await sb(`/projects_v2?copy_aprovacoes=cs.${contains}&select=${SELECT}`)

  if (status !== 200 || !Array.isArray(data) || !data.length) {
    const scan = await sb(`/projects_v2?copy_aprovacoes=not.is.null&select=${SELECT}`)
    if (scan.status !== 200 || !Array.isArray(scan.data)) return null
    data = scan.data
  }

  for (const project of data) {
    const leva = (project.copy_aprovacoes?.levas || []).find((l) => l?.token === token)
    if (leva) return { project, leva }
  }
  return null
}

function sanitizeAprovacao(a) {
  return {
    status:     str(a?.status, 20) || 'pendente',
    motivo:     str(a?.motivo, 2000) || null,
    sugestao:   str(a?.sugestao, 2000) || null,
    decididoEm: str(a?.decididoEm, 40) || null,
    editado:    a?.editado === true,
  }
}

// Leva sem revisão interna (as antigas e as do Criativos com IA): tudo liberado.
const liberadoPraCliente = (leva, it) => !leva.revisaoInterna || it?.revisao?.status === 'aprovado'

function sanitizeRevisao(r) {
  return {
    ...sanitizeAprovacao(r),
    por: r?.por ? { id: str(r.por.id, 60), nome: str(r.por.nome, 120) } : null,
  }
}

// `interno` = visão do time no link de revisão: todos os itens, com a decisão da
// revisão em `aprovacao` (é o que a tela decide) e a do cliente em `cliente`.
function sanitizeLeva(leva, companyName, { interno = false } = {}) {
  const itens = (leva.itens || []).slice(0, 60)
  const visiveis = interno ? itens : itens.filter((it) => liberadoPraCliente(leva, it))
  return {
    companyName,
    id:         str(leva.id, 60),
    nome:       str(leva.nome, 160) || 'Leva de criativos',
    tipo:       str(leva.tipo, 20) || 'estatico',
    funilLabel: str(leva.funilLabel, 80) || null,
    nivelLabel: str(leva.nivelLabel, 80) || null,
    enviadoEm:  str(leva.enviadoEm || leva.criadoEm, 40) || null,
    revisaoInterna: leva.revisaoInterna === true,
    // Pro cliente: ainda há texto na revisão do time (a página avisa).
    emRevisao: !interno && leva.revisaoInterna === true
      && itens.some((it) => (it?.revisao?.status || 'pendente') === 'pendente'),
    itens: visiveis.map((it) => ({
      id:        str(it.id, 60),
      titulo:    str(it.titulo, 200) || 'Criativo',
      // O cliente recebe só o texto falado; o cabeçalho do roteiro fica com o time.
      conteudo:  str(interno ? it.conteudo : copyParaCliente(it.conteudo), 20000),
      conteudoOriginal: it.conteudoOriginal
        ? str(interno ? it.conteudoOriginal : copyParaCliente(it.conteudoOriginal), 20000)
        : null,
      ...(interno
        ? {
            aprovacao: sanitizeRevisao(it.revisao),
            cliente:   sanitizeAprovacao(it.aprovacao),
            conteudoAntesDaRevisao: it.conteudoAntesDaRevisao ? str(it.conteudoAntesDaRevisao, 20000) : null,
          }
        : { aprovacao: sanitizeAprovacao(it.aprovacao) }),
    })),
  }
}

// Sessão do portal: a Central de anúncios (ou a Aprovação antiga) liberada na chave.
async function projetoDoPortal(req, projectId, needEdit) {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (!UUID.test(projectId || '')) return { erro: msg(req, { pt: 'projectId inválido.', en: 'Invalid projectId.' }), status: 400 }
  const sess = await readPortalSession(req, projectId)
  if (!sess.ok) return { erro: sess.message, status: sess.status }
  const nivel = centralNivel(sess.permissions)
  if (!nivel || (needEdit && nivel !== 'edit')) return { erro: msg(req, { pt: 'Sem acesso a este módulo.', en: 'You don\'t have access to this module.' }), status: 403 }
  const { data, status } = await sb(`/projects_v2?id=eq.${encodeURIComponent(projectId)}&select=${SELECT}`)
  const project = status === 200 && Array.isArray(data) ? data[0] : null
  if (!project) return { erro: msg(req, { pt: 'Projeto não encontrado.', en: 'Project not found.' }), status: 404 }
  return { project }
}

// Link de revisão: só quem é do time (perfil ativo em `profiles`).
async function membroDoTime(req) {
  const auth = await getUser(req)
  if (!auth.ok || !auth.user?.id) return { erro: auth.message || msg(req, { pt: 'Faça login.', en: 'Please log in.' }), status: 401 }
  const { data } = await sb(`/profiles?id=eq.${encodeURIComponent(auth.user.id)}&select=id,name,disabled`)
  const perfil = Array.isArray(data) ? data[0] : null
  if (!perfil || perfil.disabled) return { erro: msg(req, { pt: 'Só o time da Verta revisa estes textos.', en: 'Only the Verta team reviews these texts.' }), status: 403 }
  return { pessoa: { id: perfil.id, nome: perfil.name || auth.user.email || 'Time' } }
}

// Decisão do cliente gravada no anúncio que já existe na Central (o rascunho
// que nasceu junto com a copy). Aprovado vai pra fila do designer; reprovado
// volta a rascunho, com o motivo à vista pra refazer. Aprovado com alterações
// troca a copy do anúncio pelo texto do cliente e guarda o original.
function aplicarDecisaoNoAd(ad, { decision, motivo, sugestao, now, leva, edicao }) {
  return {
    ...ad,
    status: decision === 'aprovado' ? 'aprovado_edicao' : 'rascunho',
    updatedAt: now,
    ...(edicao ? { copy: edicao.texto } : {}),
    copyAprovacao: {
      status:     decision,
      etapa:      'cliente',
      motivo:     decision === 'reprovado' ? motivo   : null,
      sugestao:   decision === 'reprovado' ? sugestao : null,
      enviadoEm:  ad?.copyAprovacao?.enviadoEm || null,
      decididoEm: now,
      levaId:     str(leva.id, 60),
      levaNome:   str(leva.nome, 160),
      token:      str(leva.token, 60),
      editado:      !!edicao,
      copyOriginal: edicao ? (ad?.copy || edicao.original) : null,
      // Quem liberou na revisão interna continua registrado.
      revisao:    ad?.copyAprovacao?.revisao || null,
      copyAntesDaRevisao: ad?.copyAprovacao?.copyAntesDaRevisao || null,
    },
  }
}

// Decisão da revisão interna no anúncio da Central. Aprovado = liberado pro
// cliente (a copy passa a aparecer no link dele); reprovado = fica com o time,
// com o motivo à vista, e pode ir numa leva nova depois de corrigido.
function aplicarRevisaoNoAd(ad, { decision, motivo, sugestao, now, leva, edicao, pessoa }) {
  const base = {
    levaId:   str(leva.id, 60),
    levaNome: str(leva.nome, 160),
    token:    str(leva.token, 60),
    revisao:  { por: pessoa, decididoEm: now, editado: !!edicao },
  }
  return {
    ...ad,
    updatedAt: now,
    ...(edicao ? { copy: edicao.texto } : {}),
    copyAprovacao: decision === 'aprovado'
      ? {
          ...base, status: 'pendente', etapa: 'cliente', motivo: null, sugestao: null,
          enviadoEm: now, decididoEm: null,
          copyAntesDaRevisao: edicao ? (ad?.copy || edicao.original) : null,
        }
      : {
          ...base, status: 'reprovado_interno', etapa: 'interna', motivo, sugestao: sugestao || null,
          enviadoEm: ad?.copyAprovacao?.enviadoEm || null, decididoEm: now,
        },
  }
}

// Anúncio criado na Central quando o cliente aprova uma copy de uma leva ANTIGA,
// enviada antes de a geração passar a criar o rascunho automaticamente. Nasce em
// 'aprovado_edicao' (fila do designer) e sem mídia — a peça ainda vai ser feita.
function novoAnuncio(leva, item, edicao = null) {
  const hoje = new Date().toISOString().slice(0, 10)
  return {
    id:              crypto.randomUUID(),
    createdAt:       hoje,
    nome:            str(item.titulo, 120) || 'Criativo aprovado',
    tipo:            leva.tipo === 'video' ? 'video' : 'imagem',
    campanhaId:      '',
    funilId:         str(leva.funilId, 60) || '',
    observacao:      '',
    status:          'aprovado_edicao',
    startedAt:       null,
    finishedAt:      null,
    resultado:       null,
    justificativa:   '',
    url:             '',
    attachmentPath:  null,
    attachmentName:  null,
    attachmentUrl:   null,
    // Aprovação da MÍDIA (link público /aprovacao) começa zerada: o que o
    // cliente aprovou aqui foi o texto, a peça pronta vai pra aprovação depois.
    aprovacao:       null,
    copyAprovacao: {
      status:     'aprovado',
      motivo:     null,
      sugestao:   null,
      enviadoEm:  str(leva.enviadoEm || leva.criadoEm, 40) || null,
      decididoEm: new Date().toISOString(),
      levaId:     str(leva.id, 60),
      levaNome:   str(leva.nome, 160),
      token:      str(leva.token, 60),
      editado:      !!edicao,
      copyOriginal: edicao ? edicao.original : null,
    },
    version:         1,
    versionHistory:  [],
    // Copy aprovada (já com a edição do cliente, se houve) + rastro da leva
    copy:            edicao ? edicao.texto : str(item.conteudo, 20000),
    copyOrigem: {
      tipo:       'copy-ia',
      levaId:     str(leva.id, 60),
      levaNome:   str(leva.nome, 160),
      itemId:     str(item.id, 60),
      creativeId: str(leva.creativeId, 60) || null,
      aprovadoEm: new Date().toISOString(),
    },
  }
}

// Relê o projeto e a leva depois de um conflito de gravação.
async function relerLeva({ project, leva }) {
  const { data } = await sb(`/projects_v2?id=eq.${encodeURIComponent(project.id)}&select=${SELECT}`)
  const fresco = Array.isArray(data) ? data[0] : null
  const levaNova = (fresco?.copy_aprovacoes?.levas || []).find((l) => l?.id === leva.id)
  return fresco && levaNova ? { project: fresco, leva: levaNova } : null
}

const conflitoResposta = (req) =>
  json({ error: msg(req, { pt: 'O projeto mudou enquanto salvávamos. Tente de novo.', en: 'The project changed while saving. Please try again.' }) }, 409)

export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflight()
  if (!SUPABASE_URL || !SERVICE_KEY) return json({ error: msg(req, { pt: 'Servidor não configurado.', en: 'Server not configured.' }) }, 500)

  // ── GET: a leva que o cliente vai avaliar ───────────────────────────────────
  if (req.method === 'GET') {
    const qs = new URL(req.url).searchParams
    if (hasPortalBearer(req) && qs.get('projectId')) {
      const r = await projetoDoPortal(req, str(qs.get('projectId'), 60), false)
      if (r.erro) return json({ error: r.erro }, r.status)
      const companyName = r.project.company_name || ''
      const levas = (r.project.copy_aprovacoes?.levas || [])
        .filter((l) => l && Array.isArray(l.itens) && l.itens.length)
        .map((l) => sanitizeLeva(l, companyName))
        .filter((l) => l.itens.length || l.emRevisao)
        .sort((a, b) => String(b.enviadoEm || '').localeCompare(String(a.enviadoEm || '')))
      return json({ companyName, levas })
    }
    const interno = qs.get('etapa') === 'interna'
    if (interno) {
      const m = await membroDoTime(req)
      if (m.erro) return json({ error: m.erro }, m.status)
    }
    const found = await findLeva(str(qs.get('token'), 60))
    if (!found) return json({ error: msg(req, { pt: 'Link inválido ou expirado.', en: 'Invalid or expired link.' }) }, 404)
    if (interno && !found.leva.revisaoInterna) {
      return json({ error: msg(req, { pt: 'Esta leva foi direto pro cliente, sem revisão interna.', en: 'This batch went straight to the client, without internal review.' }) }, 409)
    }
    return json(sanitizeLeva(found.leva, found.project.company_name || '', { interno }))
  }

  // ── POST: decisão do cliente sobre uma copy ─────────────────────────────────
  if (req.method === 'POST') {
    let body
    try { body = await req.json() } catch { return json({ error: msg(req, { pt: 'JSON inválido.', en: 'Invalid JSON.' }) }, 400) }

    const interno = body?.etapa === 'interna'
    let pessoa = null
    if (interno) {
      const m = await membroDoTime(req)
      if (m.erro) return json({ error: m.erro }, m.status)
      pessoa = m.pessoa
    }

    const token = str(body?.token, 60)
    let found
    if (!interno && hasPortalBearer(req) && body?.projectId) {
      const r = await projetoDoPortal(req, str(body.projectId, 60), true)
      if (r.erro) return json({ error: r.erro }, r.status)
      const leva = (r.project.copy_aprovacoes?.levas || []).find((l) => l?.id === str(body?.levaId, 60))
      found = leva ? { project: r.project, leva } : null
    } else {
      found = await findLeva(token)
    }
    if (!found) return json({ error: msg(req, { pt: 'Link inválido ou expirado.', en: 'Invalid or expired link.' }) }, 404)

    // Alguém pode gravar o projeto entre a leitura e a escrita (a Central do time, outra
    // decisão): a escrita confere o updated_at e, no conflito, relê e decide de novo.
    for (let tentativa = 0; ; tentativa++) {
      const { project, leva } = found
      const itemId   = str(body?.itemId, 60)
      const decision = str(body?.decision, 20)
      const motivo   = str(body?.motivo, 2000)
      const sugestao = str(body?.sugestao, 2000)

      if (!itemId || !['aprovado', 'reprovado'].includes(decision)) {
        return json({ error: msg(req, { pt: 'Decisão inválida.', en: 'Invalid decision.' }) }, 400)
      }
      // Na revisão interna basta o motivo; o cliente diz também como deveria estar.
      if (decision === 'reprovado' && (!motivo || (!interno && !sugestao))) {
        return json({
          error: interno ? msg(req, { pt: 'Pra reprovar, diga o motivo.', en: 'To reject, give a reason.' }) : msg(req, { pt: 'Pra reprovar, preencha o motivo e como deveria estar.', en: 'To reject, fill in the reason and how it should read.' }),
        }, 400)
      }

      const item = (leva.itens || []).find((it) => it?.id === itemId)
      if (!item) return json({ error: msg(req, { pt: 'Criativo não encontrado nesta leva.', en: 'Creative not found in this batch.' }) }, 404)
      if (interno) {
        if (!leva.revisaoInterna) return json({ error: msg(req, { pt: 'Esta leva foi direto pro cliente, sem revisão interna.', en: 'This batch went straight to the client, without internal review.' }) }, 409)
        if ((item.revisao?.status || 'pendente') !== 'pendente') {
          return json({ error: msg(req, { pt: 'Esse texto já foi revisado.', en: 'This text has already been reviewed.' }) }, 409)
        }
      } else {
        if (!liberadoPraCliente(leva, item)) {
          return json({ error: msg(req, { pt: 'Esse texto ainda está em revisão pela equipe.', en: 'This text is still being reviewed by the team.' }) }, 403)
        }
        if ((item.aprovacao?.status || 'pendente') !== 'pendente') {
          return json({ error: msg(req, { pt: 'Essa copy já foi avaliada.', en: 'This copy has already been reviewed.' }) }, 409)
        }
      }

      const now = new Date().toISOString()

      // "Aprovar com alterações": só conta como edição quando o texto veio
      // preenchido e é diferente do que foi enviado. Texto igual = aprovação
      // simples; vazio em aprovação é ignorado (não dá pra aprovar texto nenhum).
      // O cliente edita só o texto que ele vê (sem o cabeçalho do roteiro), então a
      // comparação é com esse texto e o cabeçalho volta na frente da edição.
      let edicao = null
      if (decision === 'aprovado' && body?.conteudo != null) {
        const texto    = str(body.conteudo, 20000)
        const original = str(item.conteudo, 20000)
        if (!texto) return json({ error: msg(req, { pt: 'O texto editado não pode ficar vazio.', en: 'The edited text can\'t be empty.' }) }, 400)
        if (interno) {
          if (texto !== original) edicao = { texto, original }
        } else {
          const { cabecalho, texto: visto } = separarCopy(original)
          if (texto !== str(visto, 20000)) edicao = { texto: juntarCopy(cabecalho, texto), original }
        }
      }

      // ── Revisão interna: grava no item e no anúncio, sem intake (é o próprio time) ─
      if (interno) {
        const debriefing = project.debriefing || {}
        const adsAtuais  = Array.isArray(debriefing.ads) ? debriefing.ads : []
        const store = project.copy_aprovacoes || {}
        const patch = {
          copy_aprovacoes: {
            ...store,
            levas: (store.levas || []).map((l) => (l?.id !== leva.id ? l : {
              ...l,
              atualizadoEm: now,
              itens: (l.itens || []).map((it) => (it?.id !== itemId ? it : {
                ...it,
                // Editado na revisão: o cliente recebe o texto já ajustado.
                ...(edicao ? { conteudo: edicao.texto, conteudoAntesDaRevisao: edicao.original } : {}),
                revisao: {
                  status:     decision,
                  motivo:     decision === 'reprovado' ? motivo : null,
                  sugestao:   decision === 'reprovado' ? (sugestao || null) : null,
                  decididoEm: now,
                  editado:    !!edicao,
                  por:        pessoa,
                },
              })),
            })),
          },
        }
        if (item.adId && adsAtuais.some((a) => a?.id === item.adId)) {
          patch.debriefing = {
            ...debriefing,
            ads: adsAtuais.map((a) => (a?.id !== item.adId
              ? a
              : aplicarRevisaoNoAd(a, { decision, motivo, sugestao, now, leva, edicao, pessoa }))),
          }
        }
        const gravou = await patchProjetoNaVersao(project, patch)
        if (gravou === 'erro') return json({ error: msg(req, { pt: 'Erro ao salvar a revisão.', en: 'Failed to save the review.' }) }, 500)
        if (gravou === 'conflito') { found = await relerLeva(found); if (found && tentativa < 3) continue; return conflitoResposta(req) }
        return json({ success: true })
      }

      // O normal é o anúncio já existir na Central (rascunho criado junto com a
      // copy) e só receber a decisão. Sem ele, a leva é antiga: cria na hora, e
      // só quando aprovado — reprovado antigo não vira card.
      const debriefing = project.debriefing || {}
      const adsAtuais  = Array.isArray(debriefing.ads) ? debriefing.ads : []
      const adExistente = item.adId ? adsAtuais.find((a) => a?.id === item.adId) : null
      const adNovo = !adExistente && decision === 'aprovado' ? novoAnuncio(leva, item, edicao) : null

      const store = project.copy_aprovacoes || {}
      const nextCopy = {
        ...store,
        levas: (store.levas || []).map((l) => (l?.id !== leva.id ? l : {
          ...l,
          atualizadoEm: now,
          itens: (l.itens || []).map((it) => (it?.id !== itemId ? it : {
            ...it,
            adId: adNovo ? adNovo.id : it.adId ?? null,
            // Com alterações: o texto do cliente passa a ser a copy do item e o
            // enviado fica guardado pra comparação.
            ...(edicao ? { conteudo: edicao.texto, conteudoOriginal: edicao.original } : {}),
            aprovacao: {
              status:     decision,
              motivo:     decision === 'reprovado' ? motivo   : null,
              sugestao:   decision === 'reprovado' ? sugestao : null,
              decididoEm: now,
              editado:    !!edicao,
            },
          })),
        })),
      }

      const patch = { copy_aprovacoes: nextCopy }

      if (adExistente) {
        patch.debriefing = {
          ...debriefing,
          ads: adsAtuais.map((a) => (a?.id !== adExistente.id
            ? a
            : aplicarDecisaoNoAd(a, { decision, motivo, sugestao, now, leva, edicao }))),
        }
      } else if (adNovo) {
        // Leva antiga: aprovou → entra na Central como "Aprovado para Edição".
        patch.debriefing = { ...debriefing, ads: [...adsAtuais, adNovo] }
      }

      const gravou = await patchProjetoNaVersao(project, patch)
      if (gravou === 'erro') return json({ error: msg(req, { pt: 'Erro ao salvar a decisão.', en: 'Failed to save the decision.' }) }, 500)
      if (gravou === 'conflito') { found = await relerLeva(found); if (found && tentativa < 3) continue; return conflitoResposta(req) }

      if (decision === 'reprovado') {
        await registrarIntake({
          project_id: project.id,
          titulo: `Copy reprovada pelo cliente: ${str(item.titulo || item.tipo || item.conteudo, 100)}`,
          descricao: `Motivo: ${motivo}\n\nComo deveria estar: ${sugestao}`,
          origem: 'Aprovação de copy',
          origem_ref: `copy:${itemId}:${now}`,
          prioridade: 'high',
        })
      }

      return json({ success: true })
    }
  }

  return json({ error: msg(req, { pt: 'Método não permitido.', en: 'Method not allowed.' }) }, 405)
}
