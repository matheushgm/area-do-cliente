import { iniciais } from './utils'
import { t, idiomaAtual, localeAtual } from '../i18n'
// Helpers puros do módulo Tarefas (réplica do ClickUp): statuses, prioridades,
// agrupamentos, formatação de datas e cores. Sem React, sem Supabase.

// Cinza do ClickUp para o que não tem cor própria (hex porque a tela calcula o contraste).
export const COR_NEUTRA = '#87909e'
export const STATUSES_PADRAO = [
  { key: '💡 backlog',   label: '💡 Backlog',   cor: COR_NEUTRA, tipo: 'open',   ordem: 0 },
  { key: 'a fazer',      label: 'A fazer',      cor: '#4466ff', tipo: 'custom', ordem: 1 },
  { key: 'em progresso', label: 'Em progresso', cor: '#b660e0', tipo: 'custom', ordem: 2 },
  { key: 'em revisão',   label: 'Em revisão',   cor: '#aa8d80', tipo: 'custom', ordem: 3 },
  { key: 'complete',     label: 'Concluído',    cor: '#008844', tipo: 'closed', ordem: 4 },
]

export const PRIORIDADES = [
  { key: 'urgent', label: 'Urgente', cor: '#f50000' },
  { key: 'high',   label: 'Alta',    cor: '#ffcc00' },
  { key: 'normal', label: 'Normal',  cor: '#6fddff' },
  { key: 'low',    label: 'Baixa',   cor: '#d8d8d8' },
]

export const TIPOS_TAREFA = [
  { key: 'Criação de Arte Estática',     cor: '#5A6258' },
  { key: 'Criação de Landing Page',      cor: '#81B1FF' },
  { key: 'Relatório',                    cor: '#E784AD' },
  { key: 'Edição de vídeo',              cor: '#E194E7' },
  { key: 'Integração',                   cor: '#028421' },
  { key: 'Copy de anúncio',              cor: '#BCDD17' },
  { key: 'Copy de Landing Page',         cor: '#7750C8' },
  { key: 'Estratégia',                   cor: '#D378D4' },
  { key: 'Traqueamento',                 cor: '#A76160' },
  { key: 'Reunião',                      cor: '#aec0f5' },
  { key: 'Preenchimento de resultado',   cor: '#96c7f2' },
  { key: 'Otimização',                   cor: '#AF7E2E' },
  { key: 'Subir Criativo',               cor: '#b6b6ff' },
  { key: 'Criar Campanha',               cor: '#8dcec3' },
  { key: 'Gravação de vídeo',            cor: '#92ceac' },
  { key: 'Fotografia',                   cor: '#e9c162' },
  { key: 'Edição de fotografia',         cor: '#ffaa7d' },
  { key: 'Mídia Offline',                cor: '#6647f0' },
  { key: 'Motion design',                cor: '#3e63dd' },
  { key: 'Projeto de identidade visual', cor: '#0091ff' },
  { key: 'Branding (estratégia)',        cor: '#12a594' },
]

export const DIFICULDADES = [
  { key: 'Baixa',    cor: '#2ecd6f' },
  { key: 'Regular',  cor: '#81B1FF' },
  { key: 'Complexa', cor: '#f9d900' },
]

export const DEPARTAMENTOS = [
  'Account Manager', 'Gestor de tráfego', 'Estrategista', 'Copywriter', 'Designer',
  'Web Designer', 'Comercial', 'Tecnologia', 'Cliente',
]

export const AGRUPAMENTOS = [
  { value: 'status',      label: 'Status' },
  { value: 'vencimento',  label: 'Data de vencimento' },
  { value: 'responsavel', label: 'Responsável' },
  { value: 'prioridade',  label: 'Prioridade' },
  { value: 'lista',       label: 'Lista' },
  { value: 'ciclo',       label: 'Cycle' },
  { value: 'nenhum',      label: 'Nenhum' },
]

// ─── Status ───────────────────────────────────────────────────────────────────

