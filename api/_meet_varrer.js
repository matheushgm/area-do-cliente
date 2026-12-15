// Busca das reuniões do Meet. Roda a cada 10 min: pg_cron do Supabase (migration 177) → GET /api/ata-ia.
// Fica dentro da ata-ia porque o plano Hobby da Vercel só aceita 12 funções Node por deploy.
// Para cada pessoa do time com conta no
// Workspace (profiles.google_chat_id), lista as reuniões do Meet que ela organizou e terminaram nas
// últimas 26 h, registra as novas em meet_reunioes e trata as que esperam transcrição:
//   transcrição pronta + cliente achado → ata em rascunho + mensagem ao Account Manager (api/_meet.js)
//   pronta sem cliente → `sem_cliente` (convidado de fora) ou `interna` (só gente da casa)
//   sem transcrição: usa as anotações do Gemini, se houver (lidas só depois de saber que não é reunião interna)
//   sem nenhuma das duas 1 h depois do fim, ou não ficou pronta em 24 h → `sem_transcricao`
//   com anotações que o Google não deixou ler → `sem_transcricao` com `erro` começando por SEM_ACESSO
// No máximo MAX_ATAS atas por rodada (cada uma leva de 20 s a 1 min na IA); o resto fica para a próxima.
import { sb } from './_http.js'
import {
  tokenDe, reunioesEncerradas, detalhesDaReuniao, transcricaoDaReuniao, criarAtaDaReuniao,
  perfisAtivos, dominiosExternos, clienteDaReuniao, participantesDaReuniao, anotacoesDaReuniao, textoDasAnotacoes, gravacoesDaReuniao, AVISO_ANOTACOES,
} from './_meet.js'

const MAX_ATAS = 3
const JANELA_H = 26
const SEM_ACESSO = 'anotacoes_sem_acesso'
const enc = encodeURIComponent

/** { gravacao, documentos: [{ tipo, url }] } a partir da transcrição, das anotações e das gravações. */
const linksDaReuniao = (t, a, g) => ({
  gravacao: g.urls[0] || null,
  documentos: [
    ...a.documentos.map((d) => ({ tipo: 'anotacoes', url: d.url })),
    ...(t.documentos || []).map((url) => ({ tipo: 'transcricao', url })),
    ...g.urls.slice(1).map((url) => ({ tipo: 'gravacao', url })),
  ],
})

/** Atas do Meet das últimas 48 h ainda sem `ia.documentos`: grava os links, uma vez só, sem mexer no resto. */
export async function completarLinks(desde) {
  const { data } = await sb(`/meet_reunioes?status=eq.ata&fim=gte.${enc(desde)}&select=conferencia,inicio,organizador_email,ata:meeting_minutes(id,recording_url,ia)`)
  let completadas = 0
  for (const r of (data || []).filter((x) => x.ata && !x.ata.ia?.documentos)) {
    try {
      const token = await tokenDe(r.organizador_email)
      const rec = { name: r.conferencia, startTime: r.inicio }
      const links = linksDaReuniao(await transcricaoDaReuniao(token, rec), await anotacoesDaReuniao(token, rec), await gravacoesDaReuniao(token, rec))
      const { ok } = await sb(`/meeting_minutes?id=eq.${enc(r.ata.id)}&ia->documentos=is.null`, {
        method: 'PATCH', prefer: 'return=minimal',
        body: JSON.stringify({ ia: { ...r.ata.ia, documentos: links.documentos }, ...(!r.ata.recording_url && links.gravacao ? { recording_url: links.gravacao } : {}) }),
      })
      if (ok) completadas++
    } catch (e) { console.warn('[meet] links:', r.conferencia, e.message) }
  }
  return completadas
}

