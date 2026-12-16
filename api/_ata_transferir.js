// Ata gerada para o cliente errado → outro cliente (ação `transferir` de api/ata-ia.js). Não é só trocar o
// project_id: a transcrição, os números, o link público e o que a busca do Meet aprendeu também são do cliente.
// Self-check: node scripts/ata_ia.check.mjs
import { sb } from './_http.js'
import { perfisAtivos, squadPorId, dominiosExternos } from './_meet.js'
import { pessoaDoDepartamento } from '../src/lib/tiposTarefa.js'

const enc = encodeURIComponent

/**
 * O que muda na linha da ata. Passo que já virou tarefa fica como está. Nos outros saem lista, status, cycle e
 * relações (são do cliente antigo), e quem estava ali só por ser do departamento no squad antigo dá lugar ao do novo.
 */
export function ataParaOutroCliente(ata, { projectId, retrato, squadAntes, squadDepois, membros = [] }) {
  const { retrato: _antigo, ...template } = ata.template || {}
  return {
    project_id: projectId,
    template: retrato ? { ...template, retrato } : template,
    share_token: null, // o link pode estar com o cliente errado
    next_actions: (ata.next_actions || []).map((p) => {
      if (p.tarefa_id) return p
      const { lista_id: _l, status: _s, ciclo_id: _c, relacoes: _r, ...tarefa } = p.tarefa || {}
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
export async function transferirAta(ata, projectId, retrato) {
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
  if (reunioes?.[0]) await corrigirDominios(reunioes[0], de, projectId, membros).catch((e) => console.error('[ata-ia] domínios', e))
  return data[0]
}

// O convidado que levou a reunião para o cliente errado levaria a próxima também. Domínio que só aparece aqui
// passa para o cliente novo; se outra ata do cliente antigo tem o mesmo domínio (parceiro que atende os dois),
// ele deixa de decidir, e a próxima reunião vai pelo título ou espera alguém escolher.
async function corrigirDominios(reuniao, de, para, membros) {
  const casa = [...new Set(membros.map((m) => m.email?.split('@')[1]).filter(Boolean))]
  const dominios = dominiosExternos(reuniao.convidados || [], casa)
  if (!dominios.length) return
  const { data: aprendidos } = await sb('/meet_dominios?select=dominio,project_id')
  const { data: outras } = await sb(`/meet_reunioes?project_id=eq.${enc(de)}&status=eq.ata&select=convidados&limit=500`)
  const doAntigo = new Set(dominiosExternos((outras || []).flatMap((r) => r.convidados || []), casa))
  for (const dominio of dominios) {
    const atual = aprendidos?.find((d) => d.dominio === dominio)?.project_id
    if (atual && atual !== de) continue // é de um terceiro cliente: não mexe
    if (doAntigo.has(dominio)) {
      if (atual) await sb(`/meet_dominios?dominio=eq.${enc(dominio)}`, { method: 'DELETE', prefer: 'return=minimal' })
    } else {
      await sb('/meet_dominios?on_conflict=dominio', { method: 'POST', prefer: 'return=minimal,resolution=merge-duplicates', body: JSON.stringify({ dominio, project_id: para }) })
    }
  }
}
