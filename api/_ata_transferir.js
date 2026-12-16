// De quais clientes é a ata: os outros projetos dela (ação `projetos` de api/ata-ia.js) e a troca do principal quando
// ela foi para o cliente errado (ação `transferir`). Transferir não é só trocar o
// project_id: a transcrição, os números, o link público e o que a busca do Meet aprendeu também são do cliente.
// Self-check: node scripts/ata_ia.check.mjs
import { sb } from './_http.js'
import { perfisAtivos, squadPorId, dominiosExternos, mapaDeDominios } from './_meet.js'
import { pessoaDoDepartamento } from '../src/lib/tiposTarefa.js'

const enc = encodeURIComponent

/**
 * O que muda na linha da ata. Passo que já virou tarefa fica como está. Nos outros saem lista, status e
 * relações (são do cliente antigo; com outros projetos na ata a lista fica, porque pode ser de um deles, e a tela
 * ignora a que não é de nenhum), e quem estava ali só por ser do departamento no squad antigo dá lugar ao do novo.
 */
export function ataParaOutroCliente(ata, { projectId, retrato, squadAntes, squadDepois, membros = [] }) {
  const { retrato: _antigo, ...template } = ata.template || {}
  const outros = (ata.outros_projetos || []).filter((id) => id !== projectId)
  return {
    project_id: projectId,
    outros_projetos: outros,
    template: retrato ? { ...template, retrato } : template,
    share_token: null, // o link pode estar com o cliente errado
    next_actions: (ata.next_actions || []).map((p) => {
      if (p.tarefa_id) return p
      const { lista_id, status, relacoes: _r, ...tarefa } = p.tarefa || {}
      if (outros.length && lista_id) Object.assign(tarefa, { lista_id, status })
      const novo = { ...p, ...(p.tarefa && { tarefa }) }
      const departamento = tarefa.departamento?.[0]
      const antes = departamento && pessoaDoDepartamento(squadAntes, departamento)
      if (p.lado !== 'cliente' && antes && p.responsaveis?.length === 1 && p.responsaveis[0] === antes) {
        const pessoa = membros.find((m) => m.id === pessoaDoDepartamento(squadDepois, departamento))
        novo.responsaveis = pessoa ? [pessoa.id] : []
        novo.owner = pessoa?.name || ''
      }
      return novo
    }),
  }
}