// Links para abrir a pasta / lista no ClickUp. O id do workspace é público (está em toda
// URL do ClickUp e já aparece nos links do Playbook e do Roadmap em src/lib/adsRoadmap.js).
export const CLICKUP_TEAM_ID = '9009170774'
export function urlClickUpPasta(pasta) {
  return pasta?.clickup_folder_id ? `https://app.clickup.com/${CLICKUP_TEAM_ID}/v/f/${pasta.clickup_folder_id}` : null
}
export function urlClickUpLista(lista) {
  return lista?.clickup_list_id ? `https://app.clickup.com/${CLICKUP_TEAM_ID}/v/li/${lista.clickup_list_id}` : null
}

export function statusDaLista(lista) {
  const s = Array.isArray(lista?.statuses) && lista.statuses.length ? lista.statuses : STATUSES_PADRAO
  return [...s].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
}

/** União ordenada dos statuses de várias listas (visão de pasta). */
export function statusDasListas(listas) {
  const vistos = new Map()
  for (const l of listas) {
    for (const s of statusDaLista(l)) {
      if (!vistos.has(s.key)) vistos.set(s.key, { ...s })
    }
  }
  const arr = [...vistos.values()]
  // abertos primeiro, fechados por último, respeitando a ordem original
  return arr.sort((a, b) => {
    const ta = a.tipo === 'closed' ? 1 : 0
    const tb = b.tipo === 'closed' ? 1 : 0
    if (ta !== tb) return ta - tb
    return (a.ordem ?? 0) - (b.ordem ?? 0)
  })
}

export function acharStatus(statuses, key) {
  return statuses.find((s) => s.key === key) || { key, label: key, cor: COR_NEUTRA, tipo: 'custom' }
}

export function statusInicial(statuses) {
  return statuses.find((s) => s.tipo === 'open') || statuses[0] || STATUSES_PADRAO[0]
}

/** Status da tarefa ao mudar de lista: o mesmo, se a lista nova tem; concluída vai para o
 *  primeiro status de concluída de lá; o resto, para o status inicial da lista nova. */
export function statusAoMover(item, listaNova) {
  const statuses = statusDaLista(listaNova)
  const igual = statuses.find((s) => s.key === item?.status)
  if (igual) return igual
  if (item?.status_tipo === 'closed') return statuses.find((s) => s.tipo === 'closed') || statusInicial(statuses)
  return statusInicial(statuses)
}

// ─── Rótulos traduzidos ───────────────────────────────────────────────────────
// Status, tipo, dificuldade e departamento vêm do ClickUp: são DADO (gravado, comparado e
// devolvido ao ClickUp pela outbox) e nunca mudam. Os helpers abaixo só traduzem, na tela, os
// valores conhecidos; o que não conhecem volta como está. Comparação por `norm` (sem acento,
// minúsculas, sem espaço nas pontas: o ClickUp tem opções como "Otimização ").

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()

// nome normalizado → chave em tarefasCampos.status
const STATUS_CONHECIDOS = {
  'backlog': 'backlog', 'a fazer': 'aFazer', 'to do': 'aFazer', 'em progresso': 'emProgresso', 'in progress': 'emProgresso',
  'em revisao': 'emRevisao', 'complete': 'concluido', 'closed': 'concluido', 'concluido': 'concluido', 'concluida': 'concluido',
  'na fila': 'naFila', 'executando': 'executando', 'aguardando aprovacao': 'aguardandoAprovacao', 'erro': 'erro',
  'cancelada': 'cancelada', 'cancelado': 'cancelada', 'criacao de copy': 'criacaoCopy', 'criacao do design': 'criacaoDesign',
  'revisao interna': 'revisaoInterna', 'aprovacao do cliente': 'aprovacaoCliente', 'para publicar': 'paraPublicar',
  'coleta de cadastro': 'coletaCadastro', 'coleta de curriculo': 'coletaCurriculo', 'reuniao online': 'reuniaoOnline',
  'reuniao presencial': 'reuniaoPresencial', 'envio de contrato': 'envioContrato', 'open': 'aberto', 'aberto': 'aberto',
  'pausado': 'pausado', 'bloqueado': 'bloqueado', 'aguardando': 'aguardando',
}

function rotuloStatusPt(key) {
  if (key === 'complete' || key === 'closed' || key === 'concluido') return 'Concluído'
  return key.charAt(0).toUpperCase() + key.slice(1)
}

/**
 * Rótulo de um status (o nome/`key` do ClickUp ou o `label` gravado na lista). Em português é o
 * comportamento de sempre (primeira letra maiúscula, "complete" = "Concluído"); nos outros
 * idiomas traduz os status conhecidos, mantendo o emoji da frente ("💡 backlog").
 */
