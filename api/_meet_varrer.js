// Busca das reuniões do Meet. Roda a cada 10 min: pg_cron do Supabase (migration 177) → GET /api/ata-ia.
// Fica dentro da ata-ia porque o plano Hobby da Vercel só aceita 12 funções Node por deploy.
// Para cada pessoa do time com conta no
// Workspace (profiles.google_chat_id), lista as reuniões do Meet que ela organizou e terminaram nas
// últimas 26 h, registra as novas em meet_reunioes e trata as que esperam transcrição:
//   transcrição pronta + cliente achado → ata + aviso no grupo do cliente no Chat (api/_meet.js)
//   pronta sem cliente → `sem_cliente` (alguém de fora convidado ou presente) ou `interna` (só gente da casa)
//   título cita o cliente, mas só o time participou → `sem_cliente`: alguém decide se é ata dele
//   com anotações do Gemini: a ata é elas na íntegra (api/_ata_anotacoes.js), mesmo havendo transcrição
//   sem nenhuma das duas 1 h depois do fim, ou não ficou pronta em 24 h → `sem_transcricao`
//   com anotações que o Google não deixou ler → `sem_transcricao` com `erro` começando por SEM_ACESSO
// No máximo MAX_ATAS atas com IA por rodada (cada uma leva de 20 s a 1 min); o resto fica para a próxima.
// Reuniões antigas: listarHistorico e gerarHistorico, no fim do arquivo.
import { sb } from './_http.js'
import {
  tokenDe, reunioesEncerradas, reunioesDaAgenda, detalhesDaReuniao, transcricaoDaReuniao, criarAtaDaReuniao,
  perfisAtivos, dominiosExternos, genteDeFora, clientesDaReuniao, mapaDeDominios, participantesDaReuniao, anotacoesDaReuniao, textoDasAnotacoes, gravacoesDaReuniao, AVISO_ANOTACOES,
} from './_meet.js'

const MAX_ATAS = 3
const JANELA_H = 26
const RECENTE_H = 48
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

const novoResumo = () => ({ pessoas: 0, novas: 0, atas: 0, sem_cliente: 0, internas: 0, sem_transcricao: 0, anotacoes: 0, anotacoes_sem_acesso: 0, aguardando: 0, erros: [] })
const quemOrganiza = async () => (await perfisAtivos()).filter((p) => p.google_chat_id && p.email)
const iso = (ms) => new Date(ms).toISOString()

// Roda `fn(pessoa, token)` para cada um. Conta sem Meet ou fora da delegação não trava as outras.
async function porPessoa(pessoas, resumo, fn) {
  for (const p of pessoas) {
    try {
      await fn(p, await tokenDe(p.email))
      resumo.pessoas++
    } catch (e) {
      if (resumo.erros.length < 10) resumo.erros.push(`${p.email}: ${e.message}`)
    }
  }
}

const LOTE = 50

/** Registra as reuniões do Meet (conferenceRecords) que ainda não estão em meet_reunioes. */
async function registrarDoMeet(p, token, recs, resumo) {
  if (!recs.length) return
  // em lotes: quem tem muitas reuniões no mês passava do tamanho máximo da URL
  const jaVistas = new Set()
  for (let i = 0; i < recs.length; i += LOTE) {
    const { data, ok } = await sb(`/meet_reunioes?conferencia=in.(${recs.slice(i, i + LOTE).map((r) => `"${r.name}"`).join(',')})&select=conferencia`)
    if (!ok) throw new Error('ler meet_reunioes')
    for (const v of data) jaVistas.add(v.conferencia)
  }
  for (const rec of recs.filter((r) => r.endTime && !jaVistas.has(r.name))) {
    const d = await detalhesDaReuniao(token, rec)
    await registrar(p, [{ conferencia: rec.name, codigo: d.codigo, titulo: d.titulo, inicio: rec.startTime, fim: rec.endTime, convidados: d.convidados }], resumo)
  }
}

