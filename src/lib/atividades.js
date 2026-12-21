// Client helper do Planejador de Atividades (/api/atividades).
// Toda chamada leva o JWT da sessão Supabase. As escritas (criar, estimar, tipar) gravam no
// VertaTask como a pessoa; a ida ao ClickUp é a outbox, esvaziada pelo /api/tarefas-push.
import { apiFetch } from './api'

function call(action, payload = {}) {
  return apiFetch('/api/atividades', { body: { action, ...payload } })
}

// Escrita na outbox: manda já ao ClickUp, sem esperar a próxima escrita ou o cron.
async function escrever(action, payload) {
  const r = await call(action, payload)
  apiFetch('/api/tarefas-push', { body: {} }).catch(() => {})
  return r
}

/** Configuração do cálculo (padrão do motor mesclado com atividades_config). */
export function carregarConfigAtividades() {
  return call('config')
}

/**
 * Agenda projetada + data sugerida para um ou mais responsáveis.
 * @param {object} p
 * @param {string[]} p.assignees   id do perfil dos responsáveis
 * @param {number|null} p.horas    horas da nova tarefa (null = só a carga)
 * @param {string|null} p.naoAntesDe   yyyy-mm-dd
 * @param {string|null} p.dataDesejada yyyy-mm-dd (avalia sobrecarga se for antes da sugerida)
 */
export function sugerirAtividade({ assignees, horas, naoAntesDe = null, dataDesejada = null }) {
  return call('sugerir', { assignees, horas, naoAntesDe, dataDesejada })
}

/**
 * Carga do time para o painel de capacidade (sem tarefa nova).
 * @param {object} p
 * @param {string[]} p.assignees  até 30 ids de perfil por chamada
 * @param {boolean} [p.refresh]   ignora o cache do servidor
 */
export function cargaTime({ assignees, refresh = false }) {
  return call('carga', { assignees, refresh })
}

/** Listas (com status) da pasta do cliente no VertaTask; vazio = cliente sem pasta. */
export function listarListasCliente(projectId) {
  return call('listas', { projectId })
}

/** Grava a estimativa (horas) numa tarefa do VertaTask (`taskId` = id em tarefas_itens). */
export function estimarTarefa({ taskId, horas }) {
  return escrever('estimar', { taskId, horas })
}

/**
 * Grava o "Tipo de tarefa" numa tarefa do VertaTask. O servidor também aplica as
 * horas configuradas para o tipo como estimativa da tarefa.
 */
export function tiparTarefa({ taskId, tipo }) {
  return escrever('tipar', { taskId, tipo })
}

/** Cria a tarefa aprovada no VertaTask e registra no histórico. `url` volta absoluta (abre em outra aba). */
export async function criarAtividade(payload) {
  const r = await escrever('criar', payload)
  return { ...r, url: r?.url ? new URL(r.url, window.location.origin).href : null }
}

/**
 * Tarefas concluídas no workspace entre dois dias (inclusive, yyyy-mm-dd),
 * para o relatório de entregas. Máximo de 31 dias por chamada.
 * @param {object} p
 * @param {string} p.desde
 * @param {string} p.ate
 * @param {boolean} [p.refresh]  ignora o cache do servidor
 */
export function tarefasConcluidas({ desde, ate, refresh = false }) {
  return call('concluidas', { desde, ate, refresh })
}

/**
 * Agenda dia a dia (60 dias úteis) dos responsáveis de uma tarefa nova, para pintar o
 * calendário de vencimento do VertaTask. `assignees` = uuid do perfil.
 * Lê só o espelho; devolve também as horas por tipo/dificuldade da config. `excluir` = uuid da
 * tarefa que já existe e está mudando de data (sai da agenda para não contar duas vezes).
 */
export function disponibilidadeResponsaveis({ assignees, excluir = null }) {
  return call('disponibilidade', { assignees, excluir })
}