/** Transfere e devolve a ata, ou null se ela mudou de cliente no meio do caminho. */
export async function transferirAta(ata, projectId, retrato, gere) {
  const de = ata.project_id
  const { data: projetos } = await sb(`/projects_v2?id=in.(${enc(de)},${enc(projectId)})&select=id,squad`)
  const squadDe = (id) => squadPorId(projetos?.find((p) => p.id === id)?.squad)
  const [squadAntes, squadDepois, membros] = await Promise.all([squadDe(de), squadDe(projectId), perfisAtivos()])
  const agora = new Date().toISOString()

  const { data, ok } = await sb(`/meeting_minutes?id=eq.${enc(ata.id)}&project_id=eq.${enc(de)}`, {
    method: 'PATCH',
    body: JSON.stringify({ ...ataParaOutroCliente(ata, { projectId, retrato, squadAntes, squadDepois, membros }), updated_at: agora }),
  })
  if (!ok) throw new Error(`transferir ata: ${JSON.stringify(data).slice(0, 200)}`)
  if (!data?.length) return null

  const t = await sb(`/meeting_transcricoes?minute_id=eq.${enc(ata.id)}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ project_id: projectId }) })
  if (!t.ok) console.error('[ata-ia] a transcrição não acompanhou a ata', ata.id)
  const { data: reunioes } = await sb(`/meet_reunioes?minute_id=eq.${enc(ata.id)}`, { method: 'PATCH', body: JSON.stringify({ project_id: projectId, updated_at: agora }) })
  if (reunioes?.[0]) await ajustarDominios(reunioes[0].convidados, { entram: [projectId], saem: [de], ataId: ata.id, gere }).catch((e) => console.error('[ata-ia] domínios', e))
  return data[0]
}

/** Liga a ata a outros projetos além do principal. `ata` = { id, project_id, outros_projetos }. Devolve a ata. */
export async function ligarProjetos(ata, outros, gere) {
  const { data, ok } = await sb(`/meeting_minutes?id=eq.${enc(ata.id)}&project_id=eq.${enc(ata.project_id)}`, {
    method: 'PATCH', body: JSON.stringify({ outros_projetos: outros, updated_at: new Date().toISOString() }),
  })
  if (!ok) throw new Error(`ligar projetos: ${JSON.stringify(data).slice(0, 200)}`)
  if (!data?.length) return null
  const antes = ata.outros_projetos || []
  const { data: reunioes } = await sb(`/meet_reunioes?minute_id=eq.${enc(ata.id)}&select=convidados`)
  if (reunioes?.[0]) {
    // o principal entra junto: ata achada pelo título ainda não tinha ensinado o domínio dela
    await ajustarDominios(reunioes[0].convidados, { entram: [ata.project_id, ...outros], saem: antes.filter((id) => !outros.includes(id)), ataId: ata.id, gere })
      .catch((e) => console.error('[ata-ia] domínios', e))
  }
  return data[0]
}

/**
 * O que a busca do Meet aprende: de quais projetos é o domínio de cada convidado. Domínio com um projeto só decide
 * sozinho; com vários, vale o título ou alguém escolhe. Domínio que já é só de clientes de fora desta mudança não
 * é mexido. `saem` perde o domínio, a não ser que outra ata dele o tenha ou que o domínio seja de um grupo (também
 * de projeto de fora da mudança): ali ele continua sendo opção.
 * `gere(id)` = quem pediu gere o projeto? Domínio que já é de um projeto que a pessoa não gere não é mexido: senão
 * ligar e desligar um cliente alheio faria as reuniões dele caírem no projeto dela.
 */
export async function ajustarDominios(convidados, { entram, saem = [], ataId = null, gere }) {
  const casa = [...new Set((await perfisAtivos()).map((m) => m.email?.split('@')[1]).filter(Boolean))]
  const externos = dominiosExternos(convidados || [], casa)
  if (!externos.length) return
  const { data, ok } = await sb('/meet_dominios?select=dominio,project_id')
  if (!ok) throw new Error('ler meet_dominios')
  const mapa = mapaDeDominios(data)
  const donos = (d) => mapa[d] || []
  const daMudanca = new Set([...entram, ...saem])
  const dominios = []
  for (const d of externos) {
    const pode = await Promise.all(donos(d).map(gere))
    if (pode.every(Boolean)) dominios.push(d)
  }

  const novos = dominios.filter((d) => !donos(d).length || donos(d).some((id) => daMudanca.has(id)))
    .flatMap((dominio) => entram.filter((id) => !donos(dominio).includes(id)).map((project_id) => ({ dominio, project_id })))
  if (novos.length) await sb('/meet_dominios?on_conflict=dominio,project_id', { method: 'POST', prefer: 'return=minimal,resolution=ignore-duplicates', body: JSON.stringify(novos) })

  for (const id of saem) {
    const doProjeto = dominios.filter((d) => donos(d).includes(id) && donos(d).every((x) => daMudanca.has(x)))
    if (!doProjeto.length) continue
    const { data: outras, ok: leu } = await sb(`/meeting_minutes?or=(project_id.eq.${enc(id)},outros_projetos.cs.{${enc(id)}})&id=neq.${enc(ataId)}&select=reunioes:meet_reunioes(convidados)&limit=500`)
    if (!leu) continue
    const seguem = new Set(dominiosExternos(outras.flatMap((a) => (a.reunioes || []).flatMap((r) => r.convidados || [])), casa))
    for (const d of doProjeto.filter((x) => !seguem.has(x))) {
      await sb(`/meet_dominios?project_id=eq.${enc(id)}&dominio=eq.${enc(d)}`, { method: 'DELETE', prefer: 'return=minimal' })
    }
  }
}
