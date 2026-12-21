// Mapeamento ClickUp → tabelas tarefas_* (compartilhado pela importação inicial
// em scripts/importar_clickup_tarefas.mjs e pela sincronização incremental em
// api/tarefas-sync.js). Sem dependências: só funções puras.

export const STATUSES_PADRAO = [
  { key: '💡 backlog', label: '💡 Backlog', cor: '#87909e', tipo: 'open', ordem: 0 },
  { key: 'a fazer', label: 'A fazer', cor: '#4466ff', tipo: 'custom', ordem: 1 },
  { key: 'em progresso', label: 'Em progresso', cor: '#b660e0', tipo: 'custom', ordem: 2 },
  { key: 'em revisão', label: 'Em revisão', cor: '#aa8d80', tipo: 'custom', ordem: 3 },
  { key: 'complete', label: 'Concluído', cor: '#008844', tipo: 'closed', ordem: 4 },
]

// Ids antigos do ClickUp de pessoas que têm perfil com outro id.
export const ALIAS_CLICKUP = { 106097500: 118083078, 118078442: 118083078 }

// Pasta do ClickUp → nome do projeto na Área do Cliente (quando o nome difere).
export const MAPA_PASTA_PROJETO = {
  'Grupo Aj': 'Grupo AJ', 'Óticas Brasil': 'Oticas Brasil', 'Go vendas': 'Govendas', 'Nectar Crm': 'Nectar Crm',
  'FLASH CAR AUTO CENTER': 'Flashcar', 'Boa noite Colchões': 'Boa Noite Colchões', 'Dr Ulyscélio': 'Ulyscélio',
  'Vital Centro de Saúde': 'Clínica Vital', 'Africa PET STORE': 'África Pet Care', 'Aliare /myFarm': 'Aliare',
  'Niko Kids': 'Niko Niko Kids', 'Dra. Laura': 'Dra. Laura Medeiros', 'revo360': 'Revo 360', 'Mitra LAB': 'Mitra',
  'Única Distribuidora': 'Única Distribuidora / Casa do Sindico', 'Multichat 360': 'Multichat360', 'Agência Fábula': 'Agência Fábulla',
  'MENNDEL & MELO ADVOCACIA': 'Meendel & Melo Advocacia', 'Gym Clean (RY COMERCIAL LTDA)': 'Gym Clean', 'GENIUS': 'Genius',
  'Boa Vida Stays': 'BOA VIDA INCORPORADORA LTDA', 'Dr Jorge Pinho': 'Dr. Jorge Pinho', 'Nomus ERP': 'Nomus ERP',
}

export const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\b(ltda|s\.?a\.?|me|eireli)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

export const ms = (v) => (v ? new Date(Number(v)).toISOString() : null)

// No ClickUp, data sem hora fica às 04:00 do fuso do workspace (America/Sao_Paulo,
// UTC-3 → 07:00 UTC). O endpoint de tarefas do time não devolve due_date_time,
// então a flag é inferida por essa convenção.
export const comHora = (v) => {
  if (!v) return false
  const d = new Date(Number(v))
  return !(d.getUTCHours() === 7 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0)
}

/** Linha de tarefas_pastas a partir de uma pasta (folder) do ClickUp. */
export function mapPasta(f, { spaceId = null, espaco = null } = {}) {
  return {
    clickup_folder_id: String(f.id), nome: String(f.name || '').trim() || '(sem nome)',
    posicao: Number(f.orderindex) || 0, arquivada: !!f.archived,
    clickup_space_id: spaceId ? String(spaceId) : null, espaco,
  }
}

/** Linha de tarefas_listas a partir de uma lista do ClickUp (sem statuses: ver mapStatuses). */
export function mapLista(l, { pastaId = null, spaceId = null } = {}) {
  return {
    clickup_list_id: String(l.id), pasta_id: pastaId, nome: String(l.name || '').trim() || '(sem nome)',
    descricao: l.content || null, posicao: Number(l.orderindex) || 0, arquivada: !!l.archived,
    data_inicio: ms(l.start_date), data_vencimento: ms(l.due_date),
    clickup_space_id: spaceId ? String(spaceId) : null,
  }
}

export const rotuloStatus = (k) => (['complete', 'closed', 'done'].includes(k) ? 'Concluído' : k.charAt(0).toUpperCase() + k.slice(1))

