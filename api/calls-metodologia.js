// Metodologia de vendas do projeto (calls_metodologias, migration 172; plano em
// docs/PLANO-analise-calls-portal.md, Fase 3). O mesmo editor roda no portal (módulo
// `metodologia`: `view` lê, `edit` grava) e na seção interna do cliente (JWT do time: admin ou
// squad do projeto, sempre edita, D12). Autorização em acessoCalls (api/_portal_auth.js).
//
//   POST { action: 'list',    projectId }                        → { metodologias, padroes, nivel }
//        padroes = SDR e Closer de src/lib/callsMetodologiasPadrao.js, iguais para todo projeto (só leitura)
//   POST { action: 'salvar',  projectId, metodologia, id?, versao? } → { metodologia }
//        sem id cria; com id exige `versao` = updated_at lido (409 se alguém gravou antes)
//   POST { action: 'apagar',  projectId, id }                    → { ok: true }
//   POST { action: 'rubricas', projectId, metodologia, ids? }    → { rubricas: { [criterioId]: {...} } }
//        gera com IA e só devolve; quem grava é o `salvar` (a pessoa revisa antes)
//
// Node com Fluid compute: as rubricas de uma metodologia grande levam perto de 1 minuto.
import { json, msg, idiomaDe, preflight, sb } from './_http.js'
import { acessoCalls } from './_portal_auth.js'
import { claudeJson } from './_claude_json.js'
import { MODELO_CALLS } from './_calls_prompt.js'
import { METODOLOGIAS_PADRAO } from '../src/lib/callsMetodologiasPadrao.js'
import { TIPOS_METODOLOGIA, lerRubricas, pedidoRubricas, validarMetodologia } from './_calls_metodologia.js'

export const config = { maxDuration: 120 }

const COLS = 'id,nome,descricao,tipo,duracao_ideal_min,etapas,criterios,atualizado_por,atualizado_por_nome,created_at,updated_at'
const uuid = (v) => /^[0-9a-f-]{36}$/i.test(String(v || ''))
const erro = (mensagem, status) => json({ error: mensagem }, status)

const ERROS_VALIDACAO = {
  nome: { pt: 'Dê um nome à metodologia.', en: 'Give the methodology a name.' },
  tipo: { pt: 'Escolha o tipo da metodologia.', en: 'Choose the methodology type.' },
  sem_criterios: { pt: 'A metodologia precisa de pelo menos um critério de avaliação.', en: 'The methodology needs at least one evaluation criterion.' },
  criterio_nome: { pt: 'Todo critério precisa de um nome.', en: 'Every criterion needs a name.' },
  criterio_repetido: { pt: 'Dois critérios estão com o mesmo nome.', en: 'Two criteria have the same name.' },
  demais: { pt: 'Etapas ou critérios demais (máximo de 20 etapas e 30 critérios).', en: 'Too many stages or criteria (up to 20 stages and 30 criteria).' },
}

export const OPTIONS = () => preflight()

export async function POST(req) {
  let body
  try { body = await req.json() } catch { return erro(msg(req, { pt: 'JSON inválido.', en: 'Invalid JSON.' }), 400) }
  const projectId = String(body?.projectId || '').trim()
  if (!uuid(projectId)) return erro(msg(req, { pt: 'Link incompleto.', en: 'Incomplete link.' }), 400)

  const acesso = await acessoCalls(req, projectId)
  if (!acesso.ok) return erro(acesso.message, acesso.status)
  const nivel = acesso.metodologia
  if (!nivel) return erro(msg(req, { pt: 'Sem acesso a este módulo.', en: "You don't have access to this module." }), 403)
  const action = body?.action
  if (action !== 'list' && nivel !== 'edit') {
    return erro(msg(req, { pt: 'Sua chave só permite ver a metodologia.', en: 'Your key only allows viewing the methodology.' }), 403)
  }
  const pid = encodeURIComponent(projectId)

  if (action === 'list') {
    const { data, ok } = await sb(`/calls_metodologias?project_id=eq.${pid}&select=${COLS}&order=nome.asc`)
    if (!ok) return erro(msg(req, { pt: 'Erro ao carregar as metodologias.', en: 'Failed to load methodologies.' }), 500)
    return json({ metodologias: data, padroes: METODOLOGIAS_PADRAO, nivel })
  }

  if (action === 'apagar') {
    if (!uuid(body?.id)) return erro(msg(req, { pt: 'Metodologia inválida.', en: 'Invalid methodology.' }), 400)
    const { data, ok } = await sb(`/calls_metodologias?id=eq.${encodeURIComponent(body.id)}&project_id=eq.${pid}&select=id`, { method: 'DELETE' })
    if (!ok) return erro(msg(req, { pt: 'Erro ao apagar.', en: 'Failed to delete.' }), 500)
    if (!data.length) return erro(msg(req, { pt: 'Metodologia não encontrada.', en: 'Methodology not found.' }), 404)
    return json({ ok: true })
  }

  if (action === 'salvar' || action === 'rubricas') {
    const m = body?.metodologia || {}
    // As rubricas só precisam de critérios com nome: a metodologia pode estar sem nome e tipo ainda.
    const v = validarMetodologia(action === 'rubricas'
      ? { ...m, nome: m.nome || '—', tipo: TIPOS_METODOLOGIA.includes(m.tipo) ? m.tipo : 'universal' }
      : m)
    if (!v.ok) return erro(msg(req, ERROS_VALIDACAO[v.codigo]), 400)
    if (action === 'rubricas') return gerarRubricas(req, v.valor, body?.ids)
    return salvar(req, body, v.valor, acesso, projectId)
  }

  return erro(msg(req, { pt: 'Ação desconhecida.', en: 'Unknown action.' }), 400)
}

