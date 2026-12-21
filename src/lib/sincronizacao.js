// Regras puras do painel Sincronização do VertaTask (/tarefas?aba=sincronizacao): agrupa a
// fila VertaTask → ClickUp (tarefas_outbox) em "lotes" (uma ação em massa ou um template
// viram um lote só), traduz erros e avisos para quem não conhece a sincronização e
// descreve o rastro da volta (tarefas_sync_log, migration 121). Sem React nem Supabase.
// Os textos saem no idioma de quem vê (namespace `sincronizacao`); os objetos em português
// abaixo ficam como referência das chaves e dos valores gravados.
import { t as tr } from '../i18n'

export const CAMPOS = {
  titulo: 'Título', descricao: 'Descrição', status: 'Status', prioridade: 'Prioridade',
  responsaveis: 'Responsáveis', data_inicio: 'Início', data_vencimento: 'Vencimento',
  estimativa_min: 'Estimativa', tipo_tarefa: 'Tipo de tarefa', dificuldade: 'Dificuldade',
  departamento: 'Departamento', tags: 'Tags', checklists: 'Checklists', parent_id: 'Tarefa pai',
  lista_id: 'Lista', arquivada: 'Arquivada', cliente: 'Cliente', nome: 'Nome', criar: 'Criação',
}
export const rotuloCampo = (k) => (CAMPOS[k] ? tr(`sincronizacao.campos.${k}`) : k)

export const OPERACOES = { criar: 'Criar', atualizar: 'Atualizar', excluir: 'Excluir', comentar: 'Comentar', relacionar: 'Relacionar', desrelacionar: 'Desfazer relação', anexar: 'Anexar', pasta: 'Pasta', lista: 'Lista' }
export const rotuloOperacao = (op) => (OPERACOES[op] ? tr(`sincronizacao.operacoes.${op}`) : op || '')

// Relações (migration 126): como cada tipo vai para o ClickUp, do lado de payload.tarefa_id
export const RELACOES = {
  bloqueia: { rotulo: 'Bloqueia', clickup: 'dependência' },
  relacionada: { rotulo: 'Relacionada a', clickup: 'link' },
  duplica: { rotulo: 'Duplicada de', clickup: null }, // fica só no VertaTask
}
export const rotuloRelacao = (tipo) => (RELACOES[tipo] ? tr(`sincronizacao.relacoes.${tipo}`) : tipo)
/** { rotulo, outraId, clickup } de um item 'relacionar'/'desrelacionar' (null nos outros). */
export function descreverRelacao(it) {
  const p = it?.payload
  if (!p?.tipo || (it.operacao !== 'relacionar' && it.operacao !== 'desrelacionar')) return null
  const r = RELACOES[p.tipo]
  const clickup = r ? (r.clickup ? tr(`sincronizacao.relacoesClickup.${p.tipo}`) : null) : ''
  return { rotulo: rotuloRelacao(p.tipo), outraId: p.relacionada_id, clickup }
}

// Escritas próximas da mesma pessoa = um lote (template aplicado, edição em massa). O
// trigger enfileira um item por tarefa e por escrita, então 14 tarefas de um template
// chegam em 2 ou 3 segundos; 30 s de folga cobrem a edição em massa feita em seguida.
export const JANELA_LOTE_MS = 30_000
export const MAX_TENTATIVAS = 5 // igual a api/_tarefas_push_core.js
// item na fila há mais que isso sem sair = fila atrasada (o front empurra 1,5 s depois)
export const FILA_ATRASADA_MS = 10 * 60_000

const t = (iso) => (iso ? new Date(iso).getTime() : null)

/** Situação de um item da fila, em palavras: { chave, rotulo, tom }. */
export function situacaoItem(it) {
  if (it.status === 'ok') return { chave: 'ok', rotulo: tr('sincronizacao.situacao.ok'), tom: 'green' }
  if (it.status === 'processando') return { chave: 'enviando', rotulo: tr('sincronizacao.situacao.enviando'), tom: 'accent' }
  if (it.status === 'erro') return { chave: 'erro', rotulo: tr('sincronizacao.situacao.erro'), tom: 'red' }
  if (it.status === 'cancelado') return it.resolvido_por
    ? { chave: 'ignorado', rotulo: tr('sincronizacao.situacao.ignorado'), tom: 'muted' }
    : { chave: 'cancelado', rotulo: tr('sincronizacao.situacao.cancelado'), tom: 'muted' }
  if ((it.tentativas || 0) > 0) return { chave: 'retentar', rotulo: tr('sincronizacao.situacao.retentar', { n: it.tentativas + 1, max: MAX_TENTATIVAS }), tom: 'yellow' }
  return { chave: 'fila', rotulo: tr('sincronizacao.situacao.fila'), tom: 'yellow' }
}