export const mapStatuses = (arr) => (arr || []).map((s) => ({
  key: s.status, label: rotuloStatus(s.status), cor: s.color, tipo: s.type, ordem: Number(s.orderindex) || 0,
}))

/** Projeto da Área correspondente a uma pasta do ClickUp (ou null). */
export function projetoDaPasta(folder, projetos) {
  const porFolder = projetos.find((p) => p.clickup_folder_id && String(p.clickup_folder_id) === String(folder.id))
  if (porFolder) return porFolder
  const nome = folder.name.trim()
  if (MAPA_PASTA_PROJETO[nome]) {
    const p = projetos.find((x) => x.company_name.trim() === MAPA_PASTA_PROJETO[nome])
    if (p) return p
  }
  const n = norm(nome)
  const exato = projetos.find((p) => norm(p.company_name) === n)
  if (exato) return exato
  const cand = projetos.filter((p) => { const pn = norm(p.company_name); return pn && n && (pn.startsWith(n) || n.startsWith(pn)) })
  return cand.length === 1 ? cand[0] : null
}

const IGNORAR_CAMPOS = new Set(['Cliente', 'Tipo de tarefa', 'Dificuldade', 'Departamento'])

function valorCampo(f) {
  if (f.value === undefined || f.value === null || f.value === '') return undefined
  const opts = f.type_config?.options || []
  if (f.type === 'drop_down') {
    const o = opts.find((o) => o.id === f.value || o.orderindex === f.value || String(o.orderindex) === String(f.value))
    return (o?.name || o?.label || String(f.value)).trim()
  }
  if (f.type === 'labels') {
    const vals = Array.isArray(f.value) ? f.value : [f.value]
    return vals.map((v) => { const o = opts.find((o) => o.id === v); return (o?.label || o?.name || String(v)).trim() })
  }
  if (['attachment', 'list_relationship', 'automatic_progress', 'formula', 'progress', 'tasks'].includes(f.type)) return undefined
  if (typeof f.value === 'object') return undefined
  return f.value
}

/**
 * Converte uma tarefa do ClickUp na linha de tarefas_itens (sem id/parent_id,
 * que dependem do contexto de quem chama).
 * @param t tarefa do ClickUp (payload da API v2)
 * @param perfilDe (clickupUserId) → { id, name, disabled } | null
 */
/** Checklists do ClickUp no formato de tarefas_itens.checklists (os ids são os do ClickUp). */
export const mapChecklists = (arr) => (arr || []).map((c) => ({ id: c.id, nome: c.name, itens: (c.items || []).map((i) => ({ id: i.id, nome: i.name, feito: !!i.resolved })) }))

export function mapTarefa(t, perfilDe) {
  const responsaveis = [], extras = []
  for (const a of t.assignees || []) {
    const p = perfilDe(a.id)
    if (p && !p.disabled) responsaveis.push(p.id)
    else {
      const nome = p?.name || a.username
      extras.push({ clickup_id: a.id, nome, iniciais: a.initials || nome.split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase(), cor: a.color || null, foto: a.profilePicture || null })
    }
  }
  let tipo = null, dificuldade = null, departamento = []
  const campos = {}
  for (const f of t.custom_fields || []) {
    const nome = f.name.trim()
    const v = valorCampo(f)
    if (v === undefined) continue
    if (nome === 'Tipo de tarefa') tipo = String(v).trim()
    else if (nome === 'Dificuldade') dificuldade = String(v).trim()
    else if (nome === 'Departamento') departamento = Array.isArray(v) ? v : [v]
    else if (!IGNORAR_CAMPOS.has(nome)) campos[nome] = v
  }
  const criador = perfilDe(t.creator?.id)
  return {
    clickup_task_id: t.id,
    clickup_url: t.url,
    titulo: t.name || '(sem título)',
    descricao: t.markdown_description || t.description || null,
    status: t.status?.status || 'a fazer',
    status_tipo: t.status?.type === 'closed' ? 'closed' : t.status?.type === 'open' ? 'open' : 'custom',
    prioridade: t.priority?.priority || null,
    responsaveis,
    responsaveis_extra: extras,
    data_inicio: ms(t.start_date),
    data_vencimento: ms(t.due_date),
    data_conclusao: ms(t.date_done || t.date_closed),
    data_fechamento: ms(t.date_closed),
    vencimento_com_hora: comHora(t.due_date),
    inicio_com_hora: comHora(t.start_date),
    clickup_removida_at: null,
    estimativa_min: t.time_estimate ? Math.round(t.time_estimate / 60000) : null,
    tipo_tarefa: tipo,
    dificuldade,
    departamento,
    campos,
    tags: (t.tags || []).map((x) => x.name),
    checklists: mapChecklists(t.checklists),
    posicao: Number(t.orderindex) || 0,
    arquivada: !!t.archived,
    criado_por: criador?.id || null,
    criador_nome: t.creator?.username || null,
    created_at: ms(t.date_created) || new Date().toISOString(),
    clickup_updated_at: ms(t.date_updated) || ms(t.date_created) || new Date().toISOString(),
  }
}

