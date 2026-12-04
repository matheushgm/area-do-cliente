// Tarefas recorrentes (2026-12-04), no modelo do ClickUp. A regra mora em tarefas_itens.recorrencia
// (formato na migration 152) e quem recorre é o banco: o trigger trg_tarefas_itens_recorrencia ao
// concluir, e tarefas_recorrencia_agendada() no "no cronograma". Este arquivo é o ESPELHO do cálculo
// de datas (tarefas_rec_passo / tarefas_rec_proxima) para a prévia na tela: mudou lá, mude aqui.
// Datas sempre 'yyyy-mm-dd' (dia de São Paulo), sem fuso.

export const FREQUENCIAS = ['diaria', 'semanal', 'mensal', 'anual', 'dias_depois', 'personalizada']
export const MENSAL = ['mesmo_dia', 'primeiro_dia', 'ultimo_dia', 'dia_semana']
export const UNIDADES = ['dia', 'semana', 'mes', 'ano']
// o que vai para a tarefa nova (ClickUp: "Task fields"); manter_marcados e remapear_subtarefas são
// detalhes de checklists e subtarefas
export const LEVAR = ['descricao', 'responsaveis', 'checklists', 'manter_marcados', 'subtarefas', 'remapear_subtarefas', 'etiquetas', 'campos', 'seguidores', 'relacoes', 'anexos']
export const LEVAR_PADRAO = { descricao: true, responsaveis: true, checklists: true, manter_marcados: false, subtarefas: true, remapear_subtarefas: true, etiquetas: true, campos: true, seguidores: true, relacoes: true, anexos: true }

const pad = (n) => String(n).padStart(2, '0')
const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
const deYmd = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)) }
const somaDias = (s, n) => { const d = deYmd(s); d.setUTCDate(d.getUTCDate() + n); return ymd(d) }
const dow = (s) => deYmd(s).getUTCDay()
const diasNoMes = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate() // m 0-based
const diaNoMes = (y, m, dia) => ymd(new Date(Date.UTC(y, m, Math.min(dia, diasNoMes(y, m))))) // m 0-based, pode passar de 11
function nesimo(y, m, d0w, n) {
  const ano = y + Math.floor(m / 12), mes = ((m % 12) + 12) % 12
  if (n >= 5) {
    const ultimo = ymd(new Date(Date.UTC(ano, mes, diasNoMes(ano, mes))))
    return somaDias(ultimo, -((dow(ultimo) - d0w + 7) % 7))
  }
  const primeiro = ymd(new Date(Date.UTC(ano, mes, 1)))
  return somaDias(primeiro, ((d0w - dow(primeiro) + 7) % 7) + (n - 1) * 7)
}
const normMes = (y, m) => ({ y: y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 })

export function pulaFds(regra, s) {
  if (!regra?.pular_fds) return s
  const w = dow(s)
  return w === 6 ? somaDias(s, 2) : w === 0 ? somaDias(s, 1) : s
}

/** Um passo da agenda a partir de `s` (espelho de tarefas_rec_passo). */
export function passo(regra, s) {
  const freq = regra?.freq || 'semanal'
  const n = Math.max(Number(regra?.intervalo) || 1, 1)
  const ancora = regra?.ancora || s
  const a = deYmd(ancora)
  const diaAnc = a.getUTCDate()
  const d = deYmd(s)
  const y = d.getUTCFullYear(), m = d.getUTCMonth()
  if (freq === 'diaria') return somaDias(s, 1)
  if (freq === 'semanal') return somaDias(s, 7)
  if (freq === 'anual') return diaNoMes(y + 1, a.getUTCMonth(), diaAnc)
  if (freq === 'mensal') {
    const x = normMes(y, m + 1)
    switch (regra?.mensal || 'mesmo_dia') {
      case 'primeiro_dia': return ymd(new Date(Date.UTC(x.y, x.m, 1)))
      case 'ultimo_dia': return ymd(new Date(Date.UTC(x.y, x.m, diasNoMes(x.y, x.m))))
      case 'dia_semana': return nesimo(x.y, x.m, a.getUTCDay(), Math.floor((diaAnc - 1) / 7) + 1)
      default: return diaNoMes(x.y, x.m, diaAnc)
    }
  }
  const unidade = regra?.unidade || 'dia'
  if (unidade === 'semana') {
    const dias = [...new Set((regra?.dias_semana || []).map(Number))].sort((p, q) => p - q)
    if (!dias.length) return somaDias(s, 7 * n)
    const w = dow(s)
    const nesta = dias.find((i) => i > w)
    if (nesta != null) return somaDias(s, nesta - w)
    return somaDias(somaDias(s, -w), 7 * n + dias[0])
  }
  if (unidade === 'mes') { const x = normMes(y, m + n); return diaNoMes(x.y, x.m, diaAnc) }
  if (unidade === 'ano') return diaNoMes(y + n, a.getUTCMonth(), diaAnc)
  return somaDias(s, n)
}

/** Próximo vencimento (espelho de tarefas_rec_proxima): nunca no passado. */
export function proximaData(regra, venc, concluida, hoje) {
  if (!regra) return null
  if (regra.freq === 'dias_depois') return pulaFds(regra, somaDias(concluida || hoje, Math.max(Number(regra.intervalo) || 1, 1)))
  let c = pulaFds(regra, passo(regra, venc || concluida || hoje))
  for (let i = 0; c < hoje && i < 2000; i++) c = pulaFds(regra, passo(regra, c))
  return c
}

/** As próximas `n` datas a partir de `venc`, como se cada uma fosse concluída no dia (prévia). */
export function proximasDatas(regra, venc, hoje, n = 3) {
  if (!regra) return []
  const out = []
  let atual = venc || hoje
  const feitas = Number(regra.feitas) || 0
  for (let i = 0; i < n; i++) {
    if (regra.fim?.tipo === 'vezes' && feitas + i >= (Number(regra.fim.vezes) || 0)) break
    const prox = regra.freq === 'dias_depois' ? proximaData(regra, atual, atual, atual) : proximaData(regra, atual, atual, i === 0 ? hoje : atual)
    if (!prox || (regra.fim?.tipo === 'data' && regra.fim.data && prox > regra.fim.data)) break
    out.push(prox)
    atual = prox
  }
  return out
}

/** Regra nova a partir do vencimento (o ClickUp abre em "Semanal", no dia do vencimento). */
export function regraPadrao(venc) {
  return {
    freq: 'semanal', intervalo: 1, unidade: 'semana', dias_semana: venc ? [dow(venc)] : [], mensal: 'mesmo_dia',
    ancora: venc || null, pular_fds: false, gatilho: 'concluir', criar_nova: true,
    fim: { tipo: 'nunca', vezes: 5, data: null }, feitas: 0, status_novo: null, levar: { ...LEVAR_PADRAO },
  }
}

/** A tarefa é a instância viva de uma recorrência (mostra o ícone e recorre ao concluir). */
export const recorrenciaAtiva = (item) => !!item?.recorrencia && !item?.recorrencia_gerou

export const diaDaSemana = dow
export const ordinalDoMes = (venc) => Math.floor((deYmd(venc).getUTCDate() - 1) / 7) + 1