async function registrar(p, reunioes, resumo) {
  if (!reunioes.length) return
  const { data } = await sb('/meet_reunioes?on_conflict=conferencia', {
    method: 'POST', prefer: 'return=representation,resolution=ignore-duplicates',
    body: JSON.stringify(reunioes.map((r) => ({ ...r, organizador_id: p.id, organizador_email: p.email }))),
  })
  resumo.novas += data?.length || 0
}

// O que tratarFila precisa saber de todo mundo, lido uma vez por rodada.
async function contexto(pessoas) {
  const { data: dom } = await sb('/meet_dominios?select=dominio,project_id')
  const { data: projetos } = await sb('/projects_v2?select=id,company_name&churn_date=is.null')
  return {
    casa: [...new Set(pessoas.map((p) => p.email.split('@')[1].toLowerCase()))],
    mapa: mapaDeDominios(dom),
    projetos: projetos || [],
    membros: await perfisAtivos(),
  }
}

/** Transcrição, anotações e gravação da reunião. As da Agenda já vieram com os documentos em `links`. */
async function materialDaReuniao(r) {
  if (r.conferencia.startsWith('agenda/')) {
    const de = (tipo) => (r.links?.documentos || []).filter((d) => d.tipo === tipo)
    const notas = de('anotacoes')
    const texto = await textoDasAnotacoes(r.organizador_email, de('transcricao').map((d) => d.id)).catch(() => '')
    return {
      t: { estado: texto ? 'pronta' : 'nenhuma', texto, documentos: de('transcricao').map((d) => d.url), nomes: r.convidados || [] },
      a: { estado: notas.length ? 'pronta' : 'nenhuma', documentos: notas },
      g: { estado: 'nenhuma', urls: [] },
    }
  }
  const token = await tokenDe(r.organizador_email)
  const rec = { name: r.conferencia, startTime: r.inicio }
  const t = await transcricaoDaReuniao(token, rec)
  // com a transcrição em mãos, falhar nas anotações ou na gravação não impede a ata
  const opcional = (vazio) => (e) => { console.warn('[meet] extra:', r.conferencia, e.message); return vazio }
  const a = await anotacoesDaReuniao(token, rec).catch((e) => { if (t.estado !== 'pronta') throw e; return opcional({ estado: 'nenhuma', documentos: [] })(e) })
  const g = await gravacoesDaReuniao(token, rec).catch(opcional({ estado: 'nenhuma', urls: [] }))
  return { t, a, g, nomes: async () => Object.values(await participantesDaReuniao(token, rec)) }
}

/**
 * Gera a ata (ou marca o motivo de não gerar) de cada reunião da fila. `avisar`: aviso no grupo do cliente no Chat.
 * Para quando chega a `maxIA` atas escritas pela IA ou ao instante `ate`; o resto fica para a próxima chamada.
 */