/** Agrupa os itens da fila em lotes (mais recente primeiro). */
export function agruparLotes(itens, janelaMs = JANELA_LOTE_MS) {
  const ordem = [...(itens || [])].sort((a, b) => t(a.created_at) - t(b.created_at) || a.id - b.id)
  const lotes = []
  let atual = null
  for (const it of ordem) {
    const mesmoAutor = atual && (atual.ator_id || null) === (it.ator_id || null)
    if (atual && mesmoAutor && t(it.created_at) - atual._ultimo <= janelaMs) {
      atual.itens.push(it); atual._ultimo = t(it.created_at)
    } else {
      atual = { id: it.id, ator_id: it.ator_id || null, itens: [it], _ultimo: t(it.created_at) }
      lotes.push(atual)
    }
  }
  return lotes.map(resumirLote).reverse()
}

export function resumirLote(l) {
  const cont = { ok: 0, enviando: 0, erro: 0, fila: 0, retentar: 0, ignorado: 0, cancelado: 0 }
  const ops = {}
  const campos = new Set()
  const tarefas = new Set()
  let avisos = 0
  let fimEnvio = null
  for (const it of l.itens) {
    cont[situacaoItem(it).chave]++
    ops[it.operacao] = (ops[it.operacao] || 0) + 1
    for (const c of it.campos || []) campos.add(c)
    if (it.tarefa_id) tarefas.add(it.tarefa_id)
    if (it.avisos?.length) avisos++
    if (it.processed_at && (it.status === 'ok' || it.status === 'erro')) fimEnvio = Math.max(fimEnvio || 0, t(it.processed_at))
  }
  const inicio = t(l.itens[0].created_at)
  const emAberto = cont.enviando + cont.fila + cont.retentar
  const finais = cont.ok + cont.erro
  return {
    id: l.id, ator_id: l.ator_id, itens: l.itens, inicio: l.itens[0].created_at, fim: l.itens[l.itens.length - 1].created_at,
    total: l.itens.length, tarefas: tarefas.size, ops, campos: [...campos], cont, avisos, emAberto,
    progresso: l.itens.length ? finais / Math.max(1, l.itens.length - cont.ignorado - cont.cancelado) : 1,
    // quanto o lote levou para chegar inteiro ao ClickUp (null enquanto falta item)
    duracaoMs: !emAberto && fimEnvio ? fimEnvio - inicio : null,
    esperaMs: emAberto ? Date.now() - inicio : null,
  }
}

/** "agora", "há 5 min", "há 3 h", "há 2 dias". */
export function tempoRelativo(iso, agora = Date.now()) {
  if (!iso) return tr('sincronizacao.tempo.nunca')
  const min = Math.round((agora - t(iso)) / 60000)
  if (min < 1) return tr('sincronizacao.tempo.agora')
  if (min < 60) return tr('sincronizacao.tempo.haMin', { n: min })
  const h = Math.round(min / 60)
  if (h < 48) return tr('sincronizacao.tempo.haH', { n: h })
  return tr('sincronizacao.tempo.haDias', { n: Math.round(h / 24) })
}

/** 42 s, 3 min, 1 h 12 min. */
export function fmtDuracao(ms) {
  if (ms == null) return ''
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s} s`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`
}

// Erros que o ClickUp / o push devolvem, em linguagem de gente e com o que fazer
// (chave em sincronizacao.erros / sincronizacao.avisos). O texto cru continua na tela ao lado.
const ERROS = [
  [/tarefa excluída na mesma rodada/i, 'excluidaNaRodada'],
  [/relação "\w+" fica só no VertaTask/i, 'relacaoSoVertaTask'],
  [/não existe no ClickUp; a relação fica só no VertaTask/i, 'tarefaForaDoClickUp'],
  [/DEPENDS_\d+|dependenc/i, 'dependenciaRecusada'],
  [/start date cannot be after due date/i, 'inicioDepoisVencimento'],
  [/due date cannot be before start date/i, 'vencimentoAntesInicio'],
  [/OAUTH_0\d\d|not authorized|team not authorized|unauthorized/i, 'semPermissao'],
  [/limite de requisições/i, 'limiteRequisicoes'],
  [/sem tempo/i, 'semTempo'],
  [/tarefa não existe mais/i, 'tarefaExcluida'],
  [/comentário não existe mais/i, 'comentarioApagado'],
  [/lista não encontrada/i, 'listaNaoExiste'],
  [/criação pendente/i, 'criacaoPendente'],
  [/: 404\b|not found/i, 'apagadaNoClickUp'],
  [/status .* não existe/i, 'statusNaoExiste'],
]
export function traduzirErro(msg) {
  if (!msg) return ''
  for (const [re, k] of ERROS) if (re.test(msg)) return tr(`sincronizacao.erros.${k}`)
  return msg
}

// Avisos do push que merecem explicação; a função monta as variáveis do texto
const AVISOS = [
  [/mover de lista não é replicado/i, 'moverLista'],
  [/status "(.+)" não existe na lista do ClickUp/i, 'statusNaoExiste', (m) => ({ status: m[1] })],
  [/cópia absorvida/i, 'copiaAbsorvida'],
  [/não deixou atribuir o responsável/i, 'semResponsavel'],
  [/opção "(.+)" não existe no campo (.+) desta lista/i, 'opcaoNaoExiste', (m) => ({ opcao: m[1], campo: m[2] })],
  [/criado no ClickUp depois da última sincronização; mantido/i, 'checklistMantido'],
  [/ainda é relacionado no sentido inverso/i, 'relacaoInversa'],
  [/foi apagada antes do envio; nada mandado/i, 'relacaoDesfeita'],
]
export function traduzirAviso(msg) {
  for (const [re, k, vars] of AVISOS) { const m = String(msg).match(re); if (m) return tr(`sincronizacao.avisos.${k}`, vars ? vars(m) : undefined) }
  return msg
}