export function rotuloStatus(key) {
  if (!key) return ''
  if (idiomaAtual() === 'pt') return rotuloStatusPt(key)
  const m = String(key).match(/^([^\p{L}\p{N}]*)(.*)$/u)
  const chave = STATUS_CONHECIDOS[norm(m[2])]
  return chave ? `${m[1]}${t(`tarefasCampos.status.${chave}`)}` : rotuloStatusPt(key)
}

/** Rótulo da prioridade pelo id do ClickUp (urgent/high/normal/low). */
export function rotuloPrioridade(id) {
  if (!id) return ''
  return PRIORIDADES.some((p) => p.key === id) ? t(`tarefasCampos.prioridade.${id}`) : String(id)
}

function tradutorDeOpcoes(grupo, mapa) {
  const porNome = Object.fromEntries(Object.entries(mapa).map(([nome, chave]) => [norm(nome), chave]))
  return (nome) => {
    if (nome == null || nome === '') return ''
    // Em português a tela mostra o valor como veio do ClickUp, igual a antes da tradução.
    if (idiomaAtual() === 'pt') return String(nome)
    const chave = porNome[norm(nome)]
    return chave ? t(`tarefasCampos.${grupo}.${chave}`) : String(nome)
  }
}

/** Rótulo de uma opção do campo "Tipo de tarefa" (desconhecida volta como está). */
export const rotuloTipoTarefa = tradutorDeOpcoes('tipo', {
  'Criação de Arte Estática': 'arteEstatica', 'Criação de Landing Page': 'landingPage', 'Relatório': 'relatorio',
  'Edição de vídeo': 'edicaoVideo', 'Integração': 'integracao', 'Copy de anúncio': 'copyAnuncio',
  'Copy de Landing Page': 'copyLandingPage', 'Estratégia': 'estrategia', 'Traqueamento': 'traqueamento', 'Reunião': 'reuniao',
  'Preenchimento de resultado': 'preenchimentoResultado', 'Otimização': 'otimizacao', 'Subir Criativo': 'subirCriativo',
  'Criar Campanha': 'criarCampanha', 'Gravação de vídeo': 'gravacaoVideo', 'Fotografia': 'fotografia',
  'Edição de fotografia': 'edicaoFotografia', 'Mídia Offline': 'midiaOffline', 'Motion design': 'motionDesign',
  'Projeto de identidade visual': 'identidadeVisual', 'Branding (estratégia)': 'branding',
})

/** Rótulo de uma opção do campo "Dificuldade". */
export const rotuloDificuldade = tradutorDeOpcoes('dificuldade', { 'Baixa': 'baixa', 'Regular': 'regular', 'Complexa': 'complexa' })

/** Rótulo de um departamento (DEPARTAMENTOS). */
export const rotuloDepartamento = tradutorDeOpcoes('departamento', {
  'Account Manager': 'accountManager', 'Gestor de tráfego': 'gestorTrafego', 'Estrategista': 'estrategista',
  'Copywriter': 'copywriter', 'Designer': 'designer', 'Web Designer': 'webDesigner', 'Comercial': 'comercial',
  'Tecnologia': 'tecnologia', 'Cliente': 'cliente',
})

/** Rótulo de um agrupamento (AGRUPAMENTOS[].value). */
export const rotuloAgrupamento = (v) => (AGRUPAMENTOS.some((a) => a.value === v) ? t(`tarefasCampos.agrupar.${v}`) : String(v ?? ''))

/** Rótulo de um grupo de vencimento (BUCKETS_VENC[].key). */
export const rotuloBucketVenc = (k) => (BUCKETS_VENC.some((b) => b.key === k) ? t(`tarefasCampos.venc.${k}`) : String(k ?? ''))

export function prioridade(key) {
  return PRIORIDADES.find((p) => p.key === key) || null
}

// ─── Datas ────────────────────────────────────────────────────────────────────

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export function paraData(v) {
  if (!v) return null
  const d = v instanceof Date ? v : new Date(v)
  return isNaN(d.getTime()) ? null : d
}