async function tratarFila(fila, { casa, mapa, projetos, membros }, resumo, { avisar, maxIA = Infinity, ate = Infinity }) {
  const marcar = (r, patch) => sb(`/meet_reunioes?id=eq.${enc(r.id)}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }) })
  let comIA = 0
  for (const r of fila) {
    if (Date.now() > ate) { resumo.aguardando++; continue }
    try {
      const { t, a, g, nomes: buscarNomes } = await materialDaReuniao(r)
      const temTranscricao = t.estado === 'pronta'
      const pronta = temTranscricao || a.estado === 'pronta'
      const passou = Date.now() - new Date(r.fim).getTime()
      // já dá para gerar, mas falta o resto ficar pronto: espera até 2 h para a ata sair com todos os links
      const gerando = [t, a, g].some((x) => x.estado === 'aguardando')
      if ((gerando && passou < (pronta ? 2 : 24) * 3600e3) || (!pronta && !gerando && passou < 3600e3)) { resumo.aguardando++; continue }
      if (!pronta) { await marcar(r, { status: 'sem_transcricao' }); resumo.sem_transcricao++; continue }

      const dominios = dominiosExternos(r.convidados || [], casa)
      // cliente já posto na linha (histórico conferido antes de gerar) vale mais que o título e o domínio
      let clientes = r.project_id ? [r.project_id] : clientesDaReuniao({ dominios, titulo: r.titulo }, mapa, projetos, membros.map((m) => m.name))
      const nomes = t.nomes || [...new Set(await buscarNomes())]
      const fora = genteDeFora({ convidados: r.convidados || [], nomes, casa, membros })
      const soDoTime = clientes.length > 0 && !r.project_id && !fora.convidado && !fora.entrou
      if (soDoTime) clientes = []
      if (!clientes.length && !soDoTime && !dominios.length && !fora.entrou) { await marcar(r, { status: 'interna', links: null }); resumo.internas++; continue }

      let anotacoes = null
      if (a.estado === 'pronta') {
        try {
          anotacoes = await textoDasAnotacoes(r.organizador_email, a.documentos.map((d) => d.id)) || null
          if (anotacoes) resumo.anotacoes++
        } catch (e) {
          resumo.anotacoes_sem_acesso++
          if (temTranscricao) console.warn('[meet] extra:', r.conferencia, e.message)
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
      if (!clientes.length) { await marcar(r, { status: 'sem_cliente', ...pronto }); resumo.sem_cliente++; continue }
      if (!anotacoes && comIA >= maxIA) { resumo.aguardando++; continue }
      if (!anotacoes) comIA++
      await criarAtaDaReuniao({ ...r, ...pronto }, clientes, { nomes, avisar })
      resumo.atas++
    } catch (e) {
      await marcar(r, { status: 'erro', erro: String(e.message).slice(0, 500), tentativas: (r.tentativas || 0) + 1 })
      if (resumo.erros.length < 10) resumo.erros.push(`${r.conferencia}: ${e.message}`)
    }
  }
}

const NA_FILA = 'or=(status.eq.aguardando,and(status.eq.erro,tentativas.lt.3))'

export async function varrerMeet() {
  const resumo = novoResumo()
  const pessoas = await quemOrganiza()
  const desde = iso(Date.now() - JANELA_H * 3600e3)
  await porPessoa(pessoas, resumo, async (p, token) => registrarDoMeet(p, token, await reunioesEncerradas(token, desde), resumo))

  const prazo = iso(Date.now() - RECENTE_H * 3600e3)
  resumo.links_completados = await completarLinks(prazo)
  const { data: fila } = await sb(`/meet_reunioes?${NA_FILA}&fim=gte.${enc(prazo)}&order=fim.asc&limit=50&select=*`)
  if (fila?.length) await tratarFila(fila, await contexto(pessoas), resumo, { avisar: true, maxIA: MAX_ATAS })
  return resumo
}

// ─── Histórico ────────────────────────────────────────────────────────────────
// À parte da busca de 10 em 10 min: só mexe em reunião encerrada há mais de RECENTE_H, que ela não olha mais, e não
// manda mensagem. Uma chamada por vez: duas juntas gerariam a mesma ata duas vezes.

/** Registra o que existe, sem gerar nada: 30 dias pela Meet API e, antes disso, os anexos da Agenda (até `dias`). */
export async function listarHistorico(dias) {
  const resumo = novoResumo()
  const agora = Date.now()
  const limiteMeet = iso(agora - 30 * 86400e3)
  const prazo = agora - RECENTE_H * 3600e3
  await porPessoa(await quemOrganiza(), resumo, async (p, token) => {
    await registrarDoMeet(p, token, (await reunioesEncerradas(token, limiteMeet)).filter((r) => r.endTime && new Date(r.endTime).getTime() < prazo), resumo)
    if (dias > 30) await registrar(p, await reunioesDaAgenda(token, iso(agora - dias * 86400e3), limiteMeet), resumo)
  })
  return resumo
}

/** Gera as atas das registradas, da mais nova para a mais antiga, por até 4 min. Chamar de novo até `aguardando` zerar. */
export async function gerarHistorico() {
  const resumo = novoResumo()
  const ate = Date.now() + 240e3
  const { data: fila } = await sb(`/meet_reunioes?${NA_FILA}&fim=lt.${enc(iso(Date.now() - RECENTE_H * 3600e3))}&order=fim.desc&limit=200&select=*`)
  if (fila?.length) await tratarFila(fila, await contexto(await quemOrganiza()), resumo, { avisar: false, ate })
  return resumo
}
