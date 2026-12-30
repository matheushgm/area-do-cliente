// Envia as notificações (tabela notifications, gravadas pelos gatilhos das tarefas) como mensagem
// direta do app VertaTask no Google Chat. Formato e estados na migration 156.
// Chamado no fim de /api/tarefas-push (depois de cada escrita do front), a cada 10 min em GET /api/ata-ia (é o que
// entrega o aviso de campanha, que não nasce de uma tela) e na rodada de /api/tarefas-sync. `sb` = cliente supabase-js com a chave de serviço.
import { credencialChat, tokenChat, dmDe, enviarMensagem } from './_gchat.js'

const VALIDADE_MS = 2 * 60 * 60 * 1000 // parada na fila mais que isso (Chat fora, função sem chave): não manda
const NOVA_TENTATIVA_MS = 30 * 60 * 1000 // erro do Chat: tenta de novo na próxima chamada até 30 min

const TEXTOS = {
  pt: {
    tarefa_mencao: (a, t) => `${a} mencionou você em “${t}”`,
    tarefa_comentario: (a, t) => `${a} comentou em “${t}”`,
    tarefa_atribuida: (a, t) => `${a} atribuiu “${t}” a você`,
    otimizacao_campanha: (campanha) => `A campanha “${campanha}” está com um anúncio só, e ele passou do custo de corte`,
    otimizacao_corpo: (anuncio) => `O agente não pausou “${anuncio}” para a campanha não parar. Peça criativos novos, ou aprove na Central para desativar a campanha e suba outra.`,
    abrirCentral: 'Abrir Otimizações',
    alguem: 'Alguém', semTitulo: 'uma tarefa', vence: 'vence', abrir: 'Abrir tarefa',
  },
  en: {
    tarefa_mencao: (a, t) => `${a} mentioned you on “${t}”`,
    tarefa_comentario: (a, t) => `${a} commented on “${t}”`,
    tarefa_atribuida: (a, t) => `${a} assigned “${t}” to you`,
    otimizacao_campanha: (campanha) => `The campaign “${campanha}” is down to one ad, and it is over the cut-off cost`,
    otimizacao_corpo: (anuncio) => `The agent did not pause “${anuncio}”, so the campaign keeps running. Ask for new creatives, or approve it in Optimizations to turn the campaign off and launch another.`,
    abrirCentral: 'Open Optimizations',
    alguem: 'Someone', semTitulo: 'a task', vence: 'due', abrir: 'Open task',
  },
}
const ICONE = { tarefa_mencao: '💬', tarefa_comentario: '💬', tarefa_atribuida: '👤', otimizacao_campanha: '⚠️' }

const origem = () => { try { return new URL(process.env.GWORKSPACE_AUDIENCE).origin } catch { return 'https://app.revenuelab.com.br' } }
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const ddmm = (iso, locale) => iso ? new Date(iso).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }) : null

/** A mensagem do Chat para uma notificação (puro, testável). */
export function montarMensagem(n, { idioma = 'pt', autor, tarefa, cliente, vencimento } = {}) {
  const T = TEXTOS[idioma] || TEXTOS.pt
  // Campanha com um anúncio só (gatilho avisar_campanha_parando, migration 193): não é de tarefa, os dados vêm em n.data.
  const campanha = n.type === 'otimizacao_campanha'
  const frase = campanha ? T.otimizacao_campanha(n.data?.campanha || n.title) : (T[n.type] || T.tarefa_comentario)(autor || T.alguem, tarefa || T.semTitulo)
  const rodape = [cliente, vencimento && `${T.vence} ${ddmm(vencimento, idioma === 'en' ? 'en-US' : 'pt-BR')}`].filter(Boolean).join(' · ')
  const trecho = campanha ? T.otimizacao_corpo(n.data?.anuncio || '') : n.type === 'tarefa_atribuida' ? null : String(n.body || '').trim().slice(0, 280)
  const widgets = [{ decoratedText: { text: `${ICONE[n.type] || '🔔'} <b>${esc(frase)}</b>`, ...(rodape ? { bottomLabel: rodape } : {}), wrapText: true } }]
  if (trecho) widgets.push({ textParagraph: { text: esc(trecho) } })
  // só caminho do próprio app ("//outro.site" viraria outro host)
  const caminho = /^\/(?![/\\])/.test(n.link || '') ? n.link : '/tarefas'
  widgets.push({ buttonList: { buttons: [{ text: campanha ? T.abrirCentral : T.abrir, onClick: { openLink: { url: `${origem()}${caminho}` } } }] } })
  return { fallbackText: `${frase}${trecho ? `: ${trecho}` : ''}`, cardsV2: [{ cardId: `n-${n.id}`, card: { sections: [{ widgets }] } }] }
}