export function inicioDoDia(d = new Date()) {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

/** "18/8/26" (formato da coluna de lista do ClickUp; em inglês, "8/18/26"). */
export function fmtDataNumerica(v) {
  const d = paraData(v)
  if (!d) return ''
  if (idiomaAtual() !== 'pt') return `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(2)}`
  return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)}`
}

/** "30 set" no mesmo ano, senão "12/12/25" (formato dos cards do quadro). */
export function fmtDataCurta(v) {
  const d = paraData(v)
  if (!d) return ''
  const hoje = new Date()
  const dia = inicioDoDia(d).getTime()
  const h0 = inicioDoDia(hoje).getTime()
  if (dia === h0) return t('comum.hoje')
  if (dia === h0 + 86400000) return t('comum.amanha')
  if (dia === h0 - 86400000) return t('comum.ontem')
  if (d.getFullYear() === hoje.getFullYear()) {
    if (idiomaAtual() !== 'pt') return d.toLocaleDateString(localeAtual(), { day: 'numeric', month: 'short' })
    return `${d.getDate()} ${MESES[d.getMonth()]}`
  }
  return fmtDataNumerica(d)
}

/**
 * Vencimento como a coluna do ClickUp: "Hoje", "Amanhã", "ontem", "há N dias"
 * (até 7 dias de atraso), senão a data numérica. Devolve { texto, classe }.
 */
export function fmtVencimentoClickUp(v, item) {
  const d = paraData(v)
  if (!d) return { texto: '', classe: 'text-ln-t4' }
  const dia = inicioDoDia(d).getTime()
  const h0 = inicioDoDia().getTime()
  const concluida = item?.status_tipo === 'closed'
  const dias = Math.round((h0 - dia) / 86400000)
  if (concluida) return { texto: fmtDataNumerica(d), classe: 'text-ln-t4' }
  if (dias === 0) return { texto: t('comum.hoje'), classe: 'text-ln-green' }
  if (dias === -1) return { texto: t('comum.amanha'), classe: 'text-ln-yellow' }
  if (dias === 1) return { texto: t('tarefasCampos.data.ontem'), classe: 'text-ln-red' }
  if (dias > 1 && dias <= 7) return { texto: t('tarefasCampos.data.haDias', { count: dias }), classe: 'text-ln-red' }
  if (dias > 7) return { texto: fmtDataNumerica(d), classe: 'text-ln-red' }
  return { texto: fmtDataNumerica(d), classe: 'text-ln-t2' }
}

export function fmtDataHora(v) {
  const d = paraData(v)
  if (!d) return ''
  if (idiomaAtual() !== 'pt') return d.toLocaleString(localeAtual(), { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  return `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Valor para <input type="date"> (yyyy-mm-dd, fuso local). */
