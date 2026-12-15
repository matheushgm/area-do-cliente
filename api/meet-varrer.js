// GET/POST /api/meet-varrer  (Authorization: Bearer <CRON_SECRET>)
//
// Roda a cada 10 min pelo pg_cron do Supabase (migration 177). Para cada pessoa do time com conta no
// Workspace (profiles.google_chat_id), lista as reuniões do Meet que ela organizou e terminaram nas
// últimas 26 h, registra as novas em meet_reunioes e trata as que esperam transcrição:
//   transcrição pronta + cliente achado → ata em rascunho + mensagem ao Account Manager (api/_meet.js)
//   pronta sem cliente → `sem_cliente` (convidado de fora) ou `interna` (só gente da casa)
//   sem transcrição 1 h depois do fim, ou não ficou pronta em 24 h → `sem_transcricao`
// No máximo MAX_ATAS atas por rodada (cada uma leva de 20 s a 1 min na IA); o resto fica para a próxima.
import { json, sb } from './_http.js'
import {
  tokenDe, reunioesEncerradas, detalhesDaReuniao, transcricaoDaReuniao, criarAtaDaReuniao,
  perfisAtivos, dominiosExternos, clienteDaReuniao,
} from './_meet.js'

export const config = { maxDuration: 300 }

const MAX_ATAS = 3
const JANELA_H = 26
const enc = encodeURIComponent
const env = (n) => String(process.env[n] || '').trim().replace(/\\n$/, '')

async function rodar() {
  const resumo = { pessoas: 0, novas: 0, atas: 0, sem_cliente: 0, internas: 0, sem_transcricao: 0, aguardando: 0, erros: [] }
  const agora = Date.now()
  const desde = new Date(agora - JANELA_H * 3600e3).toISOString()
  const pessoas = (await perfisAtivos()).filter((p) => p.google_chat_id && p.email)
  const casa = [...new Set(pessoas.map((p) => p.email.split('@')[1].toLowerCase()))]

  // 1) reuniões novas de cada organizador
  for (const p of pessoas) {
    let token, recs
    try {
      token = await tokenDe(p.email)
      recs = await reunioesEncerradas(token, desde)
    } catch (e) {
      // conta sem Meet ou fora da delegação: não trava as outras
      if (resumo.erros.length < 10) resumo.erros.push(`${p.email}: ${e.message}`)
      continue
    }
    resumo.pessoas++
    if (!recs.length) continue
    const { data: vistas } = await sb(`/meet_reunioes?conferencia=in.(${recs.map((r) => `"${r.name}"`).join(',')})&select=conferencia`)
    const jaVistas = new Set((vistas || []).map((v) => v.conferencia))
    for (const rec of recs.filter((r) => r.endTime && !jaVistas.has(r.name))) {
      const d = await detalhesDaReuniao(token, rec)
      await sb('/meet_reunioes?on_conflict=conferencia', {
        method: 'POST', prefer: 'return=minimal,resolution=ignore-duplicates',
        body: JSON.stringify({
          conferencia: rec.name, codigo: d.codigo, organizador_id: p.id, organizador_email: p.email,
          titulo: d.titulo, inicio: rec.startTime, fim: rec.endTime, convidados: d.convidados,
        }),
      })
      resumo.novas++
    }
  }

  // 2) as que esperam transcrição (ou falharam ao gerar, até 3 vezes)
  const { data: fila } = await sb(`/meet_reunioes?or=(status.eq.aguardando,and(status.eq.erro,tentativas.lt.3))&fim=gte.${enc(new Date(agora - 48 * 3600e3).toISOString())}&order=fim.asc&limit=50&select=*`)
  if (!fila?.length) return resumo
  const { data: dom } = await sb('/meet_dominios?select=dominio,project_id')
  const mapa = Object.fromEntries((dom || []).map((d) => [d.dominio, d.project_id]))
  const { data: projetos } = await sb('/projects_v2?select=id,company_name&churn_date=is.null')
  const marcar = (r, patch) => sb(`/meet_reunioes?id=eq.${enc(r.id)}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }) })

  for (const r of fila) {
    try {
      const token = await tokenDe(r.organizador_email)
      const t = await transcricaoDaReuniao(token, { name: r.conferencia, startTime: r.inicio })
      const passou = agora - new Date(r.fim).getTime()
      if (t.estado !== 'pronta') {
        if ((t.estado === 'nenhuma' && passou > 3600e3) || passou > 24 * 3600e3) { await marcar(r, { status: 'sem_transcricao' }); resumo.sem_transcricao++ } else resumo.aguardando++
        continue
      }
      const dominios = dominiosExternos(r.convidados || [], casa)
      const projectId = clienteDaReuniao({ dominios, titulo: r.titulo }, mapa, projetos || [])
      if (!projectId) {
        if (dominios.length) { await marcar(r, { status: 'sem_cliente', transcricao: t.texto }); resumo.sem_cliente++ } else { await marcar(r, { status: 'interna' }); resumo.internas++ }
        continue
      }
      if (resumo.atas >= MAX_ATAS) { resumo.aguardando++; continue }
      await criarAtaDaReuniao({ ...r, transcricao: t.texto }, projectId, { nomes: t.nomes })
      resumo.atas++
    } catch (e) {
      await marcar(r, { status: 'erro', erro: String(e.message).slice(0, 500), tentativas: (r.tentativas || 0) + 1 })
      if (resumo.erros.length < 10) resumo.erros.push(`${r.conferencia}: ${e.message}`)
    }
  }
  return resumo
}

async function handler(req) {
  const segredo = env('CRON_SECRET')
  const token = String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!segredo || token !== segredo) return json({ error: 'Não autorizado.' }, 401)
  try {
    const resumo = await rodar()
    console.log('[meet-varrer]', JSON.stringify(resumo))
    return json({ ok: true, ...resumo })
  } catch (e) {
    console.error('[meet-varrer]', e)
    return json({ ok: false, error: e.message }, 500)
  }
}

export const GET = handler
export const POST = handler