export async function varrerMeet() {
  const resumo = { pessoas: 0, novas: 0, atas: 0, sem_cliente: 0, internas: 0, sem_transcricao: 0, anotacoes: 0, anotacoes_sem_acesso: 0, aguardando: 0, erros: [] }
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

  const prazo = new Date(agora - 48 * 3600e3).toISOString()
  resumo.links_completados = await completarLinks(prazo)

  // 2) as que esperam transcrição (ou falharam ao gerar, até 3 vezes)
  const { data: fila } = await sb(`/meet_reunioes?or=(status.eq.aguardando,and(status.eq.erro,tentativas.lt.3))&fim=gte.${enc(prazo)}&order=fim.asc&limit=50&select=*`)
  if (!fila?.length) return resumo
  const { data: dom } = await sb('/meet_dominios?select=dominio,project_id')
  const mapa = Object.fromEntries((dom || []).map((d) => [d.dominio, d.project_id]))
  const { data: projetos } = await sb('/projects_v2?select=id,company_name&churn_date=is.null')
  const marcar = (r, patch) => sb(`/meet_reunioes?id=eq.${enc(r.id)}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }) })

  for (const r of fila) {
    try {
      const token = await tokenDe(r.organizador_email)
      const rec = { name: r.conferencia, startTime: r.inicio }
      const t = await transcricaoDaReuniao(token, rec)
      const temTranscricao = t.estado === 'pronta'
      // com a transcrição em mãos, falhar nas anotações ou na gravação não impede a ata
      const opcional = (vazio) => (e) => { console.warn('[meet] extra:', r.conferencia, e.message); return vazio }
      const a = await anotacoesDaReuniao(token, rec).catch((e) => { if (!temTranscricao) throw e; return opcional({ estado: 'nenhuma', documentos: [] })(e) })
      const g = await gravacoesDaReuniao(token, rec).catch(opcional({ estado: 'nenhuma', urls: [] }))
      const pronta = temTranscricao || a.estado === 'pronta'
      const passou = agora - new Date(r.fim).getTime()
      // já dá para gerar, mas falta o resto ficar pronto: espera até 2 h para a ata sair com todos os links
      const gerando = [t, a, g].some((x) => x.estado === 'aguardando')
      if ((gerando && passou < (pronta ? 2 : 24) * 3600e3) || (!pronta && !gerando && passou < 3600e3)) { resumo.aguardando++; continue }
      if (!pronta) { await marcar(r, { status: 'sem_transcricao' }); resumo.sem_transcricao++; continue }

      const dominios = dominiosExternos(r.convidados || [], casa)
      const projectId = clienteDaReuniao({ dominios, titulo: r.titulo }, mapa, projetos || [])
      if (!projectId && !dominios.length) { await marcar(r, { status: 'interna' }); resumo.internas++; continue }
      if (projectId && resumo.atas >= MAX_ATAS) { resumo.aguardando++; continue }

      let anotacoes = null
      if (a.estado === 'pronta') {
        try {
          anotacoes = await textoDasAnotacoes(r.organizador_email, a.documentos.map((d) => d.id)) || null
          if (anotacoes) resumo.anotacoes++
        } catch (e) {
          resumo.anotacoes_sem_acesso++
          if (temTranscricao) opcional(null)(e)
          // 4xx (fora 429): escopo não liberado, API do Docs desligada ou documento apagado. Tentar de novo não muda.
          else if (e.status >= 400 && e.status < 500 && e.status !== 429) {
            await marcar(r, { status: 'sem_transcricao', erro: `${SEM_ACESSO}: ${e.message}`.slice(0, 500) })
            continue
          } else throw e
        }
      }
      if (!temTranscricao && !anotacoes) { await marcar(r, { status: 'sem_transcricao' }); resumo.sem_transcricao++; continue }
      const pronto = {
        transcricao: temTranscricao ? t.texto : `${AVISO_ANOTACOES}\n\n${anotacoes}`,
        anotacoes,
        links: linksDaReuniao(t, a, g),
      }
      if (!projectId) { await marcar(r, { status: 'sem_cliente', ...pronto }); resumo.sem_cliente++; continue }
      const nomes = t.nomes || [...new Set(Object.values(await participantesDaReuniao(token, rec)))]
      await criarAtaDaReuniao({ ...r, ...pronto }, projectId, { nomes })
      resumo.atas++
    } catch (e) {
      await marcar(r, { status: 'erro', erro: String(e.message).slice(0, 500), tentativas: (r.tentativas || 0) + 1 })
      if (resumo.erros.length < 10) resumo.erros.push(`${r.conferencia}: ${e.message}`)
    }
  }
  return resumo
}