// ── Volta (tarefas_sync_log) ─────────────────────────────────────────────────
const MOTIVOS = [
  [/push em andamento/i, 'pushEmAndamento'],
  [/fora dos spaces/i, 'foraDosSpaces'],
  [/não está no espelho/i, 'naoEstaNoEspelho'],
  [/evento sem tarefa/i, 'semTarefa'],
  [/editada no VertaTask depois/i, 'editadaDepois'],
]
export const traduzirMotivo = (m) => { for (const [re, k] of MOTIVOS) if (re.test(m || '')) return tr(`sincronizacao.motivos.${k}`); return m || '' }

/** { rotulo, tom, ruido } de uma linha do log da volta. ruido = escondida por padrão. */
export function descreverLog(l) {
  const k = (c, vars) => tr(`sincronizacao.log.${c}`, vars)
  if (l.origem === 'rodada') return l.acao === 'erro'
    ? { rotulo: k('rodadaFalhou'), tom: 'red' }
    : l.acao === 'pulada_conflito' ? { rotulo: k('conflito'), tom: 'yellow' }
      : l.acao === 'sem_pai' ? { rotulo: k('semPai'), tom: 'yellow' }
        : { rotulo: k('rodada'), tom: 'muted' }
  if (l.acao === 'relacao_criada') return { rotulo: k('relacaoCriada', { tipo: (l.detalhe?.tipo && rotuloRelacao(l.detalhe.tipo)) || '?' }), tom: 'accent' }
  if (l.acao === 'relacao_removida') return { rotulo: k('relacaoRemovida', { tipo: (l.detalhe?.tipo && rotuloRelacao(l.detalhe.tipo)) || '?' }), tom: 'accent' }
  if (l.origem === 'clickup') return l.acao === 'criada'
    ? { rotulo: k('chegouNova'), tom: 'accent' }
    : l.acao === 'removida' ? { rotulo: k('apagadaNoClickUp'), tom: 'yellow' }
      : { rotulo: k('chegou'), tom: 'accent' }
  // webhook
  if (l.acao === 'sem_mudanca') return { rotulo: k('semMudanca'), tom: 'muted', ruido: true }
  if (l.acao === 'pulada_conflito') return { rotulo: k('conflito'), tom: 'yellow' }
  if (l.acao === 'erro') return { rotulo: k('erroEvento'), tom: 'red' }
  return { rotulo: k('ignorado'), tom: 'muted' }
}

export const ehProblemaLog = (l) => l.acao === 'erro' || l.acao === 'pulada_conflito' || l.acao === 'sem_pai'

/** Saúde geral, para a frase do topo do painel. */
export function saudeGeral({ fila = [], erros = 0, webhook = null, rodada = null, agora = Date.now() }) {
  const emAberto = fila.filter((i) => i.status === 'pendente' || i.status === 'processando')
  const maisAntigo = emAberto.reduce((m, i) => Math.min(m, t(i.created_at)), Infinity)
  const k = (c, vars) => tr(`sincronizacao.saude.${c}`, vars)
  if (erros > 0) return { tom: 'red', titulo: k('errosTitulo', { count: erros }), texto: k('errosTexto') }
  if (emAberto.length && agora - maisAntigo > FILA_ATRASADA_MS) return { tom: 'yellow', titulo: k('atrasadaTitulo', { count: emAberto.length, tempo: fmtDuracao(agora - maisAntigo) }), texto: k('atrasadaTexto') }
  if (emAberto.length) return { tom: 'accent', titulo: k('enviandoTitulo', { count: emAberto.length }), texto: k('enviandoTexto') }
  const wh = rodada?.resumo?.webhook
  // wh.aviso vem do servidor como está
  if (wh && wh.status !== 'active' && !wh.ok) return { tom: 'yellow', titulo: k('webhookInativoTitulo'), texto: `${wh.aviso || ''} ${k('webhookInativoTexto')}`.trim() }
  if (rodada && rodada.ultimo_ok === false) return { tom: 'yellow', titulo: k('rodadaFalhouTitulo'), texto: rodada.resumo?.erro || k('rodadaFalhouTexto') }
  const ultimaNoticia = Math.max(t(webhook?.ultimo_fim) || 0, t(rodada?.ultimo_fim) || 0)
  if (ultimaNoticia && agora - ultimaNoticia > 26 * 3600_000) return { tom: 'yellow', titulo: k('semNoticiasTitulo'), texto: k('semNoticiasTexto') }
  return { tom: 'green', titulo: k('okTitulo'), texto: k('okTexto') }
}