export async function enviarNotificacoesChat(sb, { limite = 30 } = {}) {
  const cred = credencialChat()
  if (!cred) return { pulado: 'GCHAT_SA_KEY não configurada' }
  const { data: fila, error } = await sb.rpc('notificacoes_chat_reivindicar', { p_limite: limite })
  if (error) return { erro: error.message }
  if (!fila?.length) return { enviadas: 0 }

  const ids = (k) => [...new Set(fila.map(k).filter(Boolean))]
  const tarefaIds = ids((n) => n.data?.tarefa_id)
  const [{ data: perfis }, { data: tarefas }, { data: comentarios }] = await Promise.all([
    sb.from('profiles').select('id, name, idioma, google_chat_id, notificacoes').in('id', ids((n) => n.user_id).concat(ids((n) => n.data?.ator_id))),
    tarefaIds.length ? sb.from('tarefas_itens').select('id, titulo, data_vencimento, lista:tarefas_listas(pasta:tarefas_pastas(nome))').in('id', tarefaIds) : { data: [] },
    ids((n) => n.data?.comentario_id).length ? sb.from('tarefas_comentarios').select('id, autor_nome, created_at').in('id', ids((n) => n.data?.comentario_id)) : { data: [] },
  ])
  const perfil = new Map((perfis || []).map((p) => [p.id, p]))
  const tarefa = new Map((tarefas || []).map((t) => [t.id, t]))
  const comentario = new Map((comentarios || []).map((c) => [c.id, c]))

  const resumo = { enviadas: 0, desligadas: 0, sem_chat: 0, expiradas: 0, erros: 0 }
  const marcar = (n, status, erro = null) => sb.from('notifications').update({ chat_status: status, chat_em: new Date().toISOString(), chat_erro: erro }).eq('id', n.id)
  let token = null
  const dms = new Map()

  for (const n of fila) {
    const p = perfil.get(n.user_id)
    // também o comentário: o webhook relê a tarefa inteira e grava comentários antigos que nunca vieram (tarefa fechada)
    const c = comentario.get(n.data?.comentario_id)
    if ([n.created_at, c?.created_at].some((d) => d && Date.now() - new Date(d).getTime() > VALIDADE_MS)) { resumo.expiradas++; await marcar(n, 'expirada'); continue }
    if (p?.notificacoes?.[n.type] === false) { resumo.desligadas++; await marcar(n, 'desligada'); continue }
    if (!p?.google_chat_id) { resumo.sem_chat++; await marcar(n, 'sem_chat'); continue }
    try {
      token ||= await tokenChat(cred)
      if (!dms.has(p.id)) dms.set(p.id, await dmDe(token, p.google_chat_id))
      const dm = dms.get(p.id)
      if (!dm) { resumo.sem_chat++; await marcar(n, 'sem_chat'); continue }
      const t = tarefa.get(n.data?.tarefa_id)
      const autor = c?.autor_nome || n.data?.sender_nome || perfil.get(n.data?.ator_id)?.name
      const mensagem = montarMensagem(n, { idioma: p.idioma || 'pt', autor, tarefa: t?.titulo || n.data?.tarefa_titulo, cliente: t?.lista?.pasta?.nome || n.data?.cliente, vencimento: t?.data_vencimento })
      // um fio por tarefa: os avisos da mesma tarefa se empilham na conversa
      await enviarMensagem(token, dm, mensagem, n.data?.tarefa_id ? `tarefa-${n.data.tarefa_id}` : null)
      resumo.enviadas++; await marcar(n, 'enviada')
    } catch (e) {
      resumo.erros++
      const deNovo = Date.now() - new Date(n.created_at).getTime() < NOVA_TENTATIVA_MS
      await sb.from('notifications').update({ chat_status: deNovo ? null : 'erro', chat_erro: String(e.message).slice(0, 500) }).eq('id', n.id)
    }
  }
  return resumo
}