export function paraInputDate(v) {
  const d = paraData(v)
  if (!d) return ''
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${dd}`
}

/** yyyy-mm-dd → ISO ao meio-dia local (evita virar o dia anterior em UTC). */
export function deInputDate(s) {
  if (!s) return null
  const d = new Date(`${s}T12:00:00`)
  return isNaN(d.getTime()) ? null : d.toISOString()
}

// ─── Início × vencimento ──────────────────────────────────────────────────────
// O ClickUp recusa início depois do vencimento ("Start date cannot be after due date") e a
// tarefa trava na fila do push. Compara o instante que o push manda: data sem hora vai às
// 04:00 de São Paulo (dataClickUp em api/_tarefas_push_core.js; mudou lá, mude aqui).

const DIA_SP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })
function instanteClickUp(iso, comHora) {
  const d = paraData(iso)
  if (!d) return null
  return comHora ? d.getTime() : new Date(`${DIA_SP.format(d)}T04:00:00-03:00`).getTime()
}

export function inicioDepoisDoVencimento(t) {
  const ini = instanteClickUp(t?.data_inicio, t?.inicio_com_hora)
  const venc = instanteClickUp(t?.data_vencimento, t?.vencimento_com_hora)
  return ini != null && venc != null && ini > venc
}

/**
 * Patch com início ≤ vencimento. A data que a pessoa mexeu fica como ela escolheu e a outra
 * acompanha: vencimento antes do início puxa o início para o vencimento; início depois do
 * vencimento empurra o vencimento para o início. Devolve o patch (o mesmo objeto se já estava ok).
 */
export function datasCoerentes(atual, patch) {
  const t = { ...atual, ...patch }
  if (!inicioDepoisDoVencimento(t)) return patch
  if ('data_inicio' in patch && !('data_vencimento' in patch)) {
    return { ...patch, data_vencimento: t.data_inicio, vencimento_com_hora: !!t.inicio_com_hora }
  }
  return { ...patch, data_inicio: t.data_vencimento, inicio_com_hora: !!t.vencimento_com_hora }
}

export function corDaData(item) {
  if (!item?.data_vencimento) return ''
  if (item.status_tipo === 'closed') return 'text-rl-muted'
  const d = inicioDoDia(paraData(item.data_vencimento)).getTime()
  const h = inicioDoDia().getTime()
  if (d < h) return 'text-rl-red'
  if (d === h) return 'text-rl-green'
  return 'text-rl-subtle'
}

export function fmtEstimativa(min) {
  if (!min || min <= 0) return ''
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h && m) return `${h}h ${m}m`
  if (h) return `${h}h`
  return `${m}m`
}

/** "1h30", "90m", "2h", "1.5h", "45" (minutos) → minutos. */
export function parseEstimativa(txt) {
  const s = String(txt || '').trim().toLowerCase().replace(',', '.')
  if (!s) return null
  let total = 0
  const h = s.match(/(\d+(?:\.\d+)?)\s*h/)
  const m = s.match(/(\d+)\s*m/)
  if (h) total += parseFloat(h[1]) * 60
  if (m) total += parseInt(m[1], 10)
  if (!h && !m) {
    const n = parseFloat(s)
    if (isNaN(n)) return null
    total = n
  }
  return Math.round(total) || null
}

// ─── Pessoas ──────────────────────────────────────────────────────────────────

const PALETA = ['#7b68ee', '#e93d82', '#0091ff', '#30a46c', '#ffc53d', '#f57c01', '#3e63dd', '#b660e0', '#00b8cc', '#e5484d']

export function corDaPessoa(id, corFixa) {
  if (corFixa) return corFixa
  const s = String(id || '')
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return PALETA[h % PALETA.length]
}

export { iniciais }

/** Lista unificada de pessoas de uma tarefa: perfis mapeados + extras do ClickUp. */
/** Pessoa para o Avatar a partir de um perfil: { id, nome, iniciais, cor, foto }. */
export const pessoaDoPerfil = (m) => ({ id: m.id, nome: m.name, iniciais: m.avatar || iniciais(m.name), cor: corDaPessoa(m.id), foto: m.foto_url || null })
/** O mesmo para um responsável do ClickUp sem perfil aqui (responsaveis_extra). */
export const pessoaExtra = (e) => ({ id: `cu:${e.clickup_id}`, nome: e.nome, iniciais: e.iniciais || iniciais(e.nome), cor: e.cor || corDaPessoa(e.nome), foto: e.foto || null, extra: true })

export function pessoasDaTarefa(item, membrosMap) {
  const out = []
  for (const id of item?.responsaveis || []) {
    const m = membrosMap.get(id)
    if (m) out.push(pessoaDoPerfil(m))
  }
  for (const e of item?.responsaveis_extra || []) out.push(pessoaExtra(e))
  return out
}

// ─── Agrupamento ─────────────────────────────────────────────────────────────

export const BUCKETS_VENC = [
  { key: 'atrasado',  label: 'Em atraso',                cor: '#e5484d' },
  { key: 'hoje',      label: 'Hoje',                     cor: '#30a46c' },
  { key: 'amanha',    label: 'Amanhã',                   cor: '#ffc53d' },
  { key: 'semana',    label: 'Esta semana',              cor: '#0091ff' },
  { key: 'proxima',   label: 'Próxima semana',           cor: '#3e63dd' },
  { key: 'futuro',    label: 'Futuro',                   cor: '#7b68ee' },
  { key: 'semdata',   label: 'Sem data de vencimento',   cor: COR_NEUTRA },
  { key: 'concluida', label: 'Concluído',                cor: '#008844' },
]

export function bucketVencimento(item) {
  if (item.status_tipo === 'closed') return 'concluida'
  const d = paraData(item.data_vencimento)
  if (!d) return 'semdata'
  const dia = inicioDoDia(d).getTime()
  const hoje = inicioDoDia()
  const h0 = hoje.getTime()
  if (dia < h0) return 'atrasado'
  if (dia === h0) return 'hoje'
  if (dia === h0 + 86400000) return 'amanha'
  // semana de domingo a sábado (como o Calendário): vai até o sábado; o próximo domingo já é "Próxima semana"
  const dow = hoje.getDay() // 0 dom
  const fimSemana = h0 + (7 - dow) * 86400000 // próximo domingo (exclusivo)
  if (dia < fimSemana) return 'semana'
  if (dia < fimSemana + 7 * 86400000) return 'proxima'
  return 'futuro'
}

/**
 * Agrupa as tarefas de topo (sem parent) em seções. Devolve
 * [{ key, label, cor, itens }] já na ordem de exibição.
 */
export function agruparItens(itens, modo, { statuses = [], membrosMap = new Map(), listasMap = new Map(), ciclosMap = new Map() } = {}) {
  const grupos = new Map()
  const push = (key, label, cor, item) => {
    if (!grupos.has(key)) grupos.set(key, { key, label, cor, itens: [] })
    grupos.get(key).itens.push(item)
  }

  for (const it of itens) {
    switch (modo) {
      case 'status': {
        const s = acharStatus(statuses, it.status)
        push(s.key, rotuloStatus(s.label || s.key), s.cor, it)
        break
      }
      case 'vencimento': {
        const b = BUCKETS_VENC.find((x) => x.key === bucketVencimento(it))
        push(b.key, rotuloBucketVenc(b.key), b.cor, it)
        break
      }
      case 'responsavel': {
        const pessoas = pessoasDaTarefa(it, membrosMap)
        if (!pessoas.length) push('nenhum', t('tarefasCampos.grupo.semResponsavel'), COR_NEUTRA, it)
        else pessoas.forEach((p) => push(p.id, p.nome, p.cor, it))
        break
      }
      case 'prioridade': {
        const p = prioridade(it.prioridade)
        if (p) push(p.key, rotuloPrioridade(p.key), p.cor, it)
        else push('nenhuma', t('tarefasCampos.grupo.semPrioridade'), COR_NEUTRA, it)
        break
      }
      case 'lista': {
        const l = listasMap.get(it.lista_id)
        push(it.lista_id, l?.nome || t('tarefasCampos.grupo.lista'), '#7b68ee', it)
        break
      }
      case 'ciclo': {
        const c = ciclosMap.get(it.ciclo_id)
        if (c) push(c.id, c.nome, '#2A25F0', it)
        else push('nenhum', t('tarefasCampos.grupo.semCycle'), COR_NEUTRA, it)
        break
      }
      default:
        push('todas', t('tarefasCampos.grupo.tarefas'), COR_NEUTRA, it)
    }
  }

  const ordem = (key) => {
    if (modo === 'status') { const i = statuses.findIndex((s) => s.key === key); return i < 0 ? 999 : i }
    if (modo === 'vencimento') return BUCKETS_VENC.findIndex((b) => b.key === key)
    if (modo === 'prioridade') { const i = PRIORIDADES.findIndex((p) => p.key === key); return i < 0 ? 999 : i }
    if (modo === 'responsavel' || modo === 'ciclo') return key === 'nenhum' ? 999 : 0
    return 0
  }
  return [...grupos.values()].sort((a, b) => ordem(a.key) - ordem(b.key) || a.label.localeCompare(b.label))
}

/** Ordenação padrão dentro de um grupo: posição (ordem do ClickUp) e depois criação. */
/**
 * Ordena por uma coluna da Lista (cabeçalho clicável), ordenar = { campo, dir: 1|-1 }.
 * Vazios ficam sempre no fim, nos dois sentidos; empate cai na ordem manual (posição).
 * ctx: statusesDe/statuses, membrosMap, ciclos, etiquetasMap, listasMap, pastasMap, projetosMap.
 * ordemBase: a ordem de desempate (as subtarefas do painel usam ordenarSubtarefas).
 */
export function ordenarPorCampo(itens, ordenar, ctx = {}, ordemBase = ordenarItens) {
  const ordemPrio = Object.fromEntries(PRIORIDADES.map((p, i) => [p.key, i]))
  const valor = (it) => {
    switch (ordenar.campo) {
      case 'nome': return (it.titulo || '').toLocaleLowerCase('pt-BR') || null
      case 'status': {
        const st = (ctx.statusesDe?.(it) || ctx.statuses || []).find((s) => s.key === it.status)
        return st ? (st.tipo === 'closed' ? 1000 : 0) + (Number(st.ordem) || 0) : null
      }
      case 'tipo': return (it.tipo_tarefa || '').trim().toLocaleLowerCase('pt-BR') || null
      case 'resp': { const p = pessoasDaTarefa(it, ctx.membrosMap || new Map())[0]; return p?.nome?.toLocaleLowerCase('pt-BR') || null }
      case 'criada': return it.created_at ? new Date(it.created_at).getTime() : null
      case 'concluida': return it.data_conclusao ? new Date(it.data_conclusao).getTime() : null
      case 'venc': return it.data_vencimento ? new Date(it.data_vencimento).getTime() : null
      // início da barra do Gantt: sem início, o vencimento (a barra é só aquele dia)
      case 'inicio': { const d = it.data_inicio || it.data_vencimento; return d ? new Date(d).getTime() : null }
      case 'prio': return it.prioridade ? ordemPrio[it.prioridade] ?? null : null
      case 'sprint': return (ctx.ciclos || []).find((c) => c.id === it.ciclo_id)?.nome?.toLocaleLowerCase('pt-BR') || null
      case 'estim': return it.estimativa_min ?? null
      case 'dificuldade': { const i = DIFICULDADES.findIndex((d) => d.key === it.dificuldade); return i < 0 ? null : i }
      case 'departamento': return (it.departamento || []).map(rotuloDepartamento).sort((a, b) => a.localeCompare(b))[0]?.toLocaleLowerCase('pt-BR') || null
      case 'etiquetas': return (it.etiquetas || []).map((id) => ctx.etiquetasMap?.get(id)?.nome).filter(Boolean).sort((a, b) => a.localeCompare(b))[0]?.toLocaleLowerCase('pt-BR') || null
      case 'cliente': {
        const lista = ctx.listasMap?.get(it.lista_id)
        const pasta = lista ? ctx.pastasMap?.get(lista.pasta_id) : null
        const proj = pasta?.project_id ? ctx.projetosMap?.get(pasta.project_id) : null
        return (proj?.company_name || pasta?.nome || '').toLocaleLowerCase('pt-BR') || null
      }
      default: return null
    }
  }
  const base = ordemBase(itens)
  const pos = new Map(base.map((it, i) => [it.id, i]))
  const vs = new Map(base.map((it) => [it.id, valor(it)]))
  return base.sort((a, b) => {
    const va = vs.get(a.id), vb = vs.get(b.id)
    if (va == null || vb == null) return va == null && vb == null ? pos.get(a.id) - pos.get(b.id) : va == null ? 1 : -1
    if (va < vb) return -ordenar.dir
    if (va > vb) return ordenar.dir
    return pos.get(a.id) - pos.get(b.id)
  })
}

export function ordenarItens(itens) {
  return [...itens].sort((a, b) => {
    const pa = Number(a.posicao) || 0
    const pb = Number(b.posicao) || 0
    if (pa !== pb) return pa - pb
    return new Date(a.created_at) - new Date(b.created_at)
  })
}

/** Ordem do painel da tarefa (Hierarquia e Subtarefas): criação, a mais antiga primeiro; empate (inserção em lote) pela ordem manual. */
export function ordenarPorCriacao(itens) {
  return [...itens].sort((a, b) => {
    const d = new Date(a.created_at) - new Date(b.created_at)
    if (d) return d
    return (Number(a.posicao) || 0) - (Number(b.posicao) || 0)
  })
}

// ── Ordem manual das subtarefas ───────────────────────────────────────────────
// No painel da tarefa as subtarefas seguem a criação até alguém arrastar uma delas. Ao arrastar, as
// irmãs são numeradas com `posicao` de -1000 para baixo (a última é -1000): é a marca de "posta à mão".
// O ClickUp também manda orderindex negativo, mas pequeno (até -10 no banco), e tarefa criada aqui nasce
// com Date.now(), então quem chega depois entra no fim. A Lista ordena por `posicao` e mostra a mesma ordem.
// A sincronização não sobrescreve posição posta à mão (posicaoNaSync, em api/_tarefas_clickup_map.js).
export const PASSO_POSICAO = 1000
const postaAMao = (it) => Number(it.posicao) <= -PASSO_POSICAO

/** Todas as tarefas da lista são subtarefas da mesma mãe. */
export const saoIrmas = (lista) => lista.length > 0 && !!lista[0].parent_id && lista.every((x) => x.parent_id === lista[0].parent_id)

/** Ordem das subtarefas: as postas à mão primeiro, na ordem delas; o resto por criação. */
export function ordenarSubtarefas(itens) {
  const mao = itens.filter(postaAMao).sort((a, b) => Number(a.posicao) - Number(b.posicao))
  return [...mao, ...ordenarPorCriacao(itens.filter((x) => !postaAMao(x)))]
}

/** `posicao` de cada tarefa para a lista ficar nesta ordem: subtarefas com a marca de ordem manual. */
export function posicoesEmOrdem(lista) {
  const irmas = saoIrmas(lista)
  return lista.map((_, k) => (irmas ? k - lista.length : k + 1) * PASSO_POSICAO)
}

/**
 * Move a subtarefa do índice `de` para o `para`; `lista` é a ordem da tela. Devolve [{ id, posicao }] só com
 * o que muda: uma linha quando as irmãs já estão na ordem manual, senão (ou com `congelar`, quando a tela
 * está ordenada por coluna) todas, e a ordem da tela vira a manual.
 */
export function moverSubtarefa(lista, de, para, { congelar = false } = {}) {
  if (de === para || !lista[de] || !lista[para]) return []
  const nova = [...lista]
  const [it] = nova.splice(de, 1)
  nova.splice(para, 0, it)
  const prox = nova[para + 1]
  if (!congelar && prox && nova.every((x) => x === it || postaAMao(x))) {
    const ant = nova[para - 1]
    const b = Number(prox.posicao)
    const posicao = ant ? (Number(ant.posicao) + b) / 2 : b - PASSO_POSICAO
    if (posicao < b && (!ant || posicao > Number(ant.posicao))) return [{ id: it.id, posicao }]
  }
  const ps = posicoesEmOrdem(nova)
  return nova.map((x, k) => ({ id: x.id, posicao: ps[k], antes: Number(x.posicao) })).filter((x) => x.posicao !== x.antes).map(({ id, posicao }) => ({ id, posicao }))
}

export function filtrarItens(itens, { busca = '', responsavel = 'todos', mostrarConcluidas = false, userId = null } = {}) {
  const q = busca.trim().toLowerCase()
  return itens.filter((it) => {
    if (!mostrarConcluidas && it.status_tipo === 'closed') return false
    if (responsavel === 'eu' && !(it.responsaveis || []).includes(userId)) return false
    if (responsavel !== 'todos' && responsavel !== 'eu' && !(it.responsaveis || []).includes(responsavel)) return false
    if (q && !String(it.titulo || '').toLowerCase().includes(q)) return false
    return true
  })
}

/** Texto do bloco de descrição em markdown com fallback amigável. */
export function descricaoVazia(txt) {
  return !String(txt || '').replace(/\s+/g, '').length
}

export function progressoChecklists(checklists) {
  let total = 0, feitos = 0
  for (const c of checklists || []) for (const i of c.itens || []) { total++; if (i.feito) feitos++ }
  return { total, feitos }
}

/**
 * Uma tarefa que chegou pelo realtime pertence ao que esta tela já carregou? Vale para as cargas
 * por lista, por ciclo, de "Todas" (abertas) e de "Minhas" (responsável): cada carga nova precisa
 * de uma condição aqui, senão as tarefas novas dela só aparecem ao recarregar a página.
 */
export function tarefaEntraNaCarga(row, { itens, listas, ciclos, abertas, concluidas, minhasDe }) {
  return listas.has(row.lista_id)
    || !!itens[row.id]
    || (!!row.parent_id && !!itens[row.parent_id])
    || (!!row.ciclo_id && ciclos.has(row.ciclo_id))
    || (abertas && row.status_tipo !== 'closed')
    || (!!concluidas && row.status_tipo === 'closed')
    || (!!minhasDe && (row.responsaveis || []).includes(minhasDe))
}

export function novoId() {
  return (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`
}