async function salvar(req, body, valor, acesso, projectId) {
  const pid = encodeURIComponent(projectId)
  const agora = new Date().toISOString()
  const autoria = { atualizado_por: acesso.autor, atualizado_por_nome: acesso.autorNome, updated_at: agora }

  if (!body?.id) {
    const { data, ok } = await sb('/calls_metodologias', {
      method: 'POST',
      body: JSON.stringify({ ...valor, ...autoria, project_id: projectId, criado_por: acesso.autor }),
      headers: { Accept: 'application/vnd.pgrst.object+json' },
    })
    if (!ok) return erro(msg(req, { pt: 'Erro ao criar a metodologia.', en: 'Failed to create the methodology.' }), 500)
    return json({ metodologia: pick(data) })
  }

  if (!uuid(body.id) || !body?.versao) return erro(msg(req, { pt: 'Metodologia inválida.', en: 'Invalid methodology.' }), 400)
  // Grava só se ninguém gravou depois que esta tela leu (o time e o cliente editam a mesma linha).
  const filtro = `id=eq.${encodeURIComponent(body.id)}&project_id=eq.${pid}&updated_at=eq.${encodeURIComponent(body.versao)}`
  const { data, ok } = await sb(`/calls_metodologias?${filtro}&select=${COLS}`, { method: 'PATCH', body: JSON.stringify({ ...valor, ...autoria }) })
  if (!ok) return erro(msg(req, { pt: 'Erro ao salvar a metodologia.', en: 'Failed to save the methodology.' }), 500)
  if (!data.length) {
    return erro(msg(req, {
      pt: 'Alguém salvou esta metodologia enquanto você editava. Recarregue para ver a versão nova (suas mudanças não foram gravadas).',
      en: 'Someone saved this methodology while you were editing. Reload to see the new version (your changes were not saved).',
    }), 409)
  }
  return json({ metodologia: data[0] })
}

const pick = (row) => Object.fromEntries(COLS.split(',').map((k) => [k, row?.[k] ?? null]))

// shortcut: sem teto de uso (cada geração custa centavos e só quem tem `edit` chama);
// se alguém abusar, contar como o teto diário da análise.
async function gerarRubricas(req, metodologia, ids) {
  if (!process.env.ANTHROPIC_API_KEY) return erro(msg(req, { pt: 'IA não configurada no servidor.', en: 'AI is not configured on the server.' }), 500)
  const alvo = Array.isArray(ids) && ids.length ? ids.filter((i) => metodologia.criterios.some((c) => c.id === i)) : null
  if (alvo && !alvo.length) return erro(msg(req, { pt: 'Nenhum critério para gerar.', en: 'No criteria to generate.' }), 400)
  const { system, user, schema } = pedidoRubricas(metodologia, { ids: alvo, idioma: idiomaDe(req) })
  const resp = await claudeJson({ model: MODELO_CALLS, system, user, schema, maxTokens: 16000, effort: 'medium' })
  if (!resp.ok) {
    return erro(msg(req, resp.codigo === 'sobrecarga'
      ? { pt: 'A IA está sobrecarregada. Tente de novo em alguns minutos.', en: 'The AI is overloaded. Try again in a few minutes.' }
      : { pt: 'Não foi possível gerar as rubricas. Tente de novo.', en: 'Could not generate the rubrics. Try again.' }), 502)
  }
  try {
    return json({ rubricas: lerRubricas(resp.texto) })
  } catch (e) {
    console.error('[calls-metodologia] rubricas', e.message, `${resp.texto.length} caracteres`)
    return erro(msg(req, { pt: 'Não foi possível gerar as rubricas. Tente de novo.', en: 'Could not generate the rubrics. Try again.' }), 502)
  }
}