// Ordem manual das subtarefas (posicao <= -1000, ver moverSubtarefa em src/lib/tarefas.js): não vai para o
// ClickUp, então o orderindex de lá não pode sobrescrevê-la. `ex` é a linha que já existe aqui.
export const posicaoNaSync = (ex, row) => (ex && Number(ex.posicao) <= -1000 ? Number(ex.posicao) : row.posicao)

// Anexos do ClickUp (só vêm no GET /task/{id}) no formato da coluna `anexos`.
export const mapAnexos = (attachments) => (attachments || []).map((a) => ({
  source: 'clickup', id: String(a.id), name: a.title || a.name || 'arquivo', url: a.url, size: Number(a.size) || null,
  type: a.mimetype || null, thumbnail: a.thumbnail_medium || a.thumbnail_small || null, created_at: a.date ? new Date(Number(a.date)).toISOString() : null,
}))
// O VertaTask é a fonte dos arquivos: a entrada local (path no Storage) que já foi ao ClickUp, ou veio de
// lá pela migração, guarda o id de lá em `clickup_id`, e a excluída aqui fica como { excluido: true,
// clickup_id } para a volta não trazê-la de novo. Do ClickUp entra só o que nenhuma entrada daqui cobre.
const cobertos = (anexos) => new Set((anexos || []).filter((a) => a.clickup_id).map((a) => String(a.clickup_id)))
const novosDoClickup = (anexos, doClickup) => { const c = cobertos(anexos); return doClickup.filter((a) => !c.has(a.id)) }
export const comAnexosDoClickup = (anexos, doClickup) => [...(anexos || []).filter((a) => a.source !== 'clickup'), ...novosDoClickup(anexos, doClickup)]
export const mesmosAnexosDoClickup = (anexos, doClickup) => {
  const ids = (l) => JSON.stringify(l.filter((a) => a.source === 'clickup').map((a) => a.id).sort())
  return ids(anexos || []) === ids(novosDoClickup(anexos, doClickup))
}

export function mapComentario(c, tarefaId, perfilDe) {
  const texto = (c.comment_text || '').trim()
  if (!texto) return null
  return {
    tarefa_id: tarefaId, clickup_comment_id: String(c.id), texto,
    autor_id: perfilDe(c.user?.id)?.id || null, autor_nome: c.user?.username || null,
    mencionados: mencionadosDoComentario(c, perfilDe),
    created_at: new Date(Number(c.date)).toISOString(),
  }
}

// Quem foi marcado com @ num comentário do ClickUp: blocos `{ type: 'tag', user: { id } }`
// do array `comment` (conferido em 25/11/2026). Vira `tarefas_comentarios.mencionados`, que
// dispara a notificação `tarefa_mencao` (migration 139). Gente sem perfil fica de fora.
export function mencionadosDoComentario(c, perfilDe) {
  const ids = []
  for (const b of c?.comment || []) {
    if (b?.type !== 'tag' || !b.user?.id) continue
    const id = perfilDe(b.user.id)?.id
    if (id && !ids.includes(id)) ids.push(id)
  }
  return ids
}

export function fazPerfilDe(perfis) {
  const m = new Map()
  for (const p of perfis) if (p.clickup_user_id) m.set(Number(p.clickup_user_id), p)
  return (cuId) => m.get(ALIAS_CLICKUP[cuId] || Number(cuId)) || null
}
